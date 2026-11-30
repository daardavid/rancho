import { sql } from 'drizzle-orm'

import { filasDe, type EjecutorSql } from '../../../infrastructure/db/filas'
import { nuevoId, ranchIdSchema } from '../../../shared-kernel/ids'
import { ConflictoDeVersion } from '../../../shared-kernel/conflictos'

import type { LimiteGuardado, RepositorioDeLimite } from '../application/repositorio-limite'

const COLUMNAS = sql.raw('ranch_id, days, version, changed_by, changed_at')

type Fila = {
  ranch_id: string
  days: unknown
  version: unknown
  changed_by: string
  changed_at: unknown
}

export function crearRepositorioDeLimite(db: EjecutorSql): RepositorioDeLimite {
  return {
    async obtener(ranchId, bloquear) {
      const filas = filasDe<Fila>(
        await db.execute(sql`
          SELECT ${COLUMNAS}
          FROM journal.record_silence_limit
          WHERE ranch_id = ${ranchId}
          ${bloquear ? sql`FOR UPDATE` : sql``}
        `),
      )
      const fila = filas[0]
      return fila === undefined ? null : limiteDe(fila)
    },

    async insertar(limite) {
      try {
        await db.execute(sql`
          INSERT INTO journal.record_silence_limit (
            ranch_id, days, version, changed_by, changed_at
          ) VALUES (
            ${limite.ranchId}, ${limite.dias}, ${limite.version},
            ${limite.changedBy}, ${limite.changedAt}
          )
        `)
      } catch (error) {
        if (esUnico(error)) {
          throw new ConflictoDeVersion()
        }
        throw error
      }
      await guardarCambio(db, limite, null)
    },

    async actualizar(limite, versionLeida, anterior) {
      const filas = filasDe<{ ranch_id: string }>(
        await db.execute(sql`
          UPDATE journal.record_silence_limit
          SET
            days = ${limite.dias},
            version = version + 1,
            changed_by = ${limite.changedBy},
            changed_at = ${limite.changedAt}
          WHERE ranch_id = ${limite.ranchId}
            AND version = ${versionLeida}
          RETURNING ranch_id
        `),
      )
      if (filas.length === 0) {
        throw new ConflictoDeVersion()
      }
      await guardarCambio(db, limite, anterior)
    },
  }
}

async function guardarCambio(
  db: EjecutorSql,
  limite: LimiteGuardado,
  anterior: number | null,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO journal.record_silence_limit_change (
      id, ranch_id, previous_days, new_days, changed_by, changed_at
    ) VALUES (
      ${nuevoId()}, ${limite.ranchId}, ${anterior}, ${limite.dias},
      ${limite.changedBy}, ${limite.changedAt}
    )
  `)
}

function limiteDe(fila: Fila): LimiteGuardado {
  return {
    ranchId: ranchIdSchema.parse(fila.ranch_id),
    dias: diasDe(fila.days),
    version: entero(fila.version),
    changedBy: fila.changed_by,
    changedAt: instante(fila.changed_at),
  }
}

function diasDe(valor: unknown): number | null {
  if (valor === null) {
    return null
  }
  return entero(valor)
}

function entero(valor: unknown): number {
  if (typeof valor === 'number' && Number.isInteger(valor)) {
    return valor
  }
  if (typeof valor === 'string' && /^-?\d+$/.test(valor)) {
    return Number(valor)
  }
  throw new Error('La base devolvió un entero que no se puede leer.')
}

function instante(valor: unknown): Date {
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return valor
  }
  if (typeof valor === 'string' || typeof valor === 'number') {
    const fecha = new Date(valor)
    if (!Number.isNaN(fecha.getTime())) {
      return fecha
    }
  }
  throw new Error('La base devolvió un instante que no se puede leer.')
}

function esUnico(error: unknown): boolean {
  const vistos = new Set<unknown>()
  let actual: unknown = error
  while (typeof actual === 'object' && actual !== null && !vistos.has(actual)) {
    vistos.add(actual)
    const fila = actual as { code?: unknown; cause?: unknown }
    if (fila.code === '23505') {
      return true
    }
    actual = fila.cause
  }
  return false
}
