import { pathToFileURL } from 'node:url'

import { prepararCorrida } from './corrida.ts'
import { cargarEscenario } from './escenario/cargador.ts'
import { EscenarioInvalidoError, EscenarioNoEncontradoError } from './escenario/errores.ts'
import { ParametrosDelEscenarioInvalidosError } from './motor/parametros.ts'
import { DIRECTORIO_ESCENARIOS, RAIZ_SALIDA } from './rutas.ts'

export const AYUDA = `Simulador del laboratorio de captura de RANCHO.

Uso:
  npm run sim -- --escenario <id> [--dias <n>] [--semilla <n>]

Opciones:
  --escenario <id>   Id del escenario en apps/simulador/escenarios (obligatorio).
  --dias <n>         Días a simular; reemplaza los del archivo.
  --semilla <n>      Semilla de 0 a 4294967295; reemplaza la del archivo.
  --ayuda, -h        Muestra esta ayuda.

El escenario resuelto y la verdad se escriben en
.datos/simulador/<escenario>-<semilla>/.`

export class ArgumentosInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ArgumentosInvalidosError'
  }
}

export type Argumentos = {
  readonly escenario: string
  readonly dias: number | undefined
  readonly semilla: number | undefined
}

export type OpcionesCli = {
  /** La usan las pruebas para leer de una carpeta temporal. */
  readonly directorioEscenarios?: string | undefined
  /** La usan las pruebas para escribir en una carpeta temporal. */
  readonly raizSalida?: string | undefined
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
}

/** Lee `--escenario`, `--dias` y `--semilla`; rechaza lo demás con un mensaje claro. */
export function leerArgumentos(args: readonly string[]): Argumentos {
  let escenario: string | undefined
  let dias: number | undefined
  let semilla: number | undefined

  for (let i = 0; i < args.length; i += 1) {
    const bandera = args[i]
    switch (bandera) {
      case '--escenario':
        escenario = valorDe(args, i, bandera)
        i += 1
        break
      case '--dias':
        dias = enteroDe(args, i, bandera)
        i += 1
        break
      case '--semilla':
        semilla = enteroDe(args, i, bandera)
        i += 1
        break
      default:
        throw new ArgumentosInvalidosError(
          `Argumento desconocido: «${String(bandera)}». Usa --ayuda para ver la forma correcta.`,
        )
    }
  }

  if (escenario === undefined) {
    throw new ArgumentosInvalidosError(
      'Falta --escenario <id>. Usa --ayuda para ver la forma correcta.',
    )
  }
  return { escenario, dias, semilla }
}

/**
 * Corre el CLI y devuelve el código de salida: 0 si la corrida quedó escrita,
 * 1 si el escenario no existe, es inválido o los argumentos no se entienden.
 */
export function ejecutarCli(args: readonly string[], opciones: OpcionesCli = {}): number {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))

  if (args.includes('--ayuda') || args.includes('-h') || args.includes('--help')) {
    anunciar(AYUDA)
    return 0
  }

  try {
    const { escenario: id, dias, semilla } = leerArgumentos(args)
    const escenario = cargarEscenario(id, {
      directorioEscenarios: opciones.directorioEscenarios ?? DIRECTORIO_ESCENARIOS,
      dias,
      semilla,
    })
    const corrida = prepararCorrida(escenario, {
      raizSalida: opciones.raizSalida ?? RAIZ_SALIDA,
    })

    anunciar(
      `Escenario «${escenario.id}» listo: ${escenario.cabezas} cabezas, ` +
        `${escenario.hectareas} ha, ${escenario.dias} días, semilla ${escenario.semilla}.`,
    )
    anunciar(
      `Región: ${escenario.region}. Razas: ${escenario.razas
        .map((entrada) => `${entrada.raza} ${Math.round(entrada.proporcion * 100)} %`)
        .join(', ')}.`,
    )
    anunciar(`Corrida en ${corrida.directorio}`)
    anunciar(`Escenario resuelto en ${corrida.archivoEscenario}`)
    anunciar(
      `Verdad en ${corrida.archivoVerdad} ` +
        `(${corrida.eventos.length} eventos, ${corrida.animales.length} animales).`,
    )
    return 0
  } catch (error) {
    if (
      error instanceof EscenarioNoEncontradoError ||
      error instanceof EscenarioInvalidoError ||
      error instanceof ArgumentosInvalidosError ||
      error instanceof ParametrosDelEscenarioInvalidosError
    ) {
      avisar(`Error: ${error.message}`)
      return 1
    }
    avisar(`Error inesperado: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

function valorDe(args: readonly string[], indice: number, bandera: string): string {
  const valor = args[indice + 1]
  if (valor === undefined || valor.startsWith('--')) {
    throw new ArgumentosInvalidosError(
      `Falta el valor de ${bandera}. Usa --ayuda para ver la forma correcta.`,
    )
  }
  return valor
}

function enteroDe(args: readonly string[], indice: number, bandera: string): number {
  const valor = valorDe(args, indice, bandera)
  if (!/^\d+$/.test(valor)) {
    throw new ArgumentosInvalidosError(
      `El valor de ${bandera} debe ser un número entero de 0 en adelante; recibí «${valor}».`,
    )
  }
  const numero = Number(valor)
  if (!Number.isSafeInteger(numero)) {
    throw new ArgumentosInvalidosError(
      `El valor de ${bandera} es demasiado grande; recibí «${valor}».`,
    )
  }
  return numero
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  process.exitCode = ejecutarCli(process.argv.slice(2))
}
