import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  UnsignedByteType,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { ImagenEnGris } from '../pantalla/tipos'
import { crearHato } from './vaca/hato.ts'
import type {
  MundoDeJornada,
  PuntoJornada,
  RectanguloJornada,
  VacaDibujadaJornada,
} from './jornada.ts'

/**
 * La escena a ras de suelo de la jornada de pesaje (R-68).
 *
 * Corral de espera, callejón, manga, plataforma de la báscula, su indicador y
 * la puerta de salida, en metros. Las vacas caminan en fila, se detienen en la
 * báscula y salen. El indicador dibuja sus dígitos con la foto del emulador de
 * pantalla de R-57 como textura, así que lo que se ve es lo mismo que leería la
 * cámara del celular.
 *
 * Qué pasa aquí y qué no:
 * - Este archivo solo **dibuja**. Dónde está cada vaca en cada instante y qué
 *   número muestra el indicador salen de `jornada.ts` y del emulador de sesión.
 * - No crea `WebGLRenderer` ni toca el DOM, así que se puede armar en Node. La
 *   textura del indicador sale de la imagen en grises del emulador, no de un
 *   `canvas`.
 */

export interface EscenaJornada {
  readonly escena: Scene
  readonly mundo: MundoDeJornada
  /** Coloca las vacas del instante; la opacidad ya viene resuelta. */
  actualizarVacas(vacas: readonly VacaDibujadaJornada[]): void
  /** Pinta la foto del indicador. Devuelve `false` si no hubo nada que cambiar. */
  actualizarIndicador(imagen: ImagenEnGris): void
  /** Cámara baja, mirando a la báscula desde el corral. */
  encuadrar(camara: { position: Vector3; lookAt(x: number, y: number, z: number): void }): void
  /**
   * La malla donde se hace el toque para elegir una vaca, cuando hay una sola.
   * Con vacas por región hay cuatro; se usa `mallasVacas` para el raycaster.
   */
  readonly mallaVacas: InstancedMesh
  /** Todas las mallas del hato que el raycaster debe tocar. */
  readonly mallasVacas: readonly InstancedMesh[]
  /** La vaca bajo un impacto del raycaster, o `null`. */
  animalEnImpacto(objeto: object, instancia: number): string | null
  /** Cuántas vacas quedaron dibujadas en el último cuadro. */
  readonly dibujadas: number
  /** Las vacas dibujadas, en el orden en que se colocaron. */
  readonly idsDibujadas: readonly string[]
  /** En qué malla e instancia quedó una vaca; `null` si no se dibujó. */
  lugarDe(animalId: string): { readonly malla: InstancedMesh; readonly indice: number } | null
  readonly maximoVacas: number
}

const COLOR_PASTO = 0x6f8f4a
const COLOR_TIERRA = 0xa89170
const COLOR_MADERA = 0x8a6f4b
const COLOR_METAL = 0x4a4f52
const COLOR_PISO_MANGA = 0x9c8b74
const COLOR_AGUA = 0x4d7fa6

/** Alto del poste del indicador, en metros. */
const ALTO_POSTE_INDICADOR = 1.35

/** Ancho del panel del indicador, en metros (un indicador de báscula de verdad). */
const ANCHO_PANEL = 0.52

/** Un piso de tierra del tamaño de un rectángulo, a la altura pedida. */
function piso(area: RectanguloJornada, color: number, alto: number, nombre: string): Mesh {
  const forma = new PlaneGeometry(area.ancho, area.largo)
  forma.rotateX(-Math.PI / 2)
  const malla = new Mesh(forma, new MeshLambertMaterial({ color: new Color(color) }))
  malla.name = nombre
  malla.position.set(area.x, alto, area.z)
  return malla
}

/**
 * Cerca de madera alrededor de un rectángulo: dos travesaños y postes cada 2 m.
 *
 * Se fusiona en una sola geometría para que toda la cerca sea un trazo.
 */
