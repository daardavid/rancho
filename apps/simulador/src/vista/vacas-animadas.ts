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
  /**
   * El id de la vaca a la que pertenece un objeto de este banco (R-73).
   *
   * El raycaster devuelve la malla del esqueleto, no la raíz de la vaca: se
   * sube por los padres hasta la raíz del hueco y de ahí sale el animal. Sirve
   * para que tocar una vaca animada diga de quién es el peso, igual que tocar
   * una figura fusionada.
   */
  idDelObjeto(objeto: Object3D): string | null
  liberar(): void
}

/** Pistas del nombre de la animación de caminar en el paquete de Quaternius. */
const PISTAS_DE_CAMINAR = ['walk', 'caminar', 'walking', 'move'] as const

/**
 * La animación de caminar del modelo, o `null` si el paquete no trae ninguna.
 *
 * El paquete de Quaternius trae «Walk» y «WalkSlow»; se prefiere «Walk», que es
 * el paso normal de una vaca que entra a la manga. Un modelo sin animación se
 * sigue dibujando, pero quieto: no se le inventa un paso con código porque se
 * vería peor que la figura simple.
 */
export function animacionDeCaminar(
  animaciones: readonly AnimationClip[],
): AnimationClip | null {
  if (animaciones.length === 0) {
    return null
  }
  /** El nombre de la pista es «Armature|Walk»; cuenta lo que va después de la barra. */
  const nombreCorto = (clip: AnimationClip): string =>
    (clip.name.split('|').at(-1) ?? clip.name).trim().toLowerCase()

  /** Primero el paso normal exacto, y solo si no hay uno, el que lo mencione. */
  const exacta = animaciones.find((clip) => nombreCorto(clip) === 'walk')
  if (exacta !== undefined) {
    return exacta
  }
  return (
    animaciones.find((clip) =>
      PISTAS_DE_CAMINAR.some((pista) => nombreCorto(clip).includes(pista)),
    ) ?? null
  )
}

/** Los metros que un modelo normalizado pisa con las patas, medido una vez. */
interface MedidasDelModelo {
  readonly escala: number
  /** Desplazamiento en el espacio del modelo para centrarlo y ponerlo en el piso. */
  readonly centrado: Vector3
}

/**
 * Mide el modelo en su pose de reposo, **una sola vez**.
 *
 * Medir cada vaca en cada cuadro sería carísimo: `Box3.setFromObject` recorre
 * todas las mallas. Como las copias del modelo miden lo mismo, la escala y el
 * centrado se calculan una vez y se aplican igual a todas.
 */
function medirModelo(objeto: Object3D, altoVaca: number): MedidasDelModelo {
  objeto.updateMatrixWorld(true)
  const caja = new Box3().setFromObject(objeto)
  const alto = caja.max.y - caja.min.y
  const escala = Number.isFinite(alto) && alto > 0 ? altoVaca / alto : 1
  const centro = caja.getCenter(new Vector3())
  /** En el espacio del modelo, no de la escena: el escalado va en la raíz. */
  return { escala, centrado: new Vector3(-centro.x, -caja.min.y, -centro.z) }
}

/**
 * Deja la vaca de pie sobre su punto, mirando hacia donde dice la jornada.
 *
 * El modelo de Quaternius mira hacia +Z y la jornada dibuja a las vacas mirando
 * hacia +X, que es el camino a la salida. Por eso el modelo lleva un cuarto de
 * vuelta además del giro de la vaca: sin él, el animal caminaría de lado.
 */
