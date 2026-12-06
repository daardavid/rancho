import { EquirectangularReflectionMapping, SRGBColorSpace, Texture, TextureLoader } from 'three'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'

import { elegirRecursosDeJornada, type CalidadJornada, type PapelDeTextura } from './materiales.ts'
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
 * Carga lo que la escena necesita para el día, según la calidad pedida.
 *
 * Sin recursos devuelve todo en `null` enseguida, sin pedir nada a la red.
 */
export async function cargarTexturasDeLaJornada(
  recursos: readonly RecursoVista[],
  calidad: CalidadJornada,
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
      cargarTextura(url).then((textura) => {
        cargadas[papel] = textura
      }),
    )
  }

  let cielo: Texture | null = null
  if (elegidos.cielo !== null) {
    pedidos.push(
      cargarCielo(elegidos.cielo).then((textura) => {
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