function cerca(area: RectanguloJornada, piezas: BufferGeometry[], alto = 1.35): void {
  const esquinas: [number, number][] = [
    [area.x - area.ancho / 2, area.z - area.largo / 2],
    [area.x + area.ancho / 2, area.z - area.largo / 2],
    [area.x + area.ancho / 2, area.z + area.largo / 2],
    [area.x - area.ancho / 2, area.z + area.largo / 2],
  ]

  for (let i = 0; i < 4; i += 1) {
    const desde = esquinas[i]
    const hasta = esquinas[(i + 1) % 4]
    if (desde === undefined || hasta === undefined) {
      continue
    }
    const dx = hasta[0] - desde[0]
    const dz = hasta[1] - desde[1]
    const largo = Math.hypot(dx, dz)
    if (largo < 0.001) {
      continue
    }
    const angulo = Math.atan2(dz, dx)

    for (const altura of [alto * 0.42, alto * 0.8]) {
      const travesano = new BoxGeometry(largo, 0.09, 0.07)
      travesano.rotateY(-angulo)
      travesano.translate(desde[0] + dx / 2, altura, desde[1] + dz / 2)
      piezas.push(travesano)
    }

    const postes = Math.max(2, Math.round(largo / 2))
    for (let p = 0; p <= postes; p += 1) {
      const t = p / postes
      const poste = new BoxGeometry(0.12, alto, 0.12)
      poste.translate(desde[0] + dx * t, alto / 2, desde[1] + dz * t)
      piezas.push(poste)
    }
  }
}

/** Los barrotes laterales de la manga y el callejón, sin cerca en las puntas. */
function barrotesLaterales(
  area: RectanguloJornada,
  piezas: BufferGeometry[],
  alto = 1.45,
): void {
  for (const lado of [-1, 1]) {
    const z = area.z + (lado * area.largo) / 2
    for (const altura of [alto * 0.35, alto * 0.62, alto * 0.88]) {
      const barrote = new BoxGeometry(area.ancho, 0.07, 0.07)
      barrote.translate(area.x, altura, z)
      piezas.push(barrote)
    }
    const postes = Math.max(2, Math.round(area.ancho / 1.8))
    for (let p = 0; p <= postes; p += 1) {
      const x = area.x - area.ancho / 2 + (p / postes) * area.ancho
      const poste = new BoxGeometry(0.13, alto, 0.13)
      poste.translate(x, alto / 2, z)
      piezas.push(poste)
    }
  }
}

/** Una pieza metálica sencilla, como la estructura de la báscula. */
function metal(
  geometria: BufferGeometry,
  x: number,
  y: number,
  z: number,
  nombre: string,
): Mesh {
  const malla = new Mesh(
    geometria,
    new MeshStandardMaterial({ color: new Color(COLOR_METAL), metalness: 0.45, roughness: 0.55 }),
  )
  malla.name = nombre
  malla.position.set(x, y, z)
  return malla
}

/** El panel del indicador: un plano con la foto del emulador como textura. */
function panelDelIndicador(): { malla: Mesh; textura: DataTexture } {
  const textura = new DataTexture(
    new Uint8Array(4 * 4),
    2,
    2,
    RGBAFormat,
    UnsignedByteType,
  )
  textura.needsUpdate = true
  const malla = new Mesh(
    new PlaneGeometry(ANCHO_PANEL, ANCHO_PANEL * 0.42),
    new MeshBasicMaterial({ map: textura }),
  )
  malla.name = 'panel-indicador'
  return { malla, textura }
}

/**
 * Copia la imagen en grises a la textura del panel.
 *
 * La imagen del emulador es un byte por píxel; la textura espera RGBA. Se
 * reutiliza el mismo arreglo cuando el tamaño no cambia, así el indicador no
 * crea una textura nueva en cada cuadro.
 *
 * Las filas se copian al revés: en una `DataTexture` la fila cero queda abajo
 * del plano, y la foto del indicador tiene su primera fila arriba. Sin esto los
 * dígitos se verían de cabeza.
 */
