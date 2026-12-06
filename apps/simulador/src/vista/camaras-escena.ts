import {
  DataTexture,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  UnsignedByteType,
  Vector3,
  WebGLRenderTarget,
} from 'three'

import type { ImagenEnGris } from '@rancho/captura'
import { disposicionDePantalla } from '../pantalla/generador.ts'
import {
  CAMARAS_DE_CAMPO,
  especificacionDeCamara,
  type Cuadrilatero3,
  type EspecificacionDeCamara,
  type FraccionDeLaFoto,
  type Matriz4,
  type NombreDeCamara,
  type Vec3,
} from './camaras.ts'
import { dibujarArete } from './letras.ts'
import type { MundoDeJornada } from './jornada.ts'

/**
 * Las tres cámaras de campo de la jornada (R-69), en Three.js.
 *
 * Cada cámara es una `PerspectiveCamera` que dibuja a su `WebGLRenderTarget` con
 * la resolución y el ritmo que dice `camaras.ts`. Aquí se arma el puesto que ve
 * cada una: el indicador que mira el celular, la placa del arete de la manga y el
 * corral de espera.
 *
 * Este archivo **no** crea `WebGLRenderer` ni toca el DOM, así que se arma en
 * Node y se prueba sin GPU. Dibujar sí necesita GPU, y eso pasa en
 * `vista/jornada-mando.ts`, que le pasa el renderer de la escena principal.
 *
 * Regla: una cámara **no** es la verdad. El indicador que mira el celular es el
 * mismo que ve el operador —la foto del emulador de pantalla de R-57, que es lo
 * que estaría en campo—, no el peso de `verdad.jsonl`. Lo único que la cámara de
 * la manga muestra de la verdad es el arete, y se muestra tal cual; su lectura
 * por cámara queda para otro incremento.
 */

/** Ancho del panel del indicador en metros, igual que el de la escena principal. */
export const ANCHO_DEL_PANEL = 0.52
/** Alto del panel del indicador en metros, igual que el de la escena principal. */
export const ALTO_DEL_PANEL = 0.52 * 0.42
/** Altura del centro del panel sobre el piso, en metros. */
export const ALTURA_DEL_PANEL = 1.35

/**
 * Las capas de Three.js que separan lo que ve cada quien.
 *
 * - La capa 0 es la escena del rancho: el operador y las cámaras de la manga y
 *   del corral la ven.
 * - La capa 1 son los puestos de las cámaras que no deben salir en la vista del
 *   operador: la placa del arete.
 * - La capa 2 es el panel nítido que mira el celular. El celular ve solo esa
 *   capa, así su cuadro es la pantalla del indicador y nada más, como una foto de
 *   cerca.
 */
export const CAPA_DEL_RANCHO = 0
export const CAPA_DE_LOS_PUESTOS = 1
export const CAPA_DEL_CELULAR = 2

export interface CamaraDeCampo {
  readonly especificacion: EspecificacionDeCamara
  readonly camara: PerspectiveCamera
  readonly destino: WebGLRenderTarget
  /** La matriz de vista por proyección en columnas, como la quiere el lector. */
  matrizVistaProyeccion(): Matriz4
  /** Las cuatro esquinas del panel del indicador que mira, si mira alguna. */
  esquinasDelPanel(): Cuadrilatero3 | null
  liberar(): void
}

/**
 * Las cuatro esquinas de un plano vertical en su propio espacio, en el orden que
 * pide la calibración: arriba-izquierda, arriba-derecha, abajo-derecha y
 * abajo-izquierda **del plano**, no de la foto.
 *
 * Para el panel del indicador ese orden es el de su textura: la esquina de arriba
 * a la izquierda es la de la primera fila y la primera columna de la foto del
 * emulador. El orden de la foto lo resuelve `ordenarEsquinasEnLaFoto`, que no
 * depende de por dónde mire la cámara.
 */
