import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { arbitrar } from './arbitro.ts'
import { leerRegistrosDeRancho } from './leer.ts'
import { reporteEnJson, reporteEnMarkdown } from './reporte.ts'
import type { Reporte } from './tipos.ts'
import { ClienteRancho, UrlNoLocalError } from '../captura/cliente.ts'
import { ejecutarPlanContraRancho } from '../captura/ejecutar.ts'
import { planearCapturaManual } from '../captura/manual.ts'
import { cargarEscenario } from '../escenario/cargador.ts'
import { EscenarioInvalidoError, EscenarioNoEncontradoError } from '../escenario/errores.ts'
import { simular } from '../motor/motor.ts'
import { ParametrosDelEscenarioInvalidosError } from '../motor/parametros.ts'
import { NOMBRE_ESCENARIO_RESUELTO } from '../corrida.ts'
import { RAIZ_SALIDA } from '../rutas.ts'
import {
  DIAS_DE_SESION_POR_OMISION,
  NIVELES_DE_CORRIDA,
  corridaDeSesion,
  seccionDeSesionDeLasCorridas,
} from '../sesion/corrida/index.ts'

/**
 * Corrida de línea base (R-50, INC-011).
 *
 *   npm run sim:linea-base -- --escenario balancan-hoy --dias 60
 *
 * Captura la verdad con el emulador manual (R-49), la compara contra lo que
 * quedó en RANCHO y escribe `reporte.md` y `reporte.json` en la carpeta de la
 * corrida. Es la misma carpeta de `npm run sim` para que la verdad y el reporte
 * vivan juntos.
 *
 * Necesita `RANCHO_URL`, `RANCHO_USUARIO` y `RANCHO_CONTRASENA`. La URL tiene
 * que ser local: el script se niega a tocar Neon o cualquier servidor remoto.
 */

export const AYUDA = `Línea base de captura del laboratorio de RANCHO.

Uso:
  npm run sim:linea-base -- --escenario <id> [--dias <n>] [--semilla <n>]
                              [--sin-sesion] [--dias-sesion <n>]

Captura la verdad con el emulador manual, la compara contra RANCHO y escribe
reporte.md y reporte.json en .datos/simulador/<escenario>-<semilla>/.

También mide la sesión de pesaje por video con voz (R-64) y añade su sección al
reporte: tres niveles de falla, por voz y por bastón. Esa parte es lenta porque
lee cada cuadro; --dias-sesion la recorta y --sin-sesion la apaga.

Variables de entorno:
  RANCHO_URL        http://127.0.0.1:<puerto> o http://localhost:<puerto>.
  RANCHO_USUARIO    Cuenta del propietario.
  RANCHO_CONTRASENA Su contraseña.

Opciones:
  --escenario <id>       Id del escenario en apps/simulador/escenarios (obligatorio).
  --dias <n>             Días a simular; reemplaza los del archivo.
  --semilla <n>          Semilla de 0 a 4294967295; reemplaza la del archivo.
  --sin-sesion           No mide la sesión por video con voz.
  --dias-sesion <n>      Cuántos días de pesaje entran a la sección de sesión.
                         Por omisión 3: la sesión completa es lenta.
  --nivel-sesion <n>     bueno, normal o dificil; cuál se destaca. Por omisión normal.
  --ayuda, -h            Muestra esta ayuda.`

export const NOMBRE_REPORTE_MD = 'reporte.md'
export const NOMBRE_REPORTE_JSON = 'reporte.json'

export class ArgumentosDeLineaBaseInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ArgumentosDeLineaBaseInvalidosError'
  }
}

type Argumentos = {
  readonly escenario: string
  readonly dias: number | undefined
  readonly semilla: number | undefined
  /**
   * Si la corrida mide también la sesión por video con voz (R-64). Viene
   * prendida: es la cadena que el reporte tiene que mostrar hoy. Se apaga con
   * `--sin-sesion` para una corrida de captura manual pura.
   */
  readonly sesion: boolean
  /** Los días de sesión que se miden; por omisión, los mismos de la corrida. */
  readonly diasDeSesion: number | undefined
}

type Entorno = {
  readonly RANCHO_URL?: string | undefined
  readonly RANCHO_USUARIO?: string | undefined
  readonly RANCHO_CONTRASENA?: string | undefined
}