function escribirImagen(textura: DataTexture, imagen: ImagenEnGris): void {
  const necesarios = imagen.ancho * imagen.alto * 4
  const actual = textura.image.data as Uint8Array | undefined
  if (
    actual === undefined ||
    textura.image.width !== imagen.ancho ||
    textura.image.height !== imagen.alto ||
    actual.length !== necesarios
  ) {
    const datos = new Uint8Array(necesarios)
    textura.image = { data: datos, width: imagen.ancho, height: imagen.alto }
  }

  const datos = textura.image.data as Uint8Array
  for (let y = 0; y < imagen.alto; y += 1) {
    const origen = y * imagen.ancho
    const destino = (imagen.alto - 1 - y) * imagen.ancho
    for (let x = 0; x < imagen.ancho; x += 1) {
      const gris = imagen.pixeles[origen + x] ?? 0
      const base = (destino + x) * 4
      datos[base] = gris
      datos[base + 1] = gris
      datos[base + 2] = gris
      datos[base + 3] = 255
    }
  }
  textura.needsUpdate = true
}

/** El bebedero del corral: un círculo de agua, para que se vea que hay agua. */
function bebedero(area: RectanguloJornada): Mesh {
  const agua = new Mesh(
    new CylinderGeometry(0.4, 0.4, 0.14, 14),
    new MeshLambertMaterial({ color: new Color(COLOR_AGUA) }),
  )
  agua.name = 'bebedero'
  agua.position.set(area.x - area.ancho / 2 + 0.8, 0.07, area.z - area.largo / 2 + 0.8)
  return agua
}

/** La plataforma de la báscula, con su borde y el poste del indicador. */
function areaDeBascula(mundo: MundoDeJornada): Group {
  const grupo = new Group()
  grupo.name = 'bascula'

  const plataforma = metal(
    new BoxGeometry(mundo.bascula.ancho * 0.94, 0.14, mundo.bascula.largo * 0.9),
    mundo.bascula.x,
    0.1,
    mundo.bascula.z,
    'plataforma',
  )
  grupo.add(plataforma)

  /** Dos topes para que se vea de dónde a dónde se para la vaca. */
  for (const lado of [-1, 1]) {
    grupo.add(
      metal(
        new BoxGeometry(0.08, 0.22, mundo.bascula.largo * 0.9),
        mundo.bascula.x + lado * mundo.bascula.ancho * 0.45,
        0.11,
        mundo.bascula.z,
        `tope-${String(lado)}`,
      ),
    )
  }

  /** El poste del indicador, con el panel mirando al pasillo. */
  const poste = metal(
    new CylinderGeometry(0.045, 0.045, ALTO_POSTE_INDICADOR, 10),
    mundo.indicador.x,
    ALTO_POSTE_INDICADOR / 2,
    mundo.indicador.z,
    'poste-indicador',
  )
  grupo.add(poste)

  return grupo
}

/** La puerta de salida: dos postes altos, abiertos, al final de la manga. */
function puertaDeSalida(salida: PuntoJornada, ancho: number): Group {
  const grupo = new Group()
  grupo.name = 'salida'
  for (const lado of [-1, 1]) {
    const poste = new Mesh(
      new BoxGeometry(0.16, 1.7, 0.16),
      new MeshLambertMaterial({ color: new Color(COLOR_MADERA) }),
    )
    poste.position.set(salida.x, 0.85, salida.z + (lado * ancho) / 2)
    poste.name = `poste-salida-${String(lado)}`
    grupo.add(poste)
  }
  return grupo
}

export interface OpcionesEscenaJornada {
  /**
   * Geometría de vaca de un recurso descargado (R-73) o de una vaca del taller
   * de R-75. Si no viene, se dibuja la vaca de respaldo con el esqueleto base.
   */
  readonly geometriaVaca?: BufferGeometry | undefined
  /** Cuántas vacas puede dibujar a la vez. Por omisión, las del día (más 8). */
  readonly maximoVacas?: number | undefined
}

/**
 * Arma la escena a ras de suelo de un día de pesaje.
 *
 * El número de vacas del día decide cuántas instancias se reservan: en un día de
 * 100 animales el corral se ve lleno y en uno de 4 se ve vacío, como en campo.
 */