export function esquinasDelPlano(
  centro: Vec3,
  ancho: number,
  alto: number,
  giroY = 0,
): Cuadrilatero3 {
  const medioAncho = ancho / 2
  const medioAlto = alto / 2
  const coseno = Math.cos(giroY)
  const seno = Math.sin(giroY)
  /** El plano mira hacia −Z; su derecha en la escena es +X girada por `giroY`. */
  const derecha = { x: coseno, z: -seno }
  const punto = (lado: number, vertical: number): Vec3 => ({
    x: centro.x + derecha.x * medioAncho * lado,
    y: centro.y + medioAlto * vertical,
    z: centro.z + derecha.z * medioAncho * lado,
  })
  return [punto(-1, 1), punto(1, 1), punto(1, -1), punto(-1, -1)]
}

/** Copia una imagen en grises a una textura RGBA, con la fila de arriba arriba. */
export function texturaDeGrises(
  imagen: ImagenEnGris,
  textura: DataTexture,
  espacioDeColor: string = NoColorSpace,
): void {
  const necesarios = imagen.ancho * imagen.alto * 4
  const actual = textura.image.data as Uint8Array | undefined
  if (
    actual === undefined ||
    textura.image.width !== imagen.ancho ||
    textura.image.height !== imagen.alto ||
    actual.length !== necesarios
  ) {
    textura.image = { data: new Uint8Array(necesarios), width: imagen.ancho, height: imagen.alto }
  }

  const datos = textura.image.data as Uint8Array
  for (let y = 0; y < imagen.alto; y += 1) {
    /** En una `DataTexture` la fila cero queda abajo del plano. */
    const destino = (imagen.alto - 1 - y) * imagen.ancho
    const origen = y * imagen.ancho
    for (let x = 0; x < imagen.ancho; x += 1) {
      const gris = imagen.pixeles[origen + x] ?? 0
      const base = (destino + x) * 4
      datos[base] = gris
      datos[base + 1] = gris
      datos[base + 2] = gris
      datos[base + 3] = 255
    }
  }
  textura.colorSpace = espacioDeColor as typeof textura.colorSpace
  textura.needsUpdate = true
}

/**
 * La zona de los dígitos y la carcasa dentro de la foto del panel, en fracciones
 * de la foto.
 *
 * No son constantes escritas a mano: salen de `disposicionDePantalla`, la misma
 * función con la que el emulador de pantalla de R-57 pinta la foto. Así la
 * calibración del lector y el dibujo de la cámara no se pueden desalinear sin que
 * una prueba lo note.
 */
export type FraccionesDelPanel = {
  readonly carcasa: FraccionDeLaFoto
  readonly digitos: FraccionDeLaFoto
}

export function fraccionesDelPanel(ancho: number, alto: number): FraccionesDelPanel {
  const disposicion = disposicionDePantalla(ancho, alto)
  const comoFraccion = (rectangulo: {
    readonly x: number
    readonly y: number
    readonly ancho: number
    readonly alto: number
  }): FraccionDeLaFoto => ({
    x: rectangulo.x / ancho,
    y: rectangulo.y / alto,
    ancho: rectangulo.ancho / ancho,
    alto: rectangulo.alto / alto,
  })
  return { carcasa: comoFraccion(disposicion.caja), digitos: comoFraccion(disposicion.digitos) }
}

/** El panel que mira la cámara del celular: la foto del indicador como textura. */
export interface PanelDelCelular {
  readonly malla: Mesh
  readonly textura: DataTexture
  /** Las esquinas del panel en su propio espacio, arriba-izquierda de la foto primero. */
  readonly esquinas: Cuadrilatero3
  /**
   * Pinta la foto del instante. `tapada` es lo que dice la sesión: el lodo cubre
   * la pantalla y el lector no puede leerla.
   */
  pintar(imagen: ImagenEnGris, tapada?: boolean): void
  liberar(): void
}

/**
 * El panel del indicador que ve el celular.
 *
 * Es una copia nítida del indicador a medio metro de la lente, sin luces:
 * `MeshBasicMaterial`, porque lo que se quiere leer son los pixeles de la foto
 * del emulador tal cual, no una versión iluminada. La textura no declara espacio
 * de color, así que los bytes llegan al render target sin conversión y el lector
 * ve exactamente lo que pintó R-57.
 *
 * Cuando el lodo tapa la pantalla, la textura se cubre con el mismo barro que se
 * vería en campo: el lector recibe una foto que no dice nada y lo reporta, en vez
 * de leer un número que en el rancho nadie podría ver.
 */
