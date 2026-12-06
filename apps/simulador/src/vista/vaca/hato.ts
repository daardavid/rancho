import {
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  type Object3D,
} from 'three'

import {
  colorDeInstancia,
  escribirMatrizDeInstancia,
  escalaUniforme,
} from './matriz.ts'
import {
  REGIONES,
  colorDeRegion,
  escalaPorCondicion,
  geometriasPorFamilia,
} from './malla.ts'
import { FAMILIAS, type AspectoDeVaca, type Familia } from './variantes.ts'

/**
 * El hato dibujado: todas las vacas de la vista (R-74).
 *
 * Qué es y qué no es:
 * - Solo **dibuja**. Qué vaca está dónde y con qué aspecto lo dicen la jornada
 *   (`jornada.ts`) y el calendario (`escena-plan.ts`); aquí se convierte eso en
 *   matrices de `InstancedMesh`.
 * - **Dos modos con las mismas reglas.** Si el taller de R-75 dejó una malla
 *   esqueletada, o si está el paquete de Quaternius de R-73, se dibuja esa malla
 *   (`modelo`) como antes. Si no, se dibuja la vaca de respaldo de `malla.ts`,
 *   armada en código con el esqueleto base, por regiones. En los dos modos la
 *   vaca se ve por raza y engorda con su peso.
 * - Coste fijo: cuatro trazos por familia como mucho, no uno por animal.
 */

/** Lo mínimo que necesita el hato para dibujar un animal. */
export interface VacaParaElHato {
  readonly id: string
  readonly x: number
  readonly z: number
  /** Giro en radianes sobre el eje Y; mira hacia +X con `0`. */
  readonly giro: number
  /** Escala del animal en unidades de la escena (0.6 a 1.35). */
  readonly escala: number
  /** 1 = entera; 0 = ya salió y no se dibuja. */
  readonly opacidad: number
  readonly aspecto: AspectoDeVaca
  /**
   * Cuánto se levanta del piso, en metros: el balanceo de la vaca que camina
   * (R-73). Por omisión, nada: las pezuñas quedan en el piso.
   */
  readonly alto?: number | undefined
}

/** Dónde quedó dibujada una vaca: en qué malla y en qué instancia. */
export interface LugarDeVaca {
  readonly malla: InstancedMesh
  readonly indice: number
}

export interface OpcionesHato {
  /** Cuántas vacas se pueden dibujar a la vez. */
  readonly maximoVacas: number
  /**
   * Malla de un recurso descargado (R-73) o de una vaca ya esqueletada del
   * taller de R-75. Si viene, se dibuja tal cual, como antes de R-74. Si no, se
   * dibuja la vaca de respaldo por regiones.
   */
  readonly modelo?: BufferGeometry | undefined
}

export interface HatoDeVacas {
  readonly grupo: Group
  /** Las mallas contra las que se lanza el rayo para elegir una vaca. */
  readonly mallas: readonly InstancedMesh[]
  readonly maximoVacas: number
  /** Cuántas vacas quedaron dibujadas en el último cuadro. */
  readonly dibujadas: number
  /** Las vacas dibujadas, en el orden en que se colocaron. */
  readonly idsDibujadas: readonly string[]
  actualizar(vacas: readonly VacaParaElHato[]): void
  /** La vaca bajo un impacto del raycaster, o `null`. */
  animalEnImpacto(objeto: Object3D, instancia: number): string | null
  /** En qué malla e instancia quedó una vaca. */
  lugarDe(animalId: string): LugarDeVaca | null
  dispose(): void
}

/** Una malla del hato: su geometría, sus ocupantes y su capacidad. */
interface Ranura {
  readonly clave: string
  readonly malla: InstancedMesh
  readonly matriz: Float32Array
  readonly ids: (string | null)[]
  readonly indices: Map<string, number>
  ocupadas: number
}

function crearRanura(
  clave: string,
  geometria: BufferGeometry,
  capacidad: number,
  nombre: string,
): Ranura {
  const malla = new InstancedMesh(
    geometria,
    new MeshLambertMaterial({ color: 0xffffff }),
    capacidad,
  )
  malla.name = nombre
  malla.count = 0
  malla.frustumCulled = false
  return {
    clave,
    malla,
    matriz: malla.instanceMatrix.array as Float32Array,
    ids: new Array<string | null>(capacidad).fill(null),
    indices: new Map<string, number>(),
    ocupadas: 0,
  }
}

/**
 * Arma el hato.
 *
 * Con `modelo` se dibuja un solo `InstancedMesh` con la malla del recurso, como
 * antes de R-74. Sin `modelo` se arman cuatro mallas por familia, una por región
 * del cuerpo, todas con capacidad para `maximoVacas`.
 */
