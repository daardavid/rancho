import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { construirApp } from '../../src/http/app'
import { sembrarRancho } from '../../src/infrastructure/db/semilla'
import { crearCuenta } from '../../src/infrastructure/identity/cuentas'
import { crearIdentidad } from '../../src/infrastructure/identity/identidad'
import { crearHerd } from '../../src/modules/herd'
import { crearJournal } from '../../src/modules/journal'
import { nuevoId } from '../../src/shared-kernel/ids'
import { SECRETO_DE_PRUEBA, abrirBaseDePruebas } from '../db/base-de-pruebas'

const CONTRASENA = 'contrasena-de-prueba'
const USUARIO = 'propietario-alertas'

type Base = Awaited<ReturnType<typeof abrirBaseDePruebas>>['db']
type Cuerpo = {
  dias: number | null
  version: number | null
  changedBy: string | null
  changedAt: string | null
  codigo?: string
}

let db: Base
let cerrar: () => Promise<void> = async () => {}
let app: ReturnType<typeof construirApp>

function cookieEnviada(setCookie: string): string {
  return (setCookie.split(';')[0] ?? '').trim()
}

function setCookieDe(headers: Record<string, unknown>): string {
  const cruda = headers['set-cookie']
  const texto = Array.isArray(cruda) ? cruda[0] : cruda
  if (typeof texto !== 'string') {
    throw new Error('La respuesta no trajo la cookie de sesión.')
  }
  return texto
}

async function entrar(): Promise<string> {
  const respuesta = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { usuario: USUARIO, contrasena: CONTRASENA },
  })
  expect(respuesta.statusCode).toBe(200)
  return cookieEnviada(setCookieDe(respuesta.headers))
}

describe('límite de días sin registro por HTTP', () => {
  beforeAll(async () => {
    const base = await abrirBaseDePruebas()
    db = base.db
    cerrar = base.cerrar
    await sembrarRancho(db, 'Rancho de prueba')
    await crearCuenta(db, { rol: 'owner', usuario: USUARIO, contrasena: CONTRASENA })
    const herd = crearHerd(db)
    app = construirApp({
      identidad: crearIdentidad(db, SECRETO_DE_PRUEBA),
      herd,
      journal: crearJournal(db, herd),
      nivelDeLog: 'silent',
    })
  }, 60_000)

  afterAll(async () => {
    await app.close()
    await cerrar()
  })

  it('responde 401 sin sesión', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/api/alert-limit' })
    expect(respuesta.statusCode).toBe(401)
  })

  it('empieza vacío: la app no elige un número', async () => {
    const cookie = await entrar()
    const respuesta = await app.inject({ method: 'GET', url: '/api/alert-limit', headers: { cookie } })
    expect(respuesta.statusCode).toBe(200)
    expect(respuesta.json()).toEqual({
      dias: null,
      version: null,
      changedBy: null,
      changedAt: null,
    })
  })

  it('rechaza un negativo y un número que no es entero', async () => {
    const cookie = await entrar()
    const negativo = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId: nuevoId(), dias: -1, version: null },
    })
    expect(negativo.statusCode).toBe(400)
    expect(negativo.json()).toEqual({ codigo: 'cuerpo_invalido' })

    const fraccion = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId: nuevoId(), dias: 7.5, version: null },
    })
    expect(fraccion.statusCode).toBe(400)
    expect(fraccion.json()).toEqual({ codigo: 'cuerpo_invalido' })

    const texto = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId: nuevoId(), dias: '7', version: null },
    })
    expect(texto.statusCode).toBe(400)
  })

  it('guarda, cambia y quita el límite, y deja quién y cuándo', async () => {
    const cookie = await entrar()
    const sesion = await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } })
    const cuentaId = (sesion.json() as { cuentaId: string }).cuentaId
    const antes = Date.now()

    const commandId = nuevoId()
    const puesto = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId, dias: 7, version: null },
    })
    expect(puesto.statusCode).toBe(200)
    const primero = puesto.json() as Cuerpo
    expect(primero.dias).toBe(7)
    expect(primero.version).toBe(1)
    expect(primero.changedBy).toBe(cuentaId)
    expect(primero.changedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    expect(Date.parse(primero.changedAt ?? '')).toBeGreaterThanOrEqual(antes - 5_000)

    const repetido = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId, dias: 7, version: null },
    })
    expect(repetido.statusCode).toBe(200)
    expect(repetido.json()).toEqual(primero)

    const otro = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId, dias: 14, version: null },
    })
    expect(otro.statusCode).toBe(409)
    expect(otro.json()).toEqual({ codigo: 'idempotency_mismatch' })

    const cambiado = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId: nuevoId(), dias: 14, version: 1 },
    })
    expect(cambiado.statusCode).toBe(200)
    const segundo = cambiado.json() as Cuerpo
    expect(segundo.dias).toBe(14)
    expect(segundo.version).toBe(2)
    expect(segundo.changedBy).toBe(cuentaId)
    expect(Date.parse(segundo.changedAt ?? '')).toBeGreaterThanOrEqual(
      Date.parse(primero.changedAt ?? ''),
    )

    const viejo = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId: nuevoId(), dias: 3, version: 1 },
    })
    expect(viejo.statusCode).toBe(409)
    expect(viejo.json()).toEqual({ codigo: 'version_conflict' })

    const quitado = await app.inject({
      method: 'POST',
      url: '/api/alert-limit',
      headers: { cookie },
      payload: { commandId: nuevoId(), dias: null, version: 2 },
    })
    expect(quitado.statusCode).toBe(200)
    const tercero = quitado.json() as Cuerpo
    expect(tercero.dias).toBeNull()
    expect(tercero.version).toBe(3)
    expect(tercero.changedBy).toBe(cuentaId)
    expect(tercero.changedAt).not.toBeNull()

    const leido = await app.inject({ method: 'GET', url: '/api/alert-limit', headers: { cookie } })
    expect(leido.statusCode).toBe(200)
    expect(leido.json()).toEqual(tercero)
  })
})
