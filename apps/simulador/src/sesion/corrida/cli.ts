import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { arbitrar } from '../../arbitro/arbitro.ts'
import { reporteEnJson, reporteEnMarkdown } from '../../arbitro/reporte.ts'
import type { Reporte } from '../../arbitro/tipos.ts'
import { cargarEscenario } from '../../escenario/cargador.ts'
import { EscenarioInvalidoError, EscenarioNoEncontradoError } from '../../escenario/errores.ts'
import { simular } from '../../motor/motor.ts'
import { ParametrosDelEscenarioInvalidosError } from '../../motor/parametros.ts'
import { NOMBRE_ESCENARIO_RESUELTO } from '../../corrida.ts'
import { RAIZ_SALIDA } from '../../rutas.ts'
import {
  FUENTES_DE_CORRIDA,
  NIVELES_DE_CORRIDA,
  corridaDeSesion,
  seccionDeSesionDeLasCorridas,
  type FuenteDeCorrida,
  type NivelDeCorrida,
} from './index.ts'

/**
 * La corrida de sesión por video con voz (R-64, INC-013).
 *
 *   npm run sim:sesion -- --escenario balancan-hoy
 *
 * Toma la verdad del escenario, la pasa por la cadena completa de captura por
 * pantalla y voz (o por el bastón) con tres niveles de falla, y escribe
 * `reporte.md` y `reporte.json` en la carpeta de la corrida con la sección de
 * sesión. No habla con RANCHO: la sesión todavía no se guarda (la bandeja de
 * capturas llega con su incremento).
 *
 * Es más lento que las demás corridas porque cada cuadro de la sesión se lee
 * de verdad. `--dias` recorta la corrida para una revisión rápida.
 */

export const AYUDA = `Corrida de una sesión de pesaje por video con voz.

Uso:
  npm run sim:sesion -- --escenario <id> [--dias <n>] [--semilla <n>] [--fuente voz|rfid]

Pasa la verdad del escenario por pantalla, lector, detector, voz o bastón, y
emparejador; mide pesos perdidos, duplicados, error en kilos y pesos con el
animal equivocado; y escribe reporte.md y reporte.json con la sección de sesión
en .datos/simulador/<escenario>-<semilla>-sesion/.

Opciones:
  --escenario <id>  Id del escenario en apps/simulador/escenarios (obligatorio).
  --dias <n>        Cuántos días de pesaje entran; por omisión 3. La sesión
                    completa es lenta porque lee cada cuadro de la pantalla.
  --semilla <n>     Semilla de 0 a 4294967295; reemplaza la del archivo.
  --fuente <f>      voz, rfid, o las dos separadas por coma. Por omisión, las dos.
  --nivel <n>       bueno, normal o dificil, o varios separados por coma. Por
                    omisión, los tres.
  --ayuda, -h       Muestra esta ayuda.

Todas las tasas de falla son supuestos del laboratorio: no son medidas del
rancho.`

/**
 * Días de sesión que la CLI mide por omisión.
 *
 * Cada día se lee cuadro por cuadro y la sesión completa de un escenario de un
 * año tarda decenas de minutos. Tres días dan una sesión de sesenta y pico
 * animales, suficiente para comparar los tres niveles y las dos fuentes, y
 * caben en una revisión. `--dias` sube el número y la ayuda lo dice.
 */
export const DIAS_DE_SESION_POR_OMISION = 3

export const PREFIJO_DE_CARPETA = '-sesion'

export class ArgumentosDeSesionInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ArgumentosDeSesionInvalidosError'
  }
}

type Argumentos = {
  readonly escenario: string
  readonly dias: number | undefined
  readonly semilla: number | undefined
  readonly fuentes: readonly FuenteDeCorrida[]
  readonly niveles: readonly NivelDeCorrida[]
}

export function leerArgumentos(args: readonly string[]): Argumentos {
  let escenario: string | undefined
  let dias: number | undefined
  let semilla: number | undefined
  let fuentes: readonly FuenteDeCorrida[] = FUENTES_DE_CORRIDA
  let niveles: readonly NivelDeCorrida[] = NIVELES_DE_CORRIDA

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
      case '--fuente':
        fuentes = listaDe(args, i, bandera, FUENTES_DE_CORRIDA)
        i += 1
        break
      case '--nivel':
        niveles = listaDe(args, i, bandera, NIVELES_DE_CORRIDA)
        i += 1
        break
      default:
        throw new ArgumentosDeSesionInvalidosError(
          `Argumento desconocido: «${String(bandera)}». Usa --ayuda para ver la forma correcta.`,
        )
    }
  }

  if (escenario === undefined) {
    throw new ArgumentosDeSesionInvalidosError(
      'Falta --escenario <id>. Usa --ayuda para ver la forma correcta.',
    )
  }
  return { escenario, dias, semilla, fuentes, niveles }
}

export type OpcionesDeLaCli = {
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
  readonly directorioEscenarios?: string | undefined
  readonly raizSalida?: string | undefined
  /** El tamaño de la foto; las pruebas lo bajan para leer menos píxeles. */
  readonly ancho?: number | undefined
  readonly alto?: number | undefined
}

