import { z } from 'zod'

import { esquemaCapturaManual } from '../captura/esquema.ts'
import { esDiaReal, PATRON_DIA } from '../tiempo.ts'
import { EscenarioInvalidoError } from './errores.ts'

/**
 * Escenario del laboratorio de captura ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 * Todo dato es sintético; este esquema no modela el rancho real.
 */

/**
 * Regiones de México que el taller sabe simular (R-83, [INC-016](../../../../../docs/product/increments/INC-016-taller-ampliado-y-regiones.md),
 * [ADR-024](../../../../../docs/architecture/adr/ADR-024-taller-y-regiones.md)).
 *
 * La región dice de dónde es el rancho. Sus temporadas y su pasto viven en
 * `src/datos/regiones.ts` y son supuestos del laboratorio; el ambiente visual
 * por región es R-84 y no se resuelve aquí.
 */
export const REGIONES = [
  'tropico-humedo',
  'norte-arido',
  'altiplano-centro',
  'occidente',
] as const

/**
 * Razas que un escenario puede mezclar (R-83). `cruzas` es la raza de
 * referencia: sin raza definida, con los valores que ya usaban los paquetes.
 * Sus parámetros viven en `src/datos/razas.ts`, marcados como supuesto.
 */
export const RAZAS = [
  'brahman',
  'gyr',
  'suizo',
  'holstein',
  'jersey',
  'charolais',
  'angus',
  'brangus',
  'beefmaster',
  'simmental',
  'criollo',
  'cruzas',
] as const

/** La raza que usa un escenario que no declara mezcla. */
export const RAZA_POR_OMISION: Raza = 'cruzas'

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
export type Region = (typeof REGIONES)[number]
export type Raza = (typeof RAZAS)[number]

/**
 * Una raza de la mezcla del escenario y qué parte del hato es.
 *
 * La proporción es la parte del hato que le toca a esa raza, entre 0 y 1. Las
 * proporciones de la mezcla suman exactamente 1; el esquema lo exige porque una
 * mezcla que no suma o que repite una raza deja animales sin raza que asignar.
 */
export const esquemaRazaMezcla = z.strictObject({
  raza: z.enum(RAZAS, {
    error: `Raza desconocida. Valores: ${RAZAS.join(', ')}.`,
  }),
  proporcion: z
    .number()
    .finite('Debe ser un número finito.')
    .positive('Debe ser mayor que 0.')
    .max(1, 'Va de 0 a 1, no en porcentaje.'),
})

export type RazaMezcla = z.infer<typeof esquemaRazaMezcla>

/**
 * Cinco pesos, uno por temperamento del 1 al 5 (R-78).
 *
 * No tienen que sumar 1: el motor los normaliza. Lo que sí exige el esquema es
 * que haya cinco, que ninguno sea negativo y que al menos uno pese, porque una
 * distribución de puros ceros no reparte nada.
 */
export const esquemaPesosDeTemperamento = z
  .array(
    z.number().finite('Debe ser un número finito.').min(0, 'No puede ser negativo.'),
    {
      error: 'Declara cinco pesos, uno por temperamento del 1 al 5.',
    },
  )
  .length(5, 'Necesita cinco pesos: uno para cada temperamento del 1 al 5.')
  .refine((pesos) => pesos.some((peso) => peso > 0), {
    message: 'Al menos un temperamento tiene que pesar más que cero.',
  })

/**
 * La distribución del temperamento en el escenario (R-78).
 *
 * Todo esto es supuesto del laboratorio: no hay una sola medición de chute
 * score en el repositorio, y el temperamento no entra a RANCHO. La distribución
 * general es la del hato; `porCategoria` la sobreescribe para las categorías
 * que nombra, porque un toro de tres años no se maneja como un becerro.
 */
export const esquemaTemperamento = z.strictObject({
  distribucion: esquemaPesosDeTemperamento.optional(),
  porCategoria: z
    .record(
      z.string().min(1, 'El nombre de la categoría no puede estar vacío.'),
      esquemaPesosDeTemperamento,
    )
    .optional(),
})

export type ConfiguracionTemperamentoDelEscenario = z.infer<typeof esquemaTemperamento>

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
  /**
   * Región de México del rancho (R-83). Sin ella, el escenario es del trópico
   * húmedo, que es donde estaban todos los escenarios antes de R-83.
   */
  region: z
    .enum(REGIONES, {
      error: `Región desconocida. Valores: ${REGIONES.join(', ')}.`,
    })
    .default('tropico-humedo'),
  /**
   * Mezcla de razas del hato (R-83). Sin ella, todo el hato es `cruzas`, la
   * raza de referencia, con la que los escenarios viejos no cambian de verdad.
   */
  razas: z
    .array(esquemaRazaMezcla)
    .min(1, 'Declara al menos una raza.')
    .default([{ raza: RAZA_POR_OMISION, proporcion: 1 }])
    .superRefine((mezcla, ctx) => {
      const vistas = new Set<Raza>()
      for (let i = 0; i < mezcla.length; i += 1) {
        const entrada = mezcla[i]
        if (entrada === undefined) {
          continue
        }
        if (vistas.has(entrada.raza)) {
          ctx.addIssue({
            code: 'custom',
            path: [i, 'raza'],
            message: `La raza «${entrada.raza}» aparece dos veces en la mezcla; súmalas en una sola entrada.`,
          })
        }
        vistas.add(entrada.raza)
      }
      const suma = mezcla.reduce((total, entrada) => total + entrada.proporcion, 0)
      if (Math.abs(suma - 1) > 1e-6) {
        ctx.addIssue({
          code: 'custom',
          message: `Las proporciones de la mezcla deben sumar 1; suman ${suma.toFixed(4)}.`,
        })
      }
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
  /**
   * La distribución del temperamento del hato (R-78). Sin ella, el motor usa
   * la distribución por omisión del laboratorio, que es también un supuesto.
   */
  temperamento: esquemaTemperamento.optional(),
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