function acomodar(
  raiz: Object3D,
  medidas: MedidasDelModelo,
  x: number,
  z: number,
  giro: number,
): void {
  raiz.position.set(x, 0, z)
  raiz.rotation.y = giro + Math.PI / 2
  raiz.scale.setScalar(medidas.escala)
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
     * Una malla con esqueleto no tiene caja propia hasta que se calcula, y
     * Three.js puede creer que está fuera del cuadro cuando la vaca se mueve.
     * Como el hato de la manga son pocas vacas, se dibuja siempre: el costo de
     * un trazo de más es menor que el de una vaca que desaparece al caminar.
     */
    hijo.frustumCulled = false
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

/** Un hueco del banco: una copia del modelo con su mezclador de animación. */
interface HuecoDeVaca {
  readonly raiz: Group
  readonly cuerpo: Object3D
  readonly mixer: AnimationMixer
  readonly accion: ReturnType<AnimationMixer['clipAction']> | null
  /** La vaca que ocupa el hueco en este cuadro; `null` si está libre. */
  id: string | null
  /** El pelaje pintado, para no clonar materiales si no cambió de vaca. */
  pelaje: number | null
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

  /**
   * Las medidas se calculan en el primer cuadro, cuando ya se sabe el alto de la
   * vaca en la escena, y de ahí en adelante se reutilizan: medir cada copia en
   * cada cuadro sería carísimo y todas miden lo mismo.
   */
  let medidas: MedidasDelModelo | null = null

  /**
   * El «cuerpo» es la copia que se mueve y se pinta; la «raíz» solo lleva su
   * lugar en la escena y su giro. Separarlas deja el centrado del modelo quieto
   * mientras la vaca camina.
   */
  const crear = (indice: number): HuecoDeVaca => {
    const cuerpo = clonarConEsqueleto(modelo.escena)
    const raiz = new Group()
    raiz.name = `vaca-animada-${String(indice)}`
    raiz.add(cuerpo)
    raiz.visible = false
    grupo.add(raiz)

    const mixer = new AnimationMixer(cuerpo)
    const accion = animacion === null ? null : mixer.clipAction(animacion)
    if (accion !== null) {
      accion.play()
      /** El paso lo marca la distancia andada, no el reloj. */
      accion.paused = true
      accion.time = 0
    }
    mixer.update(0)
    return { raiz, cuerpo, mixer, accion, id: null, pelaje: null }
  }

  const vacas: HuecoDeVaca[] = []
  for (let i = 0; i < capacidad; i += 1) {
    vacas.push(crear(i))
  }

  let dibujadas = 0

  return {
    grupo,
    capacidad,
    get dibujadas() {
      return dibujadas
    },
    actualizar(lista, altoVaca) {
      /** La primera vez se mide el modelo; todas las vacas de la jornada miden lo mismo. */
      if (medidas === null) {
        medidas = medirModelo(modelo.escena, altoVaca)
        for (const vaca of vacas) {
          vaca.cuerpo.position.copy(medidas.centrado)
        }
      }
      const escala = medidas

      const ids = new Set<string>()
      const usados = new Set<HuecoDeVaca>()

      /** El hueco que ya tenía esta vaca, para que su animación no salte. */
      const huecoPrevio = (id: string): HuecoDeVaca | undefined =>
        vacas.find((candidato) => candidato.id === id && !usados.has(candidato))

      /** El primer hueco libre, de izquierda a derecha. */
      const huecoLibre = (): HuecoDeVaca | undefined =>
        vacas.find((candidato) => !usados.has(candidato))

      for (const vaca of lista) {
        if (vaca.opacidad <= 0) {
          continue
        }
        const hueco = huecoPrevio(vaca.id) ?? huecoLibre()
        if (hueco === undefined) {
          /** Se acabaron los huecos animados: esta vaca va como figura fusionada. */
          break
        }
        usados.add(hueco)
        ids.add(vaca.id)

        hueco.raiz.visible = true
        acomodar(hueco.raiz, escala, vaca.x, vaca.z, vaca.giro)

        /** El pelaje se pinta solo cuando cambia el animal del hueco. */
        const color = colorDeVaca(vaca.id)
        if (hueco.id !== vaca.id || hueco.pelaje !== color) {
          pintar(hueco.cuerpo, color)
          hueco.id = vaca.id
          hueco.pelaje = color
        }

        if (hueco.accion !== null && duracion > 0) {
          /** Con la pata en el piso cuando está quieta y el paso cuando camina. */
          hueco.accion.time = vaca.caminando ? vaca.zancada * duracion : 0
        }
        hueco.mixer.update(0)
      }

      /** Las que no se usaron en este cuadro se apagan; no se borran. */
      let dibujadasAhora = 0
      for (const hueco of vacas) {
        if (!usados.has(hueco)) {
          hueco.raiz.visible = false
          hueco.id = null
          continue
        }
        dibujadasAhora += 1
      }
      dibujadas = dibujadasAhora
      return ids
    },
    idDelObjeto(objeto) {
      /**
       * La malla que devuelve el raycaster cuelga del cuerpo, que cuelga de la
       * raíz del hueco. Se sube hasta encontrar esa raíz: lo de arriba (el
       * grupo del banco) no es de ninguna vaca.
       */
      let actual: Object3D | null = objeto
      while (actual !== null) {
        const hueco = vacas.find((candidato) => candidato.raiz === actual)
        if (hueco !== undefined) {
          return hueco.id
        }
        actual = actual.parent
      }
      return null
    },
    liberar() {
      for (const vaca of vacas) {
        vaca.mixer.stopAllAction()
        vaca.mixer.uncacheRoot(vaca.cuerpo)
      }
      grupo.clear()
    },
  }
}
