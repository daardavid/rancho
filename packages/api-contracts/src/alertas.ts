import { z } from 'zod'

/**
 * El límite que pone el dueño: avísame cuando un animal lleve más de N días
 * sin ningún registro.
 *
 * `dias` nulo es sin alerta. No hay número por omisión. `version` nula es
 * «todavía no hay fila». Cambiar manda la versión que se leyó. Quién y cuándo
 * los pone el servidor: no viajan en el comando.
 */

const instanteSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)

const diasSchema = z.number().int().nonnegative().max(2_147_483_647)

export const limiteDeAlertaSchema = z.strictObject({
  dias: diasSchema.nullable(),
  version: z.number().int().positive().nullable(),
  changedBy: z.string().nullable(),
  changedAt: instanteSchema.nullable(),
})

export const ponerLimiteDeAlertaSchema = z.strictObject({
  commandId: z.uuid(),
  dias: diasSchema.nullable(),
  version: z.number().int().positive().nullable(),
})

export const codigoDeErrorDeAlertaSchema = z.enum([
  'cuerpo_invalido',
  'version_conflict',
  'idempotency_mismatch',
  'dias_invalidos',
])

export const errorDeAlertaSchema = z.strictObject({
  codigo: codigoDeErrorDeAlertaSchema,
})

export type LimiteDeAlerta = z.infer<typeof limiteDeAlertaSchema>
export type PonerLimiteDeAlerta = z.infer<typeof ponerLimiteDeAlertaSchema>
export type ErrorDeAlerta = z.infer<typeof errorDeAlertaSchema>