export type OpcionesLineaBaseCli = {
  readonly entorno?: Entorno | undefined
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
  readonly directorioEscenarios?: string | undefined
  readonly raizSalida?: string | undefined
  /** El tamaño de la foto de la sesión; las pruebas lo bajan para leer menos. */
  readonly anchoDeSesion?: number | undefined
  readonly altoDeSesion?: number | undefined
}

export function leerArgumentos(args: readonly string[]): Argumentos {
  let escenario: string | undefined
  let dias: number | undefined
  let semilla: number | undefined
  let sesion = true
  let diasDeSesion: number | undefined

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
      case '--sin-sesion':
        sesion = false
        break
      case '--dias-sesion':
        diasDeSesion = enteroDe(args, i, bandera)
        i += 1
        break
      default:
        throw new ArgumentosDeLineaBaseInvalidosError(
          `Argumento desconocido: «${String(bandera)}». Usa --ayuda para ver la forma correcta.`,
        )
    }
  }

  if (escenario === undefined) {
    throw new ArgumentosDeLineaBaseInvalidosError(
      'Falta --escenario <id>. Usa --ayuda para ver la forma correcta.',
    )
  }
  return { escenario, dias, semilla, sesion, diasDeSesion }
}

export async function ejecutarLineaBaseCli(
  args: readonly string[],
  opciones: OpcionesLineaBaseCli = {},
): Promise<number> {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))
  const entorno = opciones.entorno ?? process.env

  if (args.includes('--ayuda') || args.includes('-h') || args.includes('--help')) {
    anunciar(AYUDA)
    return 0
  }

  try {
    const { escenario: id, dias, semilla, sesion, diasDeSesion } = leerArgumentos(args)
    const escenario = cargarEscenario(id, {
      ...(opciones.directorioEscenarios !== undefined
        ? { directorioEscenarios: opciones.directorioEscenarios }
        : {}),
      dias,
      semilla,
    })

    const baseUrl = exigir(entorno.RANCHO_URL, 'RANCHO_URL')
    const usuario = exigir(entorno.RANCHO_USUARIO, 'RANCHO_USUARIO')
    const contrasena = exigir(entorno.RANCHO_CONTRASENA, 'RANCHO_CONTRASENA')
    const credenciales = { usuario, contrasena }

    const verdad = simular(escenario)
    const plan = planearCapturaManual(escenario, verdad.eventos)

    anunciar(
      `Plan «${escenario.id}»: ${plan.comandos.length} comandos, ` +
        `${plan.resumen.sesiones} sesiones, ${plan.resumen.filasPesadas} pesados y ` +
        `${plan.resumen.huecos} huecos.`,
    )
    for (const supuesto of plan.supuestos) {
      anunciar(`Supuesto: ${supuesto}`)
    }

    // Se revisa la URL antes de mandar un solo comando: si apunta a Neon o a
    // otro host, el cliente truena y no se ensucia la base.
    new ClienteRancho({ baseUrl, credenciales })

    const resultado = await ejecutarPlanContraRancho(plan, { baseUrl, credenciales })
    if (resultado.errores.length > 0) {
      avisar(`Fallaron ${resultado.errores.length} comandos; el reporte los cuenta como faltantes.`)
      for (const falla of resultado.errores.slice(0, 20)) {
        avisar(`  ${falla.tipo} del ${falla.origenDia}: ${falla.mensaje}`)
      }
      if (resultado.errores.length > 20) {
        avisar(`  … y ${resultado.errores.length - 20} más.`)
      }
    }

    const registros = await leerRegistrosDeRancho({ baseUrl, credenciales })
    const reporte = conSeccionDeSesion(
      arbitrar(escenario, {
        eventos: verdad.eventos,
        registros,
        identidad: plan.traza.identidad,
        traza: plan.traza,
      }),
      escenario,
      verdad,
      sesion,
      diasDeSesion,
      opciones,
      anunciar,
    )

    const raizSalida = opciones.raizSalida ?? RAIZ_SALIDA
    const directorio = join(raizSalida, `${escenario.id}-${escenario.semilla}`)
    mkdirSync(directorio, { recursive: true })
    writeFileSync(join(directorio, NOMBRE_ESCENARIO_RESUELTO), `${JSON.stringify(escenario, null, 2)}\n`, 'utf8')
    writeFileSync(join(directorio, 'verdad.jsonl'), verdad.verdad, 'utf8')
    writeFileSync(join(directorio, NOMBRE_REPORTE_JSON), reporteEnJson(reporte), 'utf8')
    writeFileSync(join(directorio, NOMBRE_REPORTE_MD), reporteEnMarkdown(reporte), 'utf8')

    const { metricas } = reporte
    anunciar(
      `Cobertura ${String(metricas.cobertura.cubiertos)} de ${String(metricas.cobertura.eventos)} ` +
        `(${String(metricas.cobertura.faltantes)} faltantes, ${String(metricas.cobertura.noEnviados)} no enviados, ` +
        `${String(metricas.cobertura.sinDestino)} sin destino).`,
    )
    anunciar(
      `Exactitud ${metricas.exactitud === null ? 'no aplica' : String(metricas.exactitud)}, ` +
        `${String(metricas.duplicados)} duplicados, ` +
        `${metricas.toquesHumanosPorCien === null ? 'no aplica' : String(metricas.toquesHumanosPorCien)} toques por 100 eventos.`,
    )
    anunciar(`Reporte en ${directorio}`)

    return resultado.errores.length > 0 ? 1 : 0
  } catch (error) {
    if (
      error instanceof EscenarioNoEncontradoError ||
      error instanceof EscenarioInvalidoError ||
      error instanceof ArgumentosDeLineaBaseInvalidosError ||
      error instanceof ParametrosDelEscenarioInvalidosError ||
      error instanceof UrlNoLocalError
    ) {
      avisar(`Error: ${error.message}`)
      return 1
    }
    avisar(`Error inesperado: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

/**
 * Añade al reporte la sección de la sesión por video con voz (R-64).
 *
 * Mide los tres niveles en voz y en RFID sobre los días de la corrida, y deja
 * en el reporte la tabla completa. Se apaga con `--sin-sesion`. Es lenta: cada
 * cuadro de la sesión se lee de verdad, así que `--dias-sesion` recorta lo que
 * se mide sin tocar el resto del reporte.
 */
function conSeccionDeSesion(
  reporte: Reporte,
  escenario: Parameters<typeof simular>[0],
  verdad: ReturnType<typeof simular>,
  sesion: boolean,
  diasDeSesion: number | undefined,
  opciones: OpcionesLineaBaseCli,
  anunciar: (linea: string) => void,
): Reporte {
  if (!sesion) {
    return reporte
  }

  const corridas = corridaDeSesion(escenario, verdad.eventos, verdad.animales, {
    maximoDeDias: diasDeSesion ?? DIAS_DE_SESION_POR_OMISION,
    niveles: NIVELES_DE_CORRIDA,
    fuentes: ['voz', 'rfid'],
    ...(opciones.anchoDeSesion === undefined ? {} : { ancho: opciones.anchoDeSesion }),
    ...(opciones.altoDeSesion === undefined ? {} : { alto: opciones.altoDeSesion }),
  })

  for (const corrida of corridas) {
    anunciar(
      `Sesión ${corrida.nivel}·${corrida.fuente}: ${String(corrida.pesosPerdidos)} perdidos, ` +
        `${String(corrida.duplicados)} duplicados, ${String(corrida.conAnimalEquivocado.length)} con animal equivocado.`,
    )
  }

  return { ...reporte, sesion: seccionDeSesionDeLasCorridas(corridas) }
}

function exigir(valor: string | undefined, nombre: string): string {
  if (valor === undefined || valor.trim() === '') {
    throw new ArgumentosDeLineaBaseInvalidosError(
      `Falta la variable ${nombre}. Usa --ayuda para ver la forma correcta.`,
    )
  }
  return valor
}

function valorDe(args: readonly string[], indice: number, bandera: string): string {
  const valor = args[indice + 1]
  if (valor === undefined || valor.startsWith('--')) {
    throw new ArgumentosDeLineaBaseInvalidosError(
      `Falta el valor de ${bandera}. Usa --ayuda para ver la forma correcta.`,
    )
  }
  return valor
}

function enteroDe(args: readonly string[], indice: number, bandera: string): number {
  const valor = valorDe(args, indice, bandera)
  if (!/^\d+$/.test(valor)) {
    throw new ArgumentosDeLineaBaseInvalidosError(
      `El valor de ${bandera} debe ser un número entero de 0 en adelante; recibí «${valor}».`,
    )
  }
  const numero = Number(valor)
  if (!Number.isSafeInteger(numero)) {
    throw new ArgumentosDeLineaBaseInvalidosError(
      `El valor de ${bandera} es demasiado grande; recibí «${valor}».`,
    )
  }
  return numero
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  process.exitCode = await ejecutarLineaBaseCli(process.argv.slice(2))
}
