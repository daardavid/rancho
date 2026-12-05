import { z } from 'zod'

/**
 * El texto de un peso, con la misma forma que exige RANCHO.
 *
 * `@rancho/api-contracts` deja el validador de kilos como parámetro
 * (`crearRegistrarSesionSchema`). El simulador no importa `apps/api/src`, así
 * que repite aquí la regla del núcleo: dígitos, punto y hasta tres decimales,
 * mayor que cero y dentro de `numeric(12,3)`. No es una regla nueva: es el
 * mismo contrato del servidor.
 */

const PATRON_PESO = /^(\d+)(?:\.(\d{1,3}))?$/
const MAXIMO_GRAMOS = 999_999_999_999n
const GRAMOS_POR_KILO = 1000n

export type LecturaDePeso =
  | { readonly ok: true; readonly gramos: bigint }
  | { readonly ok: false; readonly motivo: string }

export function interpretarKilos(valor: string): LecturaDePeso {
  const texto = valor.trim()
  const partes = PATRON_PESO.exec(texto)
  if (partes === null) {
    return {
      ok: false,
      motivo: 'Escribe el peso en kilos con punto decimal y hasta 3 decimales, por ejemplo 351.5',
    }
  }

  const enteros = partes[1] ?? ''
  const decimales = (partes[2] ?? '').padEnd(3, '0')
  const gramos = BigInt(enteros) * GRAMOS_POR_KILO + BigInt(decimales)

  if (gramos <= 0n) {
    return { ok: false, motivo: 'El peso tiene que ser mayor que cero' }
  }
  if (gramos > MAXIMO_GRAMOS) {
    return { ok: false, motivo: 'El peso es más grande de lo que cabe en el campo' }
  }
  return { ok: true, gramos }
}

export const kilosTextoSchema = z.string().superRefine((valor, contexto) => {
  const lectura = interpretarKilos(valor)
  if (!lectura.ok) {
    contexto.addIssue({ code: 'custom', message: lectura.motivo })
  }
})
