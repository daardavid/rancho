import { pathToFileURL } from 'node:url'

import { cargarEscenario } from '../escenario/cargador.ts'
import { EscenarioInvalidoError, EscenarioNoEncontradoError } from '../escenario/errores.ts'
import { simular } from '../motor/motor.ts'
import { ParametrosDelEscenarioInvalidosError } from '../motor/parametros.ts'
import { UrlNoLocalError } from './cliente.ts'
import { ejecutarPlanContraRancho } from './ejecutar.ts'
import { planearCapturaManual } from './manual.ts'

/**
 * Corrida real del emulador de captura manual contra RANCHO (R-49).
 *
 *   npm run sim:captura -- --escenario balancan-hoy --dias 60
 *
 * Necesita `RANCHO_URL`, `RANCHO_USUARIO` y `RANCHO_CONTRASENA`. La URL tiene
 * que ser local (`127.0.0.1` o `localhost`); el script se niega a tocar Neon o
 * cualquier servidor remoto.
 */

export const AYUDA = `Captura manual emulada contra RANCHO.

Uso:
  npm run sim:captura -- --escenario <id> [--dias <n>] [--semilla <n>]

Variables de entorno:
  RANCHO_URL        http://127.0.0.1:<puerto> o http://localhost:<puerto>.
  RANCHO_USUARIO    Cuenta del propietario.
  RANCHO_CONTRASENA Su contraseña.

Opciones:
  --escenario <id>  Id del escenario en apps/simulador/escenarios (obligatorio).
  --dias <n>        Días a simular; reemplaza los del archivo.
  --semilla <n>     Semilla de 0 a 4294967295; reemplaza la del archivo.
  --ayuda, -h       Muestra esta ayuda.`

export class ArgumentosDeCapturaInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ArgumentosDeCapturaInvalidosError'
  }
}

type Argumentos = {
  readonly escenario: string
  readonly dias: number | undefined
  readonly semilla: number | undefined
}

type Entorno = {
  readonly RANCHO_URL?: string | undefined
  readonly RANCHO_USUARIO?: string | undefined
  readonly RANCHO_CONTRASENA?: string | undefined
}

export type OpcionesCapturaCli = {
  readonly entorno?: Entorno | undefined
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
  readonly directorioEscenarios?: string | undefined
}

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
        throw new ArgumentosDeCapturaInvalidosError(
          `Argumento desconocido: «${String(bandera)}». Usa --ayuda para ver la forma correcta.`,
        )
    }
  }

  if (escenario === undefined) {
    throw new ArgumentosDeCapturaInvalidosError(
      'Falta --escenario <id>. Usa --ayuda para ver la forma correcta.',
    )
  }
  return { escenario, dias, semilla }
}

export async function ejecutarCapturaCli(
  args: readonly string[],
  opciones: OpcionesCapturaCli = {},
): Promise<number> {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))
  const entorno = opciones.entorno ?? process.env

  if (args.includes('--ayuda') || args.includes('-h') || args.includes('--help')) {
    anunciar(AYUDA)
    return 0
  }

  try {
    const { escenario: id, dias, semilla } = leerArgumentos(args)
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

    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl,
      credenciales: { usuario, contrasena },
    })

    anunciar(
      `Capturados ${resultado.enviados} de ${plan.comandos.length} comandos: ` +
        `${resultado.animales} altas, ${resultado.sesiones} sesiones, ` +
        `${resultado.filasPesadas} pesados y ${resultado.huecos} huecos.`,
    )

    if (resultado.errores.length > 0) {
      avisar(`Fallaron ${resultado.errores.length} comandos:`)
      for (const falla of resultado.errores.slice(0, 20)) {
        avisar(
          `  ${falla.tipo} del ${falla.origenDia}: ${falla.mensaje}`,
        )
      }
      if (resultado.errores.length > 20) {
        avisar(`  … y ${resultado.errores.length - 20} más.`)
      }
      return 1
    }

    return 0
  } catch (error) {
    if (
      error instanceof EscenarioNoEncontradoError ||
      error instanceof EscenarioInvalidoError ||
      error instanceof ArgumentosDeCapturaInvalidosError ||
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

function exigir(valor: string | undefined, nombre: string): string {
  if (valor === undefined || valor.trim() === '') {
    throw new ArgumentosDeCapturaInvalidosError(
      `Falta la variable ${nombre}. Usa --ayuda para ver la forma correcta.`,
    )
  }
  return valor
}

function valorDe(args: readonly string[], indice: number, bandera: string): string {
  const valor = args[indice + 1]
  if (valor === undefined || valor.startsWith('--')) {
    throw new ArgumentosDeCapturaInvalidosError(
      `Falta el valor de ${bandera}. Usa --ayuda para ver la forma correcta.`,
    )
  }
  return valor
}

function enteroDe(args: readonly string[], indice: number, bandera: string): number {
  const valor = valorDe(args, indice, bandera)
  if (!/^\d+$/.test(valor)) {
    throw new ArgumentosDeCapturaInvalidosError(
      `El valor de ${bandera} debe ser un número entero de 0 en adelante; recibí «${valor}».`,
    )
  }
  const numero = Number(valor)
  if (!Number.isSafeInteger(numero)) {
    throw new ArgumentosDeCapturaInvalidosError(
      `El valor de ${bandera} es demasiado grande; recibí «${valor}».`,
    )
  }
  return numero
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  process.exitCode = await ejecutarCapturaCli(process.argv.slice(2))
}
