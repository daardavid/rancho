import { z } from 'zod'

/**
 * El texto de un peso y su paso a kilos.
 *
 * Regla del núcleo de RANCHO: un peso viaja como texto y se convierte con
 * aritmética entera. Un `number` de JavaScript nunca es el valor autoritativo
 * de un peso. Aquí los kilos viven como gramos enteros en `BigInt`.
 *
 * El texto de entrada es lo que manda un indicador, no lo que teclea una
 * persona: puede traer signo (una báscula mal tarada manda negativo) y más de
 * tres decimales. Los kilos que salen sí tienen exactamente tres, porque la
 * columna es `numeric(12,3)`.
 *
 * La conversión de libras usa el factor exacto por definición: 1 lb =
 * 0.45359237 kg. La cuenta es una sola división entera redondeada, no una
 * cadena de redondeos ni una multiplicación en coma flotante.
 */

export const UNIDADES_DE_PESO = ['kg', 'lb'] as const
export type UnidadDePeso = (typeof UNIDADES_DE_PESO)[number]

const GRAMOS_POR_KILO = 1000n
const CERO = 0n

/** Ancho de `numeric(12,3)`: nueve dígitos enteros y tres decimales. */
const MAXIMO_GRAMOS = 999_999_999_999n

/** 1 lb = 0.45359237 kg, por definición. */
const GRAMOS_POR_LIBRA_NUMERADOR = 453_592_370n
const GRAMOS_POR_LIBRA_DENOMINADOR = 1_000_000_000n

/** Un indicador no manda más que esto. Un texto más largo no es un peso. */
const LARGO_MAXIMO_DE_MAGNITUD = 24
const LARGO_MAXIMO_DE_DETALLE = 60

/**
 * Signo, dígitos y punto decimal. Sin coma, sin notación científica, sin
 * espacios interiores y sin punto suelto: eso no es un peso leído, es un
 * mensaje que no se entendió.
 */
const PATRON_MAGNITUD = /^([+-]?)(\d+)(?:\.(\d+))?$/

export type MotivoDeRechazoDePeso = 'texto-invalido' | 'no-positiva' | 'fuera-de-rango'

export type ResultadoDeNormalizacion =
  | { readonly ok: true; readonly kilos: string }
  | { readonly ok: false; readonly motivo: MotivoDeRechazoDePeso; readonly detalle: string }

function acotar(texto: string): string {
  return texto.length <= LARGO_MAXIMO_DE_DETALLE ? texto : `${texto.slice(0, LARGO_MAXIMO_DE_DETALLE)}…`
}

/** Redondeo a la mitad hacia arriba, solo para valores positivos. */
function redondearDivision(numerador: bigint, denominador: bigint): bigint {
  return (numerador * 2n + denominador) / (denominador * 2n)
}

function potencia10(exponente: number): bigint {
  return 10n ** BigInt(exponente)
}

/**
 * Parte la magnitud en numerador y denominador enteros: `"-351.25"` es
 * `-35125 / 100`. Devuelve `null` si el texto no es una magnitud.
 */
function partesDeMagnitud(texto: string): { readonly num: bigint; readonly den: bigint } | null {
  if (texto.length > LARGO_MAXIMO_DE_MAGNITUD) {
    return null
  }

  const partes = PATRON_MAGNITUD.exec(texto)
  if (partes === null) {
    return null
  }

  const signo = partes[1] === '-' ? -1n : 1n
  const enteros = partes[2] ?? '0'
  const decimales = partes[3] ?? ''
  const den = potencia10(decimales.length)
  const num = signo * BigInt(`${enteros}${decimales}`)

  return { num, den }
}

/**
 * Pasa un peso leído a kilos con tres decimales.
 *
 * Rechaza lo que no es un peso anotable: texto que no es un número, cero o
 * negativo (una lectura negativa es una báscula sin tarar, no un animal flaco)
 * y lo que no cabe en `numeric(12,3)`.
 */
export function normalizarAKilos(magnitud: string, unidad: UnidadDePeso): ResultadoDeNormalizacion {
  const texto = magnitud.trim()
  const partes = partesDeMagnitud(texto)

  if (partes === null) {
    return {
      ok: false,
      motivo: 'texto-invalido',
      detalle: `«${acotar(texto)}» no es un número con punto decimal`,
    }
  }

  const gramos =
    unidad === 'kg'
      ? redondearDivision(partes.num * GRAMOS_POR_KILO, partes.den)
      : redondearDivision(
          partes.num * GRAMOS_POR_KILO * GRAMOS_POR_LIBRA_NUMERADOR,
          partes.den * GRAMOS_POR_LIBRA_DENOMINADOR,
        )

  if (gramos <= CERO) {
    return {
      ok: false,
      motivo: 'no-positiva',
      detalle: `«${acotar(texto)} ${unidad}» no es un peso mayor que cero`,
    }
  }

  if (gramos > MAXIMO_GRAMOS) {
    return {
      ok: false,
      motivo: 'fuera-de-rango',
      detalle: `«${acotar(texto)} ${unidad}» no cabe en el campo del peso`,
    }
  }

  return { ok: true, kilos: formatearGramosATexto(gramos) }
}

/**
 * Devuelve el texto de un peso con exactamente tres decimales: `351500` gramos
 * es `"351.500"`, no `"351.5"`. Así dos pesos del mismo campo se comparan como
 * texto sin sorpresas.
 */
export function formatearGramosATexto(gramos: bigint): string {
  if (gramos <= CERO) {
    throw new RangeError('Los gramos tienen que ser un entero mayor que cero')
  }

  const enteros = gramos / GRAMOS_POR_KILO
  const decimales = gramos % GRAMOS_POR_KILO

  return `${enteros}.${decimales.toString().padStart(3, '0')}`
}

/** El texto de un peso anotable, ya en kilos y con tres decimales. */
export const kilosTextoSchema = z.string().superRefine((valor, contexto) => {
  if (!/^\d+\.\d{3}$/.test(valor)) {
    contexto.addIssue({
      code: 'custom',
      message: 'El peso tiene que venir en kilos con tres decimales, por ejemplo 351.500',
    })
    return
  }

  const lectura = normalizarAKilos(valor, 'kg')
  if (!lectura.ok) {
    contexto.addIssue({ code: 'custom', message: lectura.detalle })
  }
})

/** El tipo del texto de un peso anotable. */
export type KilosTexto = z.infer<typeof kilosTextoSchema>
