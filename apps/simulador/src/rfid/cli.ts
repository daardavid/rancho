/**
 * La CLI del bastón RFID emulado (R-62).
 *
 * Arma una sesión sintética de pesaje con R-59, la pasa por el bastón emulado y
 * por el lector de `@rancho/captura`, e imprime qué chip traía cada animal, qué
 * línea escribió el bastón y qué arete entendió el lector. Sirve para ver a ojo
 * las fallas —una lectura perdida, una doble, la del vecino, el bastón sin
 * batería— sin abrir el depurador ni tocar la app.
 *
 * No escribe archivos ni usa la hora del reloj: la misma semilla imprime lo
 * mismo.
 */

import { pathToFileURL } from 'node:url'

import { leerIdentidadDeRfid } from '@rancho/captura'

import { emularSesion, type PesajeDeLaVerdad } from '../sesion/index'
import { emularRfid } from './emulador'
import type { FallasDeRfidParciales } from './tipos'

/** La ayuda que imprime `--ayuda`. */
export const AYUDA = `Bastón RFID emulado.

Uso:
  npm run sim:rfid -- [--animales 6] [--semilla 7] [--fallas normal|dificil|ninguna] [--con-chip 1]

Arma una sesión de pesaje con R-59, la pasa por el bastón emulado y por el
lector de aretes electrónicos, e imprime una línea por animal con su chip de la
verdad, lo que escribió el bastón y lo que el lector entendió.

--fallas elige un nivel de supuestos del laboratorio: «ninguna» (por omisión),
«normal» (pocos errores) o «dificil» (muchos). No hay todavía una tasa medida de
lecturas perdidas en la manga de Balancán.
--con-chip es la fracción de animales que traen chip, de 0 a 1. Por omisión 0.6.`

/** Los niveles de falla de la CLI, todos supuestos del laboratorio. */
export const NIVELES_DE_FALLA_DE_RFID: Record<'ninguna' | 'normal' | 'dificil', FallasDeRfidParciales> =
  {
    ninguna: {},
    normal: {
      lecturaPerdida: 0.1,
      lecturaDoble: 0.05,
      lecturaDelVecino: 0.05,
      bastonSinBateria: 0.01,
    },
    dificil: {
      lecturaPerdida: 0.3,
      lecturaDoble: 0.2,
      lecturaDelVecino: 0.2,
      bastonSinBateria: 0.05,
    },
  }

export type OpcionesCliRfid = {
  readonly animales: number
  readonly semilla: number
  readonly nivel: keyof typeof NIVELES_DE_FALLA_DE_RFID
  readonly conChip: number
}

/**
 * Aretes sintéticos con dígitos limpios; ningún dato del rancho real.
 *
 * `conChip` se reparte de forma determinista con el índice —nada de azar aquí—
 * para que la CLI no dependa de otra semilla que la del bastón: con `1` todos
 * traen chip y con `0` ninguno.
 */
function pesajesDe(cantidad: number, conChip: number): readonly PesajeDeLaVerdad[] {
  return Array.from({ length: cantidad }, (_, indice) => ({
    animalId: `animal-${String(indice + 1).padStart(3, '0')}`,
    arete: `SINIIGA-sintetico-${String(100 + ((indice * 137) % 800)).padStart(3, '0')}`,
    kilos: `${180 + ((indice * 37) % 400)}.${String((indice * 131) % 1000).padStart(3, '0')}`,
    conChip: cantidad > 0 && indice / cantidad < conChip,
  }))
}

