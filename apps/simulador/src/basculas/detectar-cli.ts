import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

import { CapturaInvalidaError, leerCapturaDeArchivo, resumirBytes } from '@rancho/captura'

import { RAIZ_REPO } from '../rutas.ts'
import { detectarEnCaptura, formatearDeteccion } from './deteccion.ts'

/**
 * `npm run captura:detectar -- --archivo <captura> [--peso 352.4]`
 *
 * Lee una captura de bytes de una báscula desconocida y propone el perfil que
 * mejor la explica. Si ninguno lo logra, lo dice y apunta a la lectura por
 * cámara en vez de inventar un formato. Ver R-55 e INC-012.
 *
 * El archivo de captura se documenta en
 * `packages/captura/src/captura-archivo.ts` y en el README de ese paquete.
 */

export const AYUDA = `Detector de perfil para una báscula desconocida.

Uso:
  npm run captura:detectar -- --archivo <captura> [--peso <kilos>]

Opciones:
  --archivo <ruta>  Archivo de captura con los bytes que mandó la báscula (obligatorio).
  --peso <kilos>    Peso que se puso en la plataforma, en kilos (por ejemplo 352.4).
                    También se puede anotar en el archivo como «peso_conocido:».
  --ayuda, -h       Muestra esta ayuda.

El archivo de captura:
  # comentario libre
  peso_conocido: 352.4
  velocidad: 9600
  ---
  Q,352.500,kg\\r\\n

  Antes de «---» va el encabezado (clave: valor). Después van los bytes con
  escapes: \\r, \\n, \\t, \\\\ y \\xHH. Apretar Enter NO mete un byte en la
  captura; para eso se escribe \\r\\n.`

export class ArgumentosDelDetectorInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ArgumentosDelDetectorInvalidosError'
  }
}

type Argumentos = {
  readonly archivo: string
  readonly peso: string | null
}

export function leerArgumentos(args: readonly string[]): Argumentos {
  let archivo: string | undefined
  let peso: string | null = null

  for (let indice = 0; indice < args.length; indice += 1) {
    const bandera = args[indice]
    switch (bandera) {
      case '--archivo': {
        const valor = args[indice + 1]
        if (valor === undefined || valor.startsWith('--')) {
          throw new ArgumentosDelDetectorInvalidosError(
            'Falta el valor de --archivo. Usa --ayuda para ver la forma correcta.',
          )
        }
        archivo = valor
        indice += 1
        break
      }
      case '--peso': {
        const valor = args[indice + 1]
        if (valor === undefined || valor.startsWith('--')) {
          throw new ArgumentosDelDetectorInvalidosError(
            'Falta el valor de --peso. Usa --ayuda para ver la forma correcta.',
          )
        }
        peso = valor
        indice += 1
        break
      }
      default:
        throw new ArgumentosDelDetectorInvalidosError(
          `Argumento desconocido: «${String(bandera)}». Usa --ayuda para ver la forma correcta.`,
        )
    }
  }

  if (archivo === undefined) {
    throw new ArgumentosDelDetectorInvalidosError(
      'Falta --archivo <captura>. Usa --ayuda para ver la forma correcta.',
    )
  }

  return { archivo, peso }
}

export type OpcionesDetectorCli = {
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
  /** La usan las pruebas para no depender de la carpeta de trabajo. */
  readonly raiz?: string | undefined
}

/**
 * Corre el comando y devuelve el código de salida: 0 cuando hay propuesta y
 * cuando no la hay pero la captura se leyó (la ausencia de perfil es una
 * respuesta, no una falla); 1 cuando los argumentos o el archivo están mal.
 */
export function ejecutarDetectorCli(
  args: readonly string[],
  opciones: OpcionesDetectorCli = {},
): number {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))
  const raiz = opciones.raiz ?? process.cwd()

  if (args.includes('--ayuda') || args.includes('-h') || args.includes('--help')) {
    anunciar(AYUDA)
    return 0
  }

  try {
    const { archivo, peso } = leerArgumentos(args)

    /**
     * `npm run` corre el comando dentro de `apps/simulador`, pero quien lo usa
     * está en la raíz del repo. Se prueba el directorio actual y, si ahí no
     * está, la raíz; así «.datos/capturas/x.txt» y una ruta absoluta funcionan
     * sin que nadie tenga que saber dónde corre el script.
     */
    const candidatos = [resolve(raiz, archivo), resolve(RAIZ_REPO, archivo)]
    let texto: string | null = null
    let ruta = candidatos[0] ?? archivo

    for (const candidato of candidatos) {
      try {
        texto = readFileSync(candidato, 'utf8')
        ruta = candidato
        break
      } catch {
        /** Se prueba el siguiente. */
      }
    }

    if (texto === null) {
      avisar(`Error: no pude leer «${archivo}». Revisa la ruta.`)
      return 1
    }

    const captura = leerCapturaDeArchivo(texto)
    if (captura.bytes.length === 0) {
      avisar(
        'Error: la captura no tiene bytes. Escribe lo que mandó la báscula con escapes después de «---».',
      )
      return 1
    }

    const pesoConocido = peso ?? captura.pesoConocidoKilos
    const resultado = detectarEnCaptura(captura.bytes, pesoConocido, captura.velocidad)

    anunciar(
      formatearDeteccion(resultado, {
        archivo: ruta,
        bytes: captura.bytes.length,
        resumen: resumirBytes(captura.bytes),
        velocidad: captura.velocidad,
      }),
    )

    return 0
  } catch (error) {
    if (
      error instanceof ArgumentosDelDetectorInvalidosError ||
      error instanceof CapturaInvalidaError ||
      error instanceof RangeError
    ) {
      avisar(`Error: ${error.message}`)
      return 1
    }
    avisar(`Error inesperado: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  process.exitCode = ejecutarDetectorCli(process.argv.slice(2))
}
