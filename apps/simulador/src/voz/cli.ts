/**
 * La CLI de la transcripción emulada (R-60).
 *
 * Arma una sesión sintética de pesaje con R-59, la pasa por el transcriptor
 * emulado y por el lector de `@rancho/captura`, e imprime qué dijo el vaquero,
 * qué escribió el transcriptor y qué arete entendió el lector. Sirve para ver a
 * ojo las fallas —un dígito mal oído, un arete omitido, uno dicho tarde— sin
 * abrir el depurador ni tocar la app.
 *
 * No escribe archivos ni usa la hora del reloj: la misma semilla imprime lo
 * mismo.
 */

import { pathToFileURL } from 'node:url'

import { leerAreteDicho } from '@rancho/captura'

import { emularSesion, type PesajeDeLaVerdad } from '../sesion/index'
import { emularTranscripcion, type FallasDeTranscripcionParciales } from './index'

/** La ayuda que imprime `--ayuda`. */
export const AYUDA = `Transcripción emulada de aretes dichos en voz alta.

Uso:
  npm run sim:voz -- [--animales 6] [--semilla 7] [--fallas normal|dificil|ninguna]

Arma una sesión de pesaje con R-59, la pasa por el transcriptor emulado y por el
lector de aretes, e imprime una línea por animal con lo que se dijo, lo que se
transcribió y lo que el lector entendió.

--fallas elige un nivel de supuestos del laboratorio: «ninguna» (por omisión),
«normal» (pocos errores) o «dificil» (muchos). No hay todavía una tasa medida de
errores de transcripción en la manga de Balancán.`

/** Los niveles de falla de la CLI, todos supuestos del laboratorio. */
export const NIVELES_DE_FALLA: Record<'ninguna' | 'normal' | 'dificil', FallasDeTranscripcionParciales> =
  {
    ninguna: {},
    normal: {
      digitoMalOido: 0.05,
      areteOmitido: 0.1,
      dichoTarde: 0.1,
      ruidoDeFondo: 0.2,
      areteRepetido: 0.05,
    },
    dificil: {
      digitoMalOido: 0.2,
      areteOmitido: 0.3,
      dichoTarde: 0.3,
      ruidoDeFondo: 0.5,
      areteRepetido: 0.2,
    },
  }

export type OpcionesCliVoz = {
  readonly animales: number
  readonly semilla: number
  readonly nivel: keyof typeof NIVELES_DE_FALLA
}

/** Aretes sintéticos con dígitos limpios; ningún dato del rancho real. */
function pesajesDe(cantidad: number): readonly PesajeDeLaVerdad[] {
  return Array.from({ length: cantidad }, (_, indice) => ({
    animalId: `animal-${String(indice + 1).padStart(3, '0')}`,
    /** Un arete corto con dígitos variados: se lee mejor en la consola. */
    arete: `SINIIGA-sintetico-${String(100 + ((indice * 137) % 800)).padStart(3, '0')}`,
    kilos: `${180 + ((indice * 37) % 400)}.${String((indice * 131) % 1000).padStart(3, '0')}`,
  }))
}

function leerOpciones(args: readonly string[]): OpcionesCliVoz | { readonly ayuda: true } {
  let animales = 6
  let semilla = 7
  let nivel: keyof typeof NIVELES_DE_FALLA = 'ninguna'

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
        if (valor === undefined || !Object.hasOwn(NIVELES_DE_FALLA, valor)) {
          throw new RangeError(
            `--fallas tiene que ser uno de: ${Object.keys(NIVELES_DE_FALLA).join(', ')}`,
          )
        }
        nivel = valor as keyof typeof NIVELES_DE_FALLA
        indice += 1
        break
      }
      default:
        throw new RangeError(`No conozco el argumento «${nombre ?? ''}»`)
    }
  }

  return { animales, semilla, nivel }
}

/** Lo que la CLI acepta para poder probarla sin la consola. */
export type OpcionesDeEjecucion = {
  readonly anunciar?: (linea: string) => void
}

/** Corre la CLI y devuelve el código de salida. */
export function ejecutarCliVoz(
  args: readonly string[],
  opciones: OpcionesDeEjecucion = {},
): number {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const entrada = leerOpciones(args)
  if ('ayuda' in entrada) {
    anunciar(AYUDA)
    return 0
  }

  const pesajes = pesajesDe(entrada.animales)
  const sesion = emularSesion(pesajes, {
    semilla: entrada.semilla,
    intervaloDeCuadroMs: 1000,
    ancho: 64,
    alto: 64,
  })
  const transcripcion = emularTranscripcion(sesion, {
    semilla: entrada.semilla,
    fallas: NIVELES_DE_FALLA[entrada.nivel],
  })

  anunciar(
    `Sesión de ${pesajes.length} animales, semilla ${entrada.semilla}, fallas «${entrada.nivel}»`,
  )

  for (const linea of transcripcion.guion) {
    const dichos = transcripcion.lecturas
      .filter((lectura) => linea.dichoEn !== null && lectura.ocurridoEn === linea.dichoEn)
      .map((lectura) => lectura.texto)

    const leidos = dichos.map((texto) => {
      const leido = leerAreteDicho(texto)
      return leido.ok ? leido.arete : `(${leido.motivo})`
    })

    const fallas = linea.fallas.length === 0 ? '' : `  [${linea.fallas.join(', ')}]`
    const texto = dichos.length === 0 ? '— no se dijo nada —' : `«${dichos.join('» / «')}»`
    const entendido = leidos.length === 0 ? '—' : leidos.join(', ')

    anunciar(
      `${linea.animalId}  ${linea.subioEn ?? 'no subió'}  ${texto} → ${entendido}${fallas}`,
    )
  }

  anunciar(`${transcripcion.lecturas.length} líneas de transcripción`)
  return 0
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  try {
    process.exitCode = ejecutarCliVoz(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
