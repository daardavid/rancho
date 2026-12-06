import { z } from 'zod'

import { esquemaCapturaManual } from '../captura/esquema.ts'
import { esDiaReal, PATRON_DIA } from '../tiempo.ts'
import { EscenarioInvalidoError } from './errores.ts'

/**
 * Escenario del laboratorio de captura ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 * Todo dato es sintético; este esquema no modela el rancho real.
 */

export const PERFILES_CONECTIVIDAD = [
  'sin-internet',
  'celular-intermitente',
  'fijo-en-casco',
  'wifi-en-corral',
] as const

/**
 * Ids de los paquetes de tipo de rancho. R-48 implementa los dos primeros;
 * R-63 agrega la engorda intensiva en corral.
 */
export const TIPOS_RANCHO = [
  'engorda-pastoreo',
  'cria-extensiva',
  'engorda-corral',
] as const

/** Fuentes y aparatos que el simulador puede emular (R-49). */
export const EQUIPOS = ['bascula', 'lector-rfid', 'camara', 'sensor', 'mensajeria'] as const

export type PerfilConectividad = (typeof PERFILES_CONECTIVIDAD)[number]
export type TipoRancho = (typeof TIPOS_RANCHO)[number]
export type Equipo = (typeof EQUIPOS)[number]

/** El id también se usa como nombre de archivo: sin rutas ni mayúsculas. */
export const PATRON_ID_ESCENARIO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const esquemaEscenario = z.strictObject({
  id: z
    .string()
    .regex(
      PATRON_ID_ESCENARIO,
      'Usa minúsculas, números y guiones; por ejemplo "balancan-hoy".',
    ),
  descripcion: z.string().min(1, 'No puede estar vacía.').optional(),
  tipoRancho: z.enum(TIPOS_RANCHO, {
    error: `Tipo de rancho desconocido. Valores: ${TIPOS_RANCHO.join(', ')}.`,
  }),
  cabezas: z
    .number()
    .int('Debe ser un número entero.')
    .min(1, 'Debe ser 1 o más.'),
  hectareas: z
    .number()
    .finite('Debe ser un número finito.')
    .positive('Debe ser mayor que 0.'),
  potreros: z
    .number()
    .int('Debe ser un número entero.')
    .min(0, 'No puede ser negativo.'),
  conectividad: z.enum(PERFILES_CONECTIVIDAD, {
    error: `Perfil de conectividad desconocido. Valores: ${PERFILES_CONECTIVIDAD.join(', ')}.`,
  }),
  equipos: z.array(
    z.enum(EQUIPOS, {
      error: `Equipo desconocido. Valores: ${EQUIPOS.join(', ')}.`,
    }),
  ),
  dias: z
    .number()
    .int('Debe ser un número entero.')
    .min(1, 'Debe ser 1 o más.'),
  semilla: z
    .number()
    .int('Debe ser un número entero.')
    .min(0, 'Debe ser 0 o más.')
    .max(0xffff_ffff, 'Debe ser 4294967295 o menos.'),
  /** Primer día de la corrida. Sin ella, el motor usa una fecha fija. */
  fechaInicio: z
    .string()
    .regex(PATRON_DIA, 'Usa AAAA-MM-DD.')
    .refine(esDiaReal, 'Día inválido.')
    .optional(),
  /**
   * Cambios a los valores por omisión del paquete del tipo de rancho. El
   * motor rechaza un nombre que el paquete no conozca.
   */
  parametros: z
    .record(
      z.string().min(1, 'El nombre no puede estar vacío.'),
      z.number().finite('Debe ser un número finito.'),
    )
    .optional(),
  /**
   * Tasas del emulador de captura manual (R-49). Si no viene, se usan los
   * supuestos del laboratorio y el reporte lo dice. No son datos del rancho.
   */
  captura: esquemaCapturaManual.optional(),
})

export type Escenario = z.infer<typeof esquemaEscenario>

/** Convierte los errores de Zod en una línea que nombra cada campo. */
export function describirErrores(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const campo =
        issue.path.length > 0 ? issue.path.map(String).join('.') : '(escenario)'
      return `${campo}: ${issue.message}`
    })
    .join('; ')
}

/** Valida y devuelve el escenario, o lanza un error que dice qué campo falla. */
export function validarEscenario(datos: unknown): Escenario {
  const resultado = esquemaEscenario.safeParse(datos)
  if (!resultado.success) {
    throw new EscenarioInvalidoError(
      `Escenario inválido: ${describirErrores(resultado.error)}`,
    )
  }
  return resultado.data
}
