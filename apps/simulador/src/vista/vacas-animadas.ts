import {
  AnimationClip,
  AnimationMixer,
  Box3,
  Color,
  Group,
  Mesh,
  Object3D,
  MeshStandardMaterial,
  Vector3,
} from 'three'
import { clone as clonarConEsqueleto } from 'three/addons/utils/SkeletonUtils.js'

import type { VacaDibujadaJornada } from './jornada.ts'
import { colorDeVaca } from './pelaje.ts'

/**
 * Las vacas con modelo y animación de caminar (R-73).
 *
 * El paquete «Farm Animals» de Quaternius trae la vaca con su animación de
 * caminar. Un `InstancedMesh` dibuja mil vacas con un trazo, pero no puede
 * animar cada esqueleto por separado: por eso aquí hay dos caminos.
 *
 * 1. Las primeras `capacidad` vacas del día llevan el modelo de verdad, con su
 *    esqueleto y su animación de caminar.
 * 2. Las demás siguen como figura fusionada, que pesa casi nada.
 *
 * La capacidad sale de la calidad que eligió David: en «baja» ninguna vaca
 * animada (la laptop vieja solo tiene que alcanzar 30 cuadros), en «media» cuatro
 * y en «alta» diez. Nunca se animan más de las que caben en la manga a la vez,
 * porque las que esperan en el corral no se alcanzan a ver de cerca.
 *
 * **La animación no corre con el reloj de la pared.** Se le pasa el avance del
 * paso (`zancada`) que calcula `jornada.ts` con la distancia recorrida, así las
 * patas no patinan a x1 ni vuelan a x20 y en pausa se quedan quietas. Es la misma
 * regla que la ventana de cuadros de la cámara ([INC-014](../../../../../docs/product/increments/INC-014-modo-jornada.md)).
 *
 * No crea `WebGLRenderer` ni toca el DOM: se arma en Node y se prueba sin GPU.
 */

/** El modelo cargado de la vaca, con sus animaciones. */
export interface ModeloDeVacaAnimado {
  readonly escena: Object3D
  readonly animaciones: readonly AnimationClip[]
}

export interface BancoDeVacasAnimadas {
  /** El grupo que se agrega a la escena. */
  readonly grupo: Group
  /** Cuántas vacas del día llevan este modelo. */
  readonly capacidad: number
  /**
   * Coloca las vacas animadas y devuelve los ids de las que dibujó, para que la
   * figura fusionada no las pinte otra vez encima.
   */
  actualizar(vacas: readonly VacaDibujadaJornada[], altoVaca: number): ReadonlySet<string>
  /** Cuántas vacas están dibujadas con el modelo en este cuadro. */
  readonly dibujadas: number
  liberar(): void
}

/** Pistas del nombre de la animación de caminar en el paquete de Quaternius. */
const PISTAS_DE_CAMINAR = ['walk', 'caminar', 'walking', 'move'] as const

/**
 * La animación de caminar del modelo, o `null` si el paquete no trae ninguna.
 *
 * Un modelo sin animación se sigue dibujando, pero quieto: no se le inventa un
 * paso con código porque se vería peor que la figura simple.
 */
export function animacionDeCaminar(
  animaciones: readonly AnimationClip[],
): AnimationClip | null {
  if (animaciones.length === 0) {
    return null
  }
  const porNombre = animaciones.find((clip) =>
    PISTAS_DE_CAMINAR.some((pista) => clip.name.toLowerCase().includes(pista)),
  )
  return porNombre ?? null
}

/** Escala el modelo para que mida `altoVaca` metros con las patas en el piso. */
function normalizar(objeto: Object3D, altoVaca: number): void {
  objeto.updateMatrixWorld(true)
  const caja = new Box3().setFromObject(objeto)
  const alto = caja.max.y - caja.min.y
  const escala = Number.isFinite(alto) && alto > 0 ? altoVaca / alto : 1
  objeto.scale.setScalar(escala)
  objeto.updateMatrixWorld(true)

  /** Con las patas en y = 0 y el centro del cuerpo en el origen. */
  const despues = new Box3().setFromObject(objeto)
  const centro = despues.getCenter(new Vector3())
  objeto.position.x -= centro.x
  objeto.position.z -= centro.z
  objeto.position.y -= despues.min.y
}