export function construirPanelDelCelular(
  centro: Vec3,
  ancho = ANCHO_DEL_PANEL,
  alto = ALTO_DEL_PANEL,
): PanelDelCelular {
  const textura = new DataTexture(new Uint8Array(4 * 4), 2, 2, RGBAFormat, UnsignedByteType)
  /**
   * Sin conversión de color: los bytes de la foto del emulador entran tal cual.
   * Si la textura declarara sRGB, el sombreador la convertiría a lineal y la
   * salida la volvería a convertir; cualquier redondeo se come el contraste de un
   * segmento apagado contra el panel.
   */
  textura.colorSpace = NoColorSpace
  textura.needsUpdate = true

  /** La última foto sin tapar, para volver a ella cuando el lodo se va. */
  let ultimaSinTapar: ImagenEnGris | null = null

  const malla = new Mesh(
    new PlaneGeometry(ancho, alto),
    /** Sin luces: la pantalla se lee, no se ilumina. */
    new MeshBasicMaterial({ map: textura, side: DoubleSide }),
  )
  malla.name = 'panel-del-celular'
  malla.position.set(centro.x, centro.y, centro.z)
  malla.layers.set(CAPA_DEL_CELULAR)

  return {
    malla,
    textura,
    esquinas: esquinasDelPlano(centro, ancho, alto),
    pintar(imagen, tapada = false) {
      if (!tapada) {
        ultimaSinTapar = imagen
        texturaDeGrises(imagen, textura, NoColorSpace)
        malla.visible = imagen.ancho > 0 && imagen.alto > 0
        return
      }
      texturaDeGrises(imagenDelLodo(ultimaSinTapar ?? imagen), textura, NoColorSpace)
      malla.visible = true
    },
    liberar() {
      textura.dispose()
      malla.geometry.dispose()
      ;(malla.material as MeshBasicMaterial).dispose()
    },
  }
}

/**
 * La foto que se ve cuando el lodo cubre la pantalla: casi toda oscura, con unas
 * manchas claras de barro.
 *
 * Es presentación del laboratorio: el lodo no tiene forma ni color medidos. Lo que
 * sí es cierto es que tapa los dígitos, y por eso lo que queda son manchas y no
 * un número. Es determinista: la misma foto da el mismo barro.
 */
export function imagenDelLodo(base: ImagenEnGris): ImagenEnGris {
  const { ancho, alto } = base
  const pixeles = new Uint8Array(ancho * alto)
  const manchas = [
    { x: ancho * 0.3, y: alto * 0.4, radio: Math.min(ancho, alto) * 0.5 },
    { x: ancho * 0.72, y: alto * 0.66, radio: Math.min(ancho, alto) * 0.42 },
    { x: ancho * 0.52, y: alto * 0.22, radio: Math.min(ancho, alto) * 0.3 },
  ]
  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      /** El barro se apoya sobre la foto: deja ver la silueta de la carcasa y nada más. */
      const fondo = (base.pixeles[y * ancho + x] ?? 0) * 0.18
      let barro = 0
      for (const mancha of manchas) {
        const distancia = Math.hypot(x - mancha.x, y - mancha.y) / Math.max(1, mancha.radio)
        if (distancia < 1) {
          barro = Math.max(barro, 58 + 22 * (1 - distancia))
        }
      }
      pixeles[y * ancho + x] = Math.min(255, Math.max(0, Math.round(fondo + barro)))
    }
  }
  return { ancho, alto, pixeles }
}

/** La placa del arete que ve la cámara de la manga. */
export interface PlacaDelArete {
  readonly malla: Mesh
  readonly textura: DataTexture
  /** Lo que la placa no supo dibujar; vacío cuando dibujó todo el arete. */
  pintarArete(arete: string | null): readonly string[]
  colocar(x: number, z: number): void
  liberar(): void
}

/**
 * La placa con el arete del animal, arriba de la manga, mirando a la cámara.
 *
 * El arete es el de la verdad sintética. Si el animal todavía no tiene arete, la
 * placa lo dice y no se inventa un número. Las letras se dibujan con el mapa de
 * bits de `letras.ts`: sin `canvas` y sin depender de la fuente de la máquina.
 */