export function crearHato(opciones: OpcionesHato): HatoDeVacas {
  const capacidad = Math.max(1, Math.floor(opciones.maximoVacas))
  const grupo = new Group()
  grupo.name = 'vacas'

  const ranuras: Ranura[] = []
  const porClave = new Map<string, Ranura>()

  if (opciones.modelo !== undefined) {
    const ranura = crearRanura('modelo', opciones.modelo, capacidad, 'vacas')
    ranuras.push(ranura)
    porClave.set('modelo', ranura)
    grupo.add(ranura.malla)
  } else {
    for (const familia of FAMILIAS) {
      const geometrias = geometriasPorFamilia(familia)
      for (const region of REGIONES) {
        const clave = `${familia}:${region}`
        const ranura = crearRanura(clave, geometrias[region], capacidad, `vacas-${clave}`)
        ranuras.push(ranura)
        porClave.set(clave, ranura)
        grupo.add(ranura.malla)
      }
    }
  }

  /** Las regiones de cuerpo son las que se tocan: son el pedazo más grande. */
  const mallasParaToque =
    opciones.modelo !== undefined
      ? ranuras.map((ranura) => ranura.malla)
      : ranuras
          .filter((ranura) => ranura.clave.endsWith(':cuerpo'))
          .map((ranura) => ranura.malla)

  const color = new Color()
  /** El orden en que quedaron dibujadas las vacas del último cuadro. */
  const orden: string[] = []

  const limpiar = (): void => {
    for (const ranura of ranuras) {
      ranura.ocupadas = 0
      ranura.indices.clear()
      for (let i = 0; i < ranura.ids.length; i += 1) {
        ranura.ids[i] = null
      }
      ranura.malla.count = 0
    }
  }

  const colorear = (ranura: Ranura, indice: number, hex: number): void => {
    color.setHex(colorDeInstancia(hex))
    ranura.malla.setColorAt(indice, color)
  }

  const dibujarModelo = (vaca: VacaParaElHato): void => {
    const ranura = porClave.get('modelo')
    if (ranura === undefined || ranura.ocupadas >= capacidad) {
      return
    }
    const indice = ranura.ocupadas
    ranura.ocupadas += 1
    ranura.ids[indice] = vaca.id
    ranura.indices.set(vaca.id, indice)
    escribirMatrizDeInstancia(
      ranura.matriz,
      indice,
      vaca.x,
      vaca.z,
      vaca.giro,
      escalaUniforme(vaca.escala),
    )
    ranura.matriz[indice * 16 + 13] = vaca.alto ?? 0
    colorear(ranura, indice, vaca.aspecto.pelaje.cuerpo)
  }

  const dibujarPorRegiones = (vaca: VacaParaElHato): void => {
    for (const region of REGIONES) {
      const ranura = porClave.get(`${vaca.aspecto.familia}:${region}`)
      if (ranura === undefined || ranura.ocupadas >= capacidad) {
        continue
      }
      const indice = ranura.ocupadas
      ranura.ocupadas += 1
      ranura.ids[indice] = vaca.id
      /** El cuerpo es el dueño del índice del animal; las otras regiones lo copian. */
      if (region === 'cuerpo') {
        ranura.indices.set(vaca.id, indice)
      }
      const regionEscala = escalaPorCondicion(region, vaca.aspecto.condicion, vaca.aspecto)
      escribirMatrizDeInstancia(ranura.matriz, indice, vaca.x, vaca.z, vaca.giro, {
        x: regionEscala.x * vaca.escala,
        y: regionEscala.y * vaca.escala,
        z: regionEscala.z * vaca.escala,
      })
      /** Todas las regiones suben juntas: el cuerpo no se separa de las patas. */
      ranura.matriz[indice * 16 + 13] = vaca.alto ?? 0
      colorear(ranura, indice, colorDeRegion(region, vaca.aspecto))
    }
  }

  return {
    grupo,
    mallas: mallasParaToque,
    maximoVacas: capacidad,

    get dibujadas() {
      return orden.length
    },

    get idsDibujadas() {
      return orden
    },

    actualizar(vacas) {
      limpiar()
      orden.length = 0
      for (const vaca of vacas) {
        if (vaca.opacidad <= 0.02) {
          /** Ya salió por la puerta: no se dibuja, pero sigue contada. */
          continue
        }
        /** El hato solo puede dibujar lo que cabe en sus instancias. */
        if (orden.length >= capacidad) {
          break
        }
        orden.push(vaca.id)
        if (opciones.modelo !== undefined) {
          dibujarModelo(vaca)
        } else {
          dibujarPorRegiones(vaca)
        }
      }

      for (const ranura of ranuras) {
        ranura.malla.count = ranura.ocupadas
        ranura.malla.instanceMatrix.needsUpdate = true
        const colores = ranura.malla.instanceColor
        if (colores !== null) {
          colores.needsUpdate = true
        }
        /**
         * El raycaster guarda una esfera que envuelve todas las instancias. Si
         * las vacas se movieron, esa esfera vieja deja fuera a las que cambiaron
         * de lugar y el toque ya no las encuentra. Se invalida aquí y three las
         * recalcula en el siguiente toque.
         */
        ranura.malla.boundingSphere = null
        ranura.malla.boundingBox = null
      }
    },

    animalEnImpacto(objeto, instancia) {
      for (const ranura of ranuras) {
        if (ranura.malla !== objeto) {
          continue
        }
        if (instancia < 0 || instancia >= ranura.ids.length) {
          return null
        }
        return ranura.ids[instancia] ?? null
      }
      return null
    },

    lugarDe(animalId) {
      for (const ranura of ranuras) {
        const indice = ranura.indices.get(animalId)
        if (indice !== undefined) {
          return { malla: ranura.malla, indice }
        }
      }
      return null
    },

    dispose() {
      for (const ranura of ranuras) {
        ranura.malla.geometry.dispose()
        const material = ranura.malla.material
        if (Array.isArray(material)) {
          for (const uno of material) {
            uno.dispose()
          }
        } else {
          material.dispose()
        }
        ranura.malla.dispose()
      }
    },
  }
}

/** El tipo de familia que usa una vaca del hato; sirve para las pruebas. */
export type FamiliaDeVaca = Familia