/** Pinta el pelaje de la vaca y deja que reciba y proyecte sombra. */
function pintar(objeto: Object3D, color: number): void {
  const pelaje = new Color(color)
  objeto.traverse((hijo) => {
    if (!(hijo instanceof Mesh)) {
      return
    }
    hijo.castShadow = true
    hijo.receiveShadow = true
    /**
     * Cada vaca necesita su propio material: el color del pelaje va en el
     * material, no en la instancia, porque son objetos distintos. De otro modo
     * pintar una pintaría todo el hato.
     */
    const original = hijo.material
    const materiales = Array.isArray(original) ? original : [original]
    const nuevos = materiales.map((material) => {
      const copia = material.clone() as MeshStandardMaterial
      if ('color' in copia && copia.color instanceof Color) {
        /** El pelaje se multiplica por la textura original del modelo. */
        copia.color.copy(pelaje)
      }
      return copia
    })
    hijo.material = Array.isArray(original) ? nuevos : (nuevos[0] ?? original)
  })
}

/**
 * Arma el banco de vacas animadas.
 *
 * `capacidad` en cero devuelve `null`: en calidad baja toda la escena va con la
 * figura fusionada, que es lo que hace que la laptop vieja llegue a 30 cuadros.
 */
export function construirBancoDeVacas(
  modelo: ModeloDeVacaAnimado | null,
  capacidad: number,
): BancoDeVacasAnimadas | null {
  if (modelo === null || capacidad <= 0) {
    return null
  }

  const grupo = new Group()
  grupo.name = 'vacas-animadas'

  const animacion = animacionDeCaminar(modelo.animaciones)
  const duracion = animacion?.duration ?? 0

  const vacas: {
    readonly raiz: Group
    readonly mixer: AnimationMixer
    readonly accion: ReturnType<AnimationMixer['clipAction']> | null
  }[] = []

  for (let i = 0; i < capacidad; i += 1) {
    const copia = clonarConEsqueleto(modelo.escena)
    const raiz = new Group()
    raiz.name = `vaca-animada-${String(i)}`
    raiz.add(copia)
    raiz.visible = false
    grupo.add(raiz)

    const mixer = new AnimationMixer(copia)
    const accion = animacion === null ? null : mixer.clipAction(animacion)
    if (accion !== null) {
      accion.play()
      /** El paso lo marca la distancia andada, no el reloj. */
      accion.paused = true
      accion.time = 0
    }
    vacas.push({ raiz, mixer, accion })
  }

  let dibujadas = 0

  return {
    grupo,
    capacidad,
    get dibujadas() {
      return dibujadas
    },
    actualizar(lista, altoVaca) {
      const ids = new Set<string>()
      let usadas = 0
      for (const vaca of lista) {
        if (usadas >= vacas.length) {
          break
        }
        if (vaca.opacidad <= 0) {
          continue
        }
        const hueco = vacas[usadas]
        if (hueco === undefined) {
          break
        }
        usadas += 1
        ids.add(vaca.id)

        hueco.raiz.visible = true
        hueco.raiz.position.set(vaca.x, 0, vaca.z)
        hueco.raiz.rotation.y = vaca.giro
        normalizar(hueco.raiz.children[0] ?? hueco.raiz, altoVaca)
        pintar(hueco.raiz, colorDeVaca(vaca.id))

        if (hueco.accion !== null && duracion > 0) {
          /** Con la pata en el piso cuando está quieta y el paso cuando camina. */
          hueco.accion.time = vaca.caminando ? vaca.zancada * duracion : 0
        }
        hueco.mixer.update(0)
      }

      /** Las que no se usaron en este cuadro se apagan; no se borran. */
      for (let i = usadas; i < vacas.length; i += 1) {
        const hueco = vacas[i]
        if (hueco !== undefined) {
          hueco.raiz.visible = false
        }
      }
      dibujadas = usadas
      return ids
    },
    liberar() {
      for (const vaca of vacas) {
        vaca.mixer.stopAllAction()
        vaca.mixer.uncacheRoot(vaca.raiz)
      }
      grupo.clear()
    },
  }
}