export function construirPlacaDelArete(): PlacaDelArete {
  const inicial = dibujarArete('SIN ARETE')
  const textura = new DataTexture(
    new Uint8Array(inicial.imagen.ancho * inicial.imagen.alto * 4),
    inicial.imagen.ancho,
    inicial.imagen.alto,
    RGBAFormat,
    UnsignedByteType,
  )
  textura.needsUpdate = true

  const proporcion = inicial.imagen.ancho / inicial.imagen.alto
  const alto = 0.16
  const malla = new Mesh(
    new PlaneGeometry(alto * proporcion, alto),
    new MeshBasicMaterial({ map: textura, side: DoubleSide }),
  )
  malla.name = 'placa-del-arete'
  malla.layers.set(CAPA_DE_LOS_PUESTOS)
  texturaDeGrises(inicial.imagen, textura)

  return {
    malla,
    textura,
    pintarArete(arete) {
      const limpio = (arete ?? '').trim()
      const dibujo = dibujarArete(limpio.length === 0 ? 'SIN ARETE' : limpio)
      texturaDeGrises(dibujo.imagen, textura)
      return dibujo.faltantes
    },
    colocar(x, z) {
      malla.position.set(x + 0.12, 1.62, z - 0.12)
    },
    liberar() {
      textura.dispose()
      malla.geometry.dispose()
      ;(malla.material as MeshBasicMaterial).dispose()
    },
  }
}

/** Las tres cámaras de campo y los puestos que miran. */
export interface CamarasDeCampo {
  /** El grupo con los puestos de las cámaras, separado de la escena del rancho. */
  readonly grupo: Group
  readonly celular: CamaraDeCampo
  readonly manga: CamaraDeCampo
  readonly corral: CamaraDeCampo
  readonly panelDelCelular: PanelDelCelular
  readonly placa: PlacaDelArete
  porNombre(nombre: NombreDeCamara): CamaraDeCampo
  liberar(): void
}

export interface ParametrosDeCamaras {
  readonly mundo: MundoDeJornada
}

/** El alto de una foto de indicador con la que se saca la zona de los dígitos. */
const FOTO_DE_REFERENCIA = Object.freeze({ ancho: 240, alto: 101 })

function crearCamara(
  especificacion: EspecificacionDeCamara,
  posicion: Vec3,
  mira: Vec3,
  campoDeVision: number,
  capas: readonly number[],
  esquinasDelPanel: (() => Cuadrilatero3 | null) | null = null,
): CamaraDeCampo {
  const camara = new PerspectiveCamera(
    campoDeVision,
    especificacion.ancho / especificacion.alto,
    0.05,
    120,
  )
  camara.position.set(posicion.x, posicion.y, posicion.z)
  camara.lookAt(new Vector3(mira.x, mira.y, mira.z))
  camara.updateMatrixWorld(true)
  camara.name = `camara-${especificacion.nombre}`

  /** Las capas se reemplazan, no se suman: la cámara ve solo lo que se le dice. */
  camara.layers.set(capas[0] ?? CAPA_DEL_RANCHO)
  for (const capa of capas.slice(1)) {
    camara.layers.enable(capa)
  }

  const destino = new WebGLRenderTarget(especificacion.ancho, especificacion.alto, {
    depthBuffer: true,
    stencilBuffer: false,
  })
  destino.texture.name = `cuadro-${especificacion.nombre}`
  /**
   * El cuadro se lee de vuelta con `readRenderTargetPixels` y se compara con la
   * foto del emulador: cualquier conversión de color en el camino mueve los
   * grises. Sin espacio de color, lo que escribe el sombreador es lo que se lee.
   */
  destino.texture.colorSpace = NoColorSpace

  return {
    especificacion,
    camara,
    destino,
    matrizVistaProyeccion() {
      camara.updateMatrixWorld(true)
      /**
       * `projectionMatrix × matrixWorldInverse`: la matriz que lleva un punto de la
       * escena al cuadro de la cámara. Sin el segundo factor el punto queda como si
       * la cámara estuviera en el origen mirando al frente, y todo cae detrás.
       */
      const vistaProyeccion = new Matrix4().multiplyMatrices(
        camara.projectionMatrix,
        camara.matrixWorldInverse,
      )
      return [...vistaProyeccion.elements] as unknown as Matriz4
    },
    esquinasDelPanel: () => (esquinasDelPanel === null ? null : esquinasDelPanel()),
    liberar() {
      destino.dispose()
    },
  }
}

