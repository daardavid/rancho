import type { RanchId } from '../../../shared-kernel/ids'

/**
 * El límite vigente de un rancho. `dias` nulo es una fila que el dueño vació:
 * sigue habiendo quién y cuándo. Sin fila, nadie lo ha puesto.
 */
export type LimiteGuardado = {
  readonly ranchId: RanchId
  readonly dias: number | null
  readonly version: number
  readonly changedBy: string
  readonly changedAt: Date
}

export type RepositorioDeLimite = {
  obtener(ranchId: RanchId, bloquear: boolean): Promise<LimiteGuardado | null>
  /** La primera vez. `anterior` es null: no había número. */
  insertar(limite: LimiteGuardado): Promise<void>
  /**
   * Cambia el número si `versionLeida` sigue siendo la de la fila.
   * Si no, no escribe. `anterior` es el número que deja atrás, null incluido.
   */
  actualizar(limite: LimiteGuardado, versionLeida: number, anterior: number | null): Promise<void>
}
