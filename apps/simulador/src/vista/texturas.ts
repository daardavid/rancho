import { EquirectangularReflectionMapping, SRGBColorSpace, Texture, TextureLoader } from 'three'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'

import {
  elegirRecursosDeJornada,
  usaVacaAnimada,
  type CalidadJornada,
  type PapelDeTextura,
} from './materiales.ts'
import { cargarModeloAnimadoDeVaca, type ModeloAnimadoCargado } from './modelos.ts'
import type { RecursoVista } from './carga.ts'

/**
 * Carga las texturas y el cielo de la jornada (R-73).
 *
 * Este archivo es la única parte de los recursos de la escena que toca la red:
 * pide al servidor de la vista los archivos de `RANCHO_RECURSOS` y los deja
 * listos como `Texture`. La lógica de qué recurso va en cada parte vive en
 * `materiales.ts`, que no toca la red y se prueba sin navegador.
 *
 * **Ningún recurso faltante rompe la vista.** Cada textura se pide por separado y
 * la que falla se queda en `null`; la escena la dibuja de color plano. Los avisos
 * de lo que faltó los arma `materiales.ts` y `jornada-mando.ts` los enseña.
 */

/** Las texturas ya cargadas para la escena del día. */
export interface TexturasDeLaJornada {
  readonly texturas: Readonly<Partial<Record<PapelDeTextura, Texture | null>>>
  readonly cielo: Texture | null
  /** Las texturas que no se pudieron cargar, para liberarlas al cambiar de día. */
  readonly liberar: () => void
}

/** Carga una imagen como textura de color, o `null` si no se pudo. */
async function cargarTextura(url: string): Promise<Texture | null> {
  try {
    const textura = await new TextureLoader().loadAsync(url)
    /**
     * Una foto de pasto o de madera es color, no un dato: va en sRGB para que se
     * vea como en la foto y no como un barro oscuro.
     */
    textura.colorSpace = SRGBColorSpace
    textura.anisotropy = 4
    return textura
  } catch {
    return null
  }
}

/** Carga el HDRI del cielo, o `null` si no se pudo. */
async function cargarCielo(url: string): Promise<Texture | null> {
  try {
    const textura = await new RGBELoader().loadAsync(url)
    /** Un HDRI ya viene en radiancia lineal: no se le declara espacio de color. */
    textura.mapping = EquirectangularReflectionMapping
    return textura
  } catch {
    return null
  }
}

/**
 * Cómo se pide cada archivo a la red. Se puede cambiar en las pruebas para
 * contar los pedidos de verdad, sin navegador ni GPU.
 */
export interface TransporteDeRecursos {
  /** Una imagen difusa de textura. */
  readonly textura: (url: string) => Promise<Texture | null>
  /** El HDRI del cielo. */
  readonly cielo: (url: string) => Promise<Texture | null>
}

/** El transporte de producción: los cargadores de Three.js. */
export const TRANSPORTE_DE_THREE: TransporteDeRecursos = {
  textura: cargarTextura,
  cielo: cargarCielo,
}

/**
 * Carga lo que la escena necesita para el día, según la calidad pedida.
 *
 * Sin recursos devuelve todo en `null` enseguida, sin pedir nada a la red.
 */
export async function cargarTexturasDeLaJornada(
  recursos: readonly RecursoVista[],
  calidad: CalidadJornada,
  transporte: TransporteDeRecursos = TRANSPORTE_DE_THREE,
): Promise<TexturasDeLaJornada> {
  const elegidos = elegirRecursosDeJornada(recursos, calidad)
  const cargadas: Partial<Record<PapelDeTextura, Texture | null>> = {}

  const pedidos: Promise<void>[] = []
  for (const papel of ['pasto', 'tierra', 'madera', 'metal'] as const) {
    const url = elegidos.texturas[papel]
    if (url === null) {
      cargadas[papel] = null
      continue
    }
    pedidos.push(
      transporte.textura(url).then((textura) => {
        cargadas[papel] = textura
      }),
    )
  }

  let cielo: Texture | null = null
  if (elegidos.cielo !== null) {
    pedidos.push(
      transporte.cielo(elegidos.cielo).then((textura) => {
        cielo = textura
      }),
    )
  }

  await Promise.all(pedidos)

  const propias = Object.values(cargadas).filter((textura): textura is Texture => textura instanceof Texture)
  const delCielo = cielo === null ? [] : [cielo]

  return {
    texturas: cargadas,
    cielo,
    liberar() {
      for (const textura of [...propias, ...delCielo]) {
        textura.dispose()
      }
    },
  }
}

/**
 * Qué se pide a la red para armar el día (R-73).
 *
 * La lista sale de los ajustes de la calidad, no de lo que haya descargado: así
 * se puede probar sin red que «baja» no pide el HDRI del cielo ni el modelo
 * animado, y que «media» sí. El HDRI pesa 1.37 MB y el `Cow.fbx` de la vaca poco
 * más de 1 MB: bajarlos para tirarlos es exactamente lo que no puede hacer la
 * laptop vieja.
 */
export interface PedidoDeRecursos {
  /** Si se baja el HDRI del cielo. */
  readonly cielo: boolean
  /** Si se baja el modelo animado de la vaca, con su esqueleto. */
  readonly vacaAnimada: boolean
  /** Las texturas que sí se piden: las que resuelve `elegirRecursosDeJornada`. */
  readonly texturas: readonly PapelDeTextura[]
}

/** Lo que la escena del día necesita descargar. */
export function pedidoDeLaJornada(
  recursos: readonly RecursoVista[],
  calidad: CalidadJornada,
): PedidoDeRecursos {
  const elegidos = elegirRecursosDeJornada(recursos, calidad)
  const texturas = (['pasto', 'tierra', 'madera', 'metal'] as const).filter(
    (papel) => elegidos.texturas[papel] !== null,
  )
  return {
    cielo: elegidos.cielo !== null,
    vacaAnimada: usaVacaAnimada(calidad) && elegidos.archivoDeVaca !== null,
    texturas,
  }
}

/** Todo lo que la escena del día necesita de la red, ya cargado. */
export interface RecursosDeLaEscena {
  readonly texturas: TexturasDeLaJornada
  readonly modelo: ModeloAnimadoCargado | null
}

/**
 * Carga en paralelo las texturas del día y el modelo animado, si la calidad lo
 * pide.
 *
 * Las dos cosas se piden a la vez porque cada una tarda lo suyo y la escena
 * espera a las dos. Lo que falle se queda en `null` y la escena lo dibuja de
 * color plano o con la figura simple: ningún recurso faltante rompe la vista.
 */
export async function cargarRecursosDeLaJornada(
  recursos: readonly RecursoVista[],
  calidad: CalidadJornada,
  transporte: TransporteDeRecursos = TRANSPORTE_DE_THREE,
  cargarModelo: (recursos: readonly RecursoVista[]) => Promise<ModeloAnimadoCargado | null> =
    cargarModeloAnimadoDeVaca,
): Promise<RecursosDeLaEscena> {
  const pedido = pedidoDeLaJornada(recursos, calidad)
  const [texturas, modelo] = await Promise.all([
    cargarTexturasDeLaJornada(recursos, calidad, transporte),
    pedido.vacaAnimada ? cargarModelo(recursos) : Promise.resolve(null),
  ])
  return { texturas, modelo }
}