export function construirEscenaJornada(
  mundo: MundoDeJornada,
  opciones: OpcionesEscenaJornada = {},
): EscenaJornada {
  const escena = new Scene()
  escena.name = 'jornada'

  const pasto = new Mesh(
    new PlaneGeometry(60, 40),
    new MeshLambertMaterial({ color: new Color(COLOR_PASTO) }),
  )
  pasto.name = 'terreno'
  pasto.rotation.x = -Math.PI / 2
  pasto.position.set(mundo.manga.x, -0.02, mundo.manga.z)
  escena.add(pasto)

  escena.add(piso(mundo.corral, COLOR_TIERRA, 0.005, 'piso-corral'))
  escena.add(piso(mundo.callejon, COLOR_TIERRA, 0.01, 'piso-callejon'))
  escena.add(piso(mundo.manga, COLOR_PISO_MANGA, 0.012, 'piso-manga'))
  escena.add(piso(mundo.bascula, COLOR_METAL, 0.016, 'piso-bascula'))

  const piezas: BufferGeometry[] = []
  cerca(mundo.corral, piezas)
  /** El corral tiene una abertura al callejón: se quita el tramo de en medio. */
  barrotesLaterales(mundo.callejon, piezas, 1.2)
  barrotesLaterales(mundo.manga, piezas, 1.5)
  const cercaUnida = mergeGeometries(piezas, false)
  for (const pieza of piezas) {
    pieza.dispose()
  }
  const mallaCerca = new Mesh(
    cercaUnida ?? new BoxGeometry(0.1, 0.1, 0.1),
    new MeshLambertMaterial({ color: new Color(COLOR_MADERA) }),
  )
  mallaCerca.name = 'cercas'
  escena.add(mallaCerca)

  escena.add(bebedero(mundo.corral))
  escena.add(areaDeBascula(mundo))
  escena.add(puertaDeSalida(mundo.salida, mundo.manga.largo))

  const panel = panelDelIndicador()
  panel.malla.position.set(
    mundo.indicador.x - 0.02,
    ALTO_POSTE_INDICADOR,
    mundo.indicador.z,
  )
  /** El panel mira al pasillo, que es de donde llega la vaca y la cámara. */
  panel.malla.rotation.y = 0
  escena.add(panel.malla)

  const maximoVacas = Math.max(
    1,
    opciones.maximoVacas ?? mundo.lugaresDeEspera + 8,
  )
  /**
   * El hato: la vaca de respaldo por regiones, o el modelo del recurso si hay.
   * El alto de la vaca de la jornada es `altoVaca` en metros; el hato dibuja la
   * vaca de referencia de alto 1, así que se escala por ese alto.
   */
  const hato = crearHato({
    maximoVacas,
    ...(opciones.geometriaVaca === undefined ? {} : { modelo: opciones.geometriaVaca }),
  })
  escena.add(hato.grupo)

  return {
    escena,
    mundo,
    mallaVacas: hato.mallas[0] ?? hato.grupo.children[0] as unknown as InstancedMesh,
    mallasVacas: hato.mallas,
    maximoVacas,

    get dibujadas() {
      return hato.dibujadas
    },

    get idsDibujadas() {
      return hato.idsDibujadas
    },

    actualizarVacas(vacas) {
      hato.actualizar(
        vacas.map((vaca) => ({
          id: vaca.id,
          x: vaca.x,
          z: vaca.z,
          giro: vaca.giro,
          escala: mundo.altoVaca,
          opacidad: vaca.opacidad,
          aspecto: vaca.aspecto,
        })),
      )
    },

    animalEnImpacto(objeto, instancia) {
      return hato.animalEnImpacto(objeto as never, instancia)
    },

    lugarDe(animalId) {
      return hato.lugarDe(animalId)
    },

    actualizarIndicador(imagen) {
      escribirImagen(panel.textura, imagen)
    },

    encuadrar(camara) {
      /** Cámara a la altura de los ojos, desde el callejón, mirando la báscula. */
      camara.position.set(-1.4, 1.6, 3.1)
      camara.lookAt(mundo.bascula.x, 0.9, mundo.bascula.z)
    },
  }
}