function leerOpciones(args: readonly string[]): OpcionesCliRfid | { readonly ayuda: true } {
  let animales = 6
  let semilla = 7
  let nivel: keyof typeof NIVELES_DE_FALLA_DE_RFID = 'ninguna'
  let conChip = 0.6

  for (let indice = 0; indice < args.length; indice += 1) {
    const nombre = args[indice]
    const valor = args[indice + 1]

    switch (nombre) {
      case '--ayuda':
      case '-h':
      case '--help':
        return { ayuda: true }
      case '--animales': {
        const leido = Number(valor)
        if (valor === undefined || !Number.isInteger(leido) || leido < 0 || leido > 200) {
          throw new RangeError('--animales necesita un entero de 0 a 200')
        }
        animales = leido
        indice += 1
        break
      }
      case '--semilla': {
        const leido = Number(valor)
        if (valor === undefined || !Number.isInteger(leido) || leido < 0) {
          throw new RangeError('--semilla necesita un entero de 0 en adelante')
        }
        semilla = leido
        indice += 1
        break
      }
      case '--fallas': {
        if (valor === undefined || !Object.hasOwn(NIVELES_DE_FALLA_DE_RFID, valor)) {
          throw new RangeError(
            `--fallas tiene que ser uno de: ${Object.keys(NIVELES_DE_FALLA_DE_RFID).join(', ')}`,
          )
        }
        nivel = valor as keyof typeof NIVELES_DE_FALLA_DE_RFID
        indice += 1
        break
      }
      case '--con-chip': {
        const leido = Number(valor)
        if (valor === undefined || !Number.isFinite(leido) || leido < 0 || leido > 1) {
          throw new RangeError('--con-chip necesita un número de 0 a 1')
        }
        conChip = leido
        indice += 1
        break
      }
      default:
        throw new RangeError(`No conozco el argumento «${nombre ?? ''}»`)
    }
  }

  return { animales, semilla, nivel, conChip }
}

/** Lo que la CLI acepta para poder probarla sin la consola. */
export type OpcionesDeEjecucion = {
  readonly anunciar?: (linea: string) => void
}

/** Corre la CLI y devuelve el código de salida. */
export function ejecutarCliRfid(
  args: readonly string[],
  opciones: OpcionesDeEjecucion = {},
): number {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const entrada = leerOpciones(args)
  if ('ayuda' in entrada) {
    anunciar(AYUDA)
    return 0
  }

  const pesajes = pesajesDe(entrada.animales, entrada.conChip)
  const sesion = emularSesion(pesajes, {
    semilla: entrada.semilla,
    intervaloDeCuadroMs: 1000,
    ancho: 64,
    alto: 64,
  })
  const rfid = emularRfid(sesion, {
    semilla: entrada.semilla,
    fallas: NIVELES_DE_FALLA_DE_RFID[entrada.nivel],
  })

  anunciar(
    `Sesión de ${pesajes.length} animales, semilla ${entrada.semilla}, fallas «${entrada.nivel}», ` +
      `${rfid.animalesConChip} con chip`,
  )

  for (const linea of rfid.guion) {
    const digitos = (texto: string): string => texto.replace(/\D/g, '')

    /** Las líneas de este animal: las primeras con su chip desde que se leyó. */
    const escritas =
      linea.leidoEn === null || linea.chipLeido === null
        ? []
        : rfid.lecturas
            .filter(
              (lectura) =>
                digitos(lectura.texto) === linea.chipLeido &&
                Date.parse(lectura.ocurridoEn) >= Date.parse(linea.leidoEn ?? ''),
            )
            .slice(0, linea.lecturas)
            .map((lectura) => lectura.texto.trim())

    const leidos = escritas.map((texto) => {
      const leido = leerIdentidadDeRfid(texto, linea.leidoEn ?? '')
      return leido.ok ? leido.lectura.arete : `(${leido.motivo})`
    })

    const chip = linea.chipDeLaVerdad === null ? 'sin chip' : linea.chipDeLaVerdad
    const fallas = linea.fallas.length === 0 ? '' : ` [${linea.fallas.join(', ')}]`
    const texto = escritas.length === 0 ? '— no se leyó nada —' : `«${escritas.join('» / «')}»`
    const entendido = leidos.length === 0 ? '—' : leidos.join(', ')

    anunciar(`${linea.animalId}  ${chip}  ${texto} → ${entendido}${fallas}`)
  }

  anunciar(`${rfid.lecturas.length} líneas del bastón`)
  return 0
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  try {
    process.exitCode = ejecutarCliRfid(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
