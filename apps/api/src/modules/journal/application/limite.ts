import {
  ejecutarComandoIdempotente,
  huellaDeContenido,
} from '../../../shared-kernel/idempotencia'
import { ranchIdSchema, type RanchId } from '../../../shared-kernel/ids'
import type { RecordedBy } from '../../../shared-kernel/actores'
import { ConflictoDeIdempotencia, ConflictoDeVersion } from '../../../shared-kernel/conflictos'

import { exigirDias } from '../domain/limite'
import type { AlcanceDeJournal, DepsDeJournal } from './nota'

/**
 * Lo que ve la pantalla y la API. Sin fila, todo va vacío: la app no inventa
 * un número ni un «nadie lo cambió».
 */
export type LimitePublico = {
  readonly dias: number | null
  readonly version: number | null
  readonly changedBy: string | null
  readonly changedAt: string | null
}

export type EntradaPonerLimite = {
  readonly commandId: string
  readonly ranchId: RanchId
  readonly recordedBy: RecordedBy
  readonly dias: number | null
  readonly version: number | null
}

const VACIO: LimitePublico = {
  dias: null,
  version: null,
  changedBy: null,
  changedAt: null,
}

/**
 * Pone, cambia o quita el límite.
 *
 * El mismo comando con el mismo contenido devuelve lo ya guardado. Una
 * versión que ya no es la de la fila no cambia nada. Poner otra vez el mismo
 * número no escribe un cambio nuevo: no hubo nada que dejar atrás.
 */
export async function ponerLimite(
  alcance: AlcanceDeJournal,
  entrada: EntradaPonerLimite,
): Promise<LimitePublico> {
  const dias = exigirDias(entrada.dias)
  const contenido = {
    ranchId: entrada.ranchId,
    dias,
    version: entrada.version,
  }

  const previo = await alcance.leerRecibo(entrada.commandId)
  if (previo !== null) {
    if (previo.huella !== huellaDeContenido(contenido)) {
      throw new ConflictoDeIdempotencia(entrada.commandId)
    }
    return JSON.parse(previo.resultado) as LimitePublico
  }

  const ranchId = ranchIdSchema.parse(entrada.ranchId)

  return alcance.escribir((deps) =>
    ejecutarComandoIdempotente(deps.idempotencia, entrada.commandId, contenido, () =>
      guardar(deps, {
        ranchId,
        recordedBy: entrada.recordedBy,
        dias,
        version: entrada.version,
      }),
    ),
  )
}

export async function leerLimite(alcance: AlcanceDeJournal, ranchId: RanchId): Promise<LimitePublico> {
  return alcance.escribir(async (deps) => publicar(await deps.limite.obtener(ranchId, false)))
}

async function guardar(
  deps: DepsDeJournal,
  entrada: {
    readonly ranchId: RanchId
    readonly recordedBy: RecordedBy
    readonly dias: number | null
    readonly version: number | null
  },
): Promise<LimitePublico> {
  const actual = await deps.limite.obtener(entrada.ranchId, true)
  if (actual === null) {
    if (entrada.version !== null) {
      throw new ConflictoDeVersion()
    }
    if (entrada.dias === null) {
      return VACIO
    }
    const cuando = new Date()
    const limite = {
      ranchId: entrada.ranchId,
      dias: entrada.dias,
      version: 1,
      changedBy: entrada.recordedBy,
      changedAt: cuando,
    }
    await deps.limite.insertar(limite)
    return publicar(limite)
  }

  if (entrada.version !== actual.version) {
    throw new ConflictoDeVersion()
  }
  if (actual.dias === entrada.dias) {
    return publicar(actual)
  }

  const cuando = new Date()
  const limite = {
    ranchId: entrada.ranchId,
    dias: entrada.dias,
    version: actual.version + 1,
    changedBy: entrada.recordedBy,
    changedAt: cuando,
  }
  await deps.limite.actualizar(limite, actual.version, actual.dias)
  return publicar(limite)
}

function publicar(
  limite: {
    readonly dias: number | null
    readonly version: number
    readonly changedBy: string
    readonly changedAt: Date
  } | null,
): LimitePublico {
  if (limite === null) {
    return VACIO
  }
  return {
    dias: limite.dias,
    version: limite.version,
    changedBy: limite.changedBy,
    changedAt: limite.changedAt.toISOString(),
  }
}