/**
 * Arma las tres cámaras de campo de la jornada.
 *
 * Las tres miran la misma escena que el operador: no hay una escena aparte por
 * cámara. Lo que cambia es el punto de vista, la resolución y la capa, y por eso
 * lo que se ve en los recuadros es el mismo rancho que en la vista grande.
 */
export function construirCamarasDeCampo(
  escena: Scene,
  parametros: ParametrosDeCamaras,
): CamarasDeCampo {
  const { mundo } = parametros
  const grupo = new Group()
  grupo.name = 'camaras-de-campo'

  const centroDelPanel: Vec3 = {
    x: mundo.indicador.x,
    y: ALTURA_DEL_PANEL,
    z: mundo.indicador.z,
  }
  const panelDelCelular = construirPanelDelCelular(centroDelPanel)
  const placa = construirPlacaDelArete()
  grupo.add(panelDelCelular.malla, placa.malla)
  escena.add(grupo)

  /**
   * El celular está a medio metro del panel y un poco de lado: el soporte nunca
   * queda perfectamente de frente, y la calibración por proyección tiene algo que
   * enderezar, igual que en campo.
   *
   * Va **del lado de afuera de la manga**, que es de donde se ve la pantalla: el
   * panel mira hacia +Z y quien lo lee está ahí. Ponerlo del otro lado daría la
   * foto espejeada, y un número espejeado no es un número.
   */
  const celular = crearCamara(
    especificacionDeCamara('celular'),
    {
      x: centroDelPanel.x + 0.08,
      y: centroDelPanel.y + 0.03,
      z: centroDelPanel.z + 0.5,
    },
    centroDelPanel,
    30,
    [CAPA_DEL_CELULAR],
    () => panelDelCelular.esquinas,
  )

  const manga = crearCamara(
    especificacionDeCamara('manga'),
    { x: mundo.bascula.x - 0.25, y: 2.6, z: mundo.bascula.z },
    { x: mundo.bascula.x + 0.1, y: 1.2, z: mundo.bascula.z },
    38,
    [CAPA_DEL_RANCHO, CAPA_DE_LOS_PUESTOS],
  )

  const corral = crearCamara(
    especificacionDeCamara('corral'),
    {
      x: mundo.corral.x,
      y: Math.max(2.6, mundo.corral.largo * 0.4),
      z: mundo.corral.z + mundo.corral.largo / 2 + 1.4,
    },
    { x: mundo.corral.x, y: 0.9, z: mundo.corral.z },
    52,
    [CAPA_DEL_RANCHO, CAPA_DE_LOS_PUESTOS],
  )

  placa.colocar(mundo.bascula.x, mundo.bascula.z)

  const camaras: readonly CamaraDeCampo[] = [celular, manga, corral]

  return {
    grupo,
    celular,
    manga,
    corral,
    panelDelCelular,
    placa,
    porNombre(nombre) {
      const encontrada = camaras.find((camara) => camara.especificacion.nombre === nombre)
      if (encontrada === undefined) {
        throw new RangeError(`No hay una cámara de campo llamada «${nombre}».`)
      }
      return encontrada
    },
    liberar() {
      for (const camara of camaras) {
        camara.liberar()
      }
      panelDelCelular.liberar()
      placa.liberar()
    },
  }
}

/**
 * La zona de los dígitos del panel, en fracciones de la foto del indicador.
 *
 * La foto con la que se calcula es la que la vista le pide al emulador (240 ×
 * 101): la disposición cambia poquísimo con el tamaño, y usar una sola evita que
 * la calibración dependa de si el aparato tiene una pantalla más grande.
 */
export const FRACCION_DE_DIGITOS: FraccionDeLaFoto = fraccionesDelPanel(
  FOTO_DE_REFERENCIA.ancho,
  FOTO_DE_REFERENCIA.alto,
).digitos

/** Las cámaras que la jornada muestra en recuadros, en el orden en que se ven. */
export const CAMARAS_VISIBLES: readonly NombreDeCamara[] = CAMARAS_DE_CAMPO.map(
  (camara) => camara.nombre,
)