export function ejecutarCliSesion(
  args: readonly string[],
  opciones: OpcionesDeLaCli = {},
): number {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))

  if (args.includes('--ayuda') || args.includes('-h') || args.includes('--help')) {
    anunciar(AYUDA)
    return 0
  }

  try {
    const { escenario: id, dias, semilla, fuentes, niveles } = leerArgumentos(args)
    const escenario = cargarEscenario(id, {
      ...(opciones.directorioEscenarios !== undefined
        ? { directorioEscenarios: opciones.directorioEscenarios }
        : {}),
      semilla,
    })

    const verdad = simular(escenario)
    const corridas = corridaDeSesion(escenario, verdad.eventos, verdad.animales, {
      ...(semilla === undefined ? {} : { semilla }),
      maximoDeDias: dias ?? DIAS_DE_SESION_POR_OMISION,
      fuentes,
      niveles,
      ...(opciones.ancho === undefined ? {} : { ancho: opciones.ancho }),
      ...(opciones.alto === undefined ? {} : { alto: opciones.alto }),
    })

    /**
     * El reporte es el de captura manual con la sección de sesión añadida. La
     * captura manual no se corrió —no hay RANCHO al que mandar la sesión—, así
     * que el reporte se arma sobre la verdad sin registros: lo que se mide aquí
     * es la sección de sesión, y las métricas de captura quedan en cero en vez
     * de inventarse.
     */
    const reporte: Reporte = {
      ...arbitrar(
        escenario,
        { eventos: verdad.eventos, registros: { animales: [], pesos: [], nacimientos: [] }, identidad: {} },
        {},
      ),
      /** Sin RANCHO al que preguntar, el reporte no finge métricas de captura. */
      capturaEvaluada: false,
      sesion: seccionDeSesionDeLasCorridas(corridas),
    }

    const raizSalida = opciones.raizSalida ?? RAIZ_SALIDA
    const directorio = join(
      raizSalida,
      `${escenario.id}-${escenario.semilla}${PREFIJO_DE_CARPETA}`,
    )
    mkdirSync(directorio, { recursive: true })
    writeFileSync(
      join(directorio, NOMBRE_ESCENARIO_RESUELTO),
      `${JSON.stringify(escenario, null, 2)}\n`,
      'utf8',
    )
    writeFileSync(join(directorio, 'verdad.jsonl'), verdad.verdad, 'utf8')
    writeFileSync(join(directorio, 'reporte.json'), reporteEnJson(reporte), 'utf8')
    writeFileSync(join(directorio, 'reporte.md'), reporteEnMarkdown(reporte), 'utf8')

    for (const corrida of corridas) {
      anunciar(
        `${corrida.nivel}·${corrida.fuente}: ${String(corrida.animalesDeLaVerdad)} animales, ` +
          `${String(corrida.pesosPerdidos)} perdidos, ${String(corrida.duplicados)} duplicados, ` +
          `${String(corrida.errorEnKilos)} con error de kilos, ` +
          `${String(corrida.conAnimalEquivocado.length)} con animal equivocado ` +
          `(${String(corrida.conAnimalEquivocado.filter((uno) => uno.dudas.length === 0).length)} sin duda), ` +
          `${String(corrida.toquesHumanos)} toques humanos.`,
      )
    }
    anunciar(`Reporte en ${directorio}`)
    return 0
  } catch (error) {
    if (
      error instanceof EscenarioNoEncontradoError ||
      error instanceof EscenarioInvalidoError ||
      error instanceof ArgumentosDeSesionInvalidosError ||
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
    throw new ArgumentosDeSesionInvalidosError(
      `Falta el valor de ${bandera}. Usa --ayuda para ver la forma correcta.`,
    )
  }
  return valor
}

function enteroDe(args: readonly string[], indice: number, bandera: string): number {
  const valor = valorDe(args, indice, bandera)
  if (!/^\d+$/.test(valor)) {
    throw new ArgumentosDeSesionInvalidosError(
      `El valor de ${bandera} debe ser un número entero de 0 en adelante; recibí «${valor}».`,
    )
  }
  const numero = Number(valor)
  if (!Number.isSafeInteger(numero)) {
    throw new ArgumentosDeSesionInvalidosError(
      `El valor de ${bandera} es demasiado grande; recibí «${valor}».`,
    )
  }
  return numero
}

function listaDe<T extends string>(
  args: readonly string[],
  indice: number,
  bandera: string,
  validos: readonly T[],
): readonly T[] {
  const valor = valorDe(args, indice, bandera)
  const pedidos = valor.split(',').map((parte) => parte.trim())
  const elegidos: T[] = []
  for (const pedido of pedidos) {
    const encontrado = validos.find((candidato) => candidato === pedido)
    if (encontrado === undefined) {
      throw new ArgumentosDeSesionInvalidosError(
        `El valor de ${bandera} tiene que ser uno de: ${validos.join(', ')}; recibí «${pedido}».`,
      )
    }
    if (!elegidos.includes(encontrado)) {
      elegidos.push(encontrado)
    }
  }
  return elegidos
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  process.exitCode = ejecutarCliSesion(process.argv.slice(2))
}
