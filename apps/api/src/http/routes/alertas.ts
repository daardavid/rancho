import {
  errorDeAlertaSchema,
  limiteDeAlertaSchema,
  ponerLimiteDeAlertaSchema,
  type ErrorDeAlerta,
} from '@rancho/api-contracts'
import type { FastifyInstance, FastifyReply } from 'fastify'

import { RechazoDeJournal, type Journal } from '../../modules/journal'
import { ConflictoDeIdempotencia, ConflictoDeVersion } from '../../shared-kernel/conflictos'
import { exigirRol } from '../guardia'

const ROLES = ['owner', 'support'] as const

/**
 * El límite de días sin registro. El rancho y quién lo cambia salen de la
 * sesión. Sin sesión: 401 y el comando no corre.
 *
 * Vacío es sin alerta. Un negativo o un número con fracción no se guarda.
 */
export function registrarRutasDeAlertas(app: FastifyInstance, journal: Journal): void {
  app.get('/api/alert-limit', { preHandler: exigirRol(ROLES) }, async (peticion, respuesta) => {
    const sesion = exigirSesion(peticion.sesionActiva)
    return enviar(respuesta, 200, () => journal.limite(sesion.ranchId))
  })

  app.post('/api/alert-limit', { preHandler: exigirRol(ROLES) }, async (peticion, respuesta) => {
    const sesion = exigirSesion(peticion.sesionActiva)
    const cuerpo = ponerLimiteDeAlertaSchema.safeParse(peticion.body)
    if (!cuerpo.success) {
      return cuerpoInvalido(respuesta)
    }
    const datos = cuerpo.data
    return enviar(respuesta, 200, () =>
      journal.ponerLimite({
        commandId: datos.commandId,
        ranchId: sesion.ranchId,
        recordedBy: sesion.recordedBy,
        dias: datos.dias,
        version: datos.version,
      }),
    )
  })
}

function exigirSesion<T extends { ranchId: string; recordedBy: string } | null>(
  sesion: T,
): NonNullable<T> {
  if (sesion === null) {
    throw new Error('La guardia dejó pasar una petición sin sesión.')
  }
  return sesion
}

function cuerpoInvalido(respuesta: FastifyReply) {
  return respuesta
    .header('cache-control', 'no-store')
    .code(400)
    .send(errorDeAlertaSchema.parse({ codigo: 'cuerpo_invalido' }))
}

async function enviar(
  respuesta: FastifyReply,
  estado: number,
  trabajo: () => Promise<unknown>,
) {
  try {
    const cuerpo = limiteDeAlertaSchema.parse(await trabajo())
    return respuesta.header('cache-control', 'no-store').code(estado).send(cuerpo)
  } catch (error) {
    const traducido = traducir(error)
    if (traducido === null) {
      throw error
    }
    return respuesta
      .header('cache-control', 'no-store')
      .code(traducido.estado)
      .send(errorDeAlertaSchema.parse({ codigo: traducido.codigo }))
  }
}

function traducir(error: unknown): { codigo: ErrorDeAlerta['codigo']; estado: number } | null {
  if (error instanceof ConflictoDeVersion) {
    return { codigo: 'version_conflict', estado: 409 }
  }
  if (error instanceof ConflictoDeIdempotencia) {
    return { codigo: 'idempotency_mismatch', estado: 409 }
  }
  if (error instanceof RechazoDeJournal && error.codigo === 'dias_invalidos') {
    return { codigo: 'dias_invalidos', estado: 422 }
  }
  return null
}
