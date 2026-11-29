import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { construirApp } from '../../src/http/app'
import { filasDe } from '../../src/infrastructure/db/filas'
import { sembrarRancho } from '../../src/infrastructure/db/semilla'
import { crearCuenta } from '../../src/infrastructure/identity/cuentas'
import { crearIdentidad } from '../../src/infrastructure/identity/identidad'
import { crearHerd } from '../../src/modules/herd'
import { nuevoId } from '../../src/shared-kernel/ids'
import { SECRETO_DE_PRUEBA, abrirBaseDePruebas } from '../db/base-de-pruebas'

const CONTRASENA = 'contrasena-de-prueba'
const USUARIO = 'propietario-ficha'

type Base = Awaited<ReturnType<typeof abrirBaseDePruebas>>['db']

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

describe('ficha por HTTP', () => {
  beforeAll(async () => {
    const base = await abrirBaseDePruebas()
    db = base.db
    cerrar = base.cerrar
    await sembrarRancho(db, 'Rancho de prueba')
    await crearCuenta(db, { rol: 'owner', usuario: USUARIO, contrasena: CONTRASENA })
    app = construirApp({
      identidad: crearIdentidad(db, SECRETO_DE_PRUEBA),
      herd: crearHerd(db),
      nivelDeLog: 'silent',
    })
  }, 60_000)

  afterAll(async () => {
    await app.close()
    await cerrar()
  })

  it('responde 401 en cada ruta cuando no hay sesión y no guarda la ficha', async () => {
    const animalId = nuevoId()
    const marcaId = nuevoId()
    const rutas = [
      { method: 'POST' as const, url: '/api/animals', payload: { commandId: nuevoId(), id: animalId } },
      {
        method: 'POST' as const,
        url: `/api/animals/${animalId}/corrections`,
        payload: { commandId: nuevoId(), version: 1, motivo: 'no' },
      },
      {
        method: 'POST' as const,
        url: `/api/animals/${animalId}/marks`,
        payload: { commandId: nuevoId(), marcaId, tipo: 'other', valor: 'seña' },
      },
      {
        method: 'POST' as const,
        url: `/api/animals/${animalId}/marks/${marcaId}/replace`,
        payload: { commandId: nuevoId(), marcaId: nuevoId(), tipo: 'other', valor: 'otra' },
      },
      {
        method: 'POST' as const,
        url: `/api/animals/${animalId}/marks/${marcaId}/lost`,
        payload: { commandId: nuevoId() },
      },
      {
        method: 'POST' as const,
        url: `/api/animals/${animalId}/exit`,
        payload: { commandId: nuevoId(), version: 1, motivo: 'unknown', fecha: '2026-04-02' },
      },
      {
        method: 'POST' as const,
        url: `/api/animals/${animalId}/exit/corrections`,
        payload: { commandId: nuevoId(), version: 1, motivo: 'no', activo: true },
      },
      { method: 'GET' as const, url: '/api/animals' },
      { method: 'GET' as const, url: '/api/animals?estado=salidas' },
      { method: 'GET' as const, url: '/api/animals?mark=PRUEBA' },
      { method: 'GET' as const, url: `/api/animals/${animalId}` },
    ]

    for (const ruta of rutas) {
      const respuesta = await app.inject(ruta)
      expect(respuesta.statusCode, ruta.url).toBe(401)
      expect(respuesta.json()).toEqual({ codigo: 'no_autenticado' })
    }

    const filas = filasDe(await db.execute(sql`SELECT id FROM herd.animal WHERE id = ${animalId}`))
    expect(filas).toEqual([])
  })

  it('registra, corrige, marca y encuentra por el arete anterior', async () => {
    const cookie = await entrar()
    const animalId = nuevoId()
    const commandId = nuevoId()
    const alta = await app.inject({
      method: 'POST',
      url: '/api/animals',
      headers: { cookie },
      payload: { commandId, id: animalId, tenencia: 'a_la_parte' },
    })
    expect(alta.statusCode).toBe(201)
    expect(alta.json()).toMatchObject({
      id: animalId,
      tenencia: 'a_la_parte',
      participacionEconomica: 'unknown',
      sexo: 'unknown',
      categoria: 'unknown',
      activo: true,
      version: 1,
      marcas: [],
    })
    expect(alta.json()).not.toHaveProperty('porcentaje')
    // La ficha que sale de un alta es el mismo recurso que la de una lectura:
    // trae su historia, vacía al nacer. La web pinta la ficha con esa forma y
    // sin ella fallaba con «respuesta_invalida».
    expect(alta.json().correcciones).toEqual([])

    const repetida = await app.inject({
      method: 'POST',
      url: '/api/animals',
      headers: { cookie },
      payload: { commandId, id: animalId, tenencia: 'a_la_parte' },
    })
    expect(repetida.statusCode).toBe(201)
    expect(repetida.json()).toEqual(alta.json())

    const distinta = await app.inject({
      method: 'POST',
      url: '/api/animals',
      headers: { cookie },
      payload: { commandId, id: animalId, tenencia: 'ranch' },
    })
    expect(distinta.statusCode).toBe(409)
    expect(distinta.json()).toEqual({ codigo: 'idempotency_mismatch' })

    const conPorcentaje = await app.inject({
      method: 'POST',
      url: '/api/animals',
      headers: { cookie },
      payload: { commandId: nuevoId(), id: nuevoId(), tenencia: 'a_la_parte', porcentaje: 50 },
    })
    expect(conPorcentaje.statusCode).toBe(400)
    expect(conPorcentaje.json()).toEqual({ codigo: 'cuerpo_invalido' })

    const correccion = await app.inject({
      method: 'POST',
      url: `/api/animals/${animalId}/corrections`,
      headers: { cookie },
      payload: { commandId: nuevoId(), version: 1, motivo: 'tenía seña', nombre: 'Seña de prueba' },
    })
    expect(correccion.statusCode).toBe(200)
    expect(correccion.json()).toMatchObject({ nombre: 'Seña de prueba', version: 2 })
    // La corrección recién guardada ya viene en la respuesta, con el valor
    // anterior: quien corrigió no tiene que volver a pedir la ficha.
    expect(correccion.json().correcciones).toEqual([
      expect.objectContaining({
        campo: 'nombre',
        valorAnterior: null,
        motivo: 'tenía seña',
      }),
    ])

    const vieja = await app.inject({
      method: 'POST',
      url: `/api/animals/${animalId}/corrections`,
      headers: { cookie },
      payload: { commandId: nuevoId(), version: 1, motivo: 'no debe', nombre: 'No debe quedar' },
    })
    expect(vieja.statusCode).toBe(409)
    expect(vieja.json()).toEqual({ codigo: 'version_conflict' })

    const marcaId = nuevoId()
    const marca = await app.inject({
      method: 'POST',
      url: `/api/animals/${animalId}/marks`,
      headers: { cookie },
      payload: {
        commandId: nuevoId(),
        marcaId,
        tipo: 'siniiga',
        valor: 'PRUEBA-ARETE-VIEJO',
        desde: '2026-01-15',
      },
    })
    expect(marca.statusCode).toBe(201)
    expect(marca.json()).toMatchObject({ id: marcaId, estado: 'active', valor: 'PRUEBA-ARETE-VIEJO' })

    const nuevaId = nuevoId()
    const reemplazo = await app.inject({
      method: 'POST',
      url: `/api/animals/${animalId}/marks/${marcaId}/replace`,
      headers: { cookie },
      payload: {
        commandId: nuevoId(),
        marcaId: nuevaId,
        tipo: 'siniiga',
        valor: 'PRUEBA-ARETE-NUEVO',
        cambiadaEl: '2026-02-01',
      },
    })
    expect(reemplazo.statusCode).toBe(200)
    expect(reemplazo.json()).toMatchObject({
      anterior: { id: marcaId, estado: 'replaced', valor: 'PRUEBA-ARETE-VIEJO' },
      nueva: { id: nuevaId, estado: 'active', valor: 'PRUEBA-ARETE-NUEVO' },
    })

    const perdida = await app.inject({
      method: 'POST',
      url: `/api/animals/${animalId}/marks/${nuevaId}/lost`,
      headers: { cookie },
      payload: { commandId: nuevoId(), cambiadaEl: null },
    })
    expect(perdida.statusCode).toBe(200)
    expect(perdida.json()).toMatchObject({ id: nuevaId, estado: 'lost' })

    const busqueda = await app.inject({
      method: 'GET',
      url: '/api/animals?mark=PRUEBA-ARETE-VIEJO',
      headers: { cookie },
    })
    expect(busqueda.statusCode).toBe(200)
    expect(busqueda.json().animales.map((animal: { id: string }) => animal.id)).toEqual([animalId])

    const ficha = await app.inject({
      method: 'GET',
      url: `/api/animals/${animalId}`,
      headers: { cookie },
    })
    expect(ficha.statusCode).toBe(200)
    expect(ficha.json()).toMatchObject({
      id: animalId,
      nombre: 'Seña de prueba',
      tenencia: 'a_la_parte',
    })
    expect(ficha.json().correcciones).toEqual([
      expect.objectContaining({ campo: 'nombre', valorAnterior: null, motivo: 'tenía seña' }),
    ])

    const lista = await app.inject({ method: 'GET', url: '/api/animals', headers: { cookie } })
    expect(lista.statusCode).toBe(200)
    expect(lista.json().animales.map((animal: { id: string }) => animal.id)).toContain(animalId)
  })

  it('la causa de muerte viaja por HTTP: texto, «No sé», sin causa, y se rechaza con otro motivo', async () => {
    const cookie = await entrar()
    const altaDe = async (nombre: string): Promise<{ id: string; version: number }> => {
      const id = nuevoId()
      const alta = await app.inject({
        method: 'POST',
        url: '/api/animals',
        headers: { cookie },
        payload: { commandId: nuevoId(), id, nombre, tenencia: 'ranch' },
      })
      expect(alta.statusCode).toBe(201)
      return { id, version: alta.json().version }
    }
    const darDeBaja = (
      animal: { id: string; version: number },
      cuerpo: Record<string, unknown>,
    ) =>
      app.inject({
        method: 'POST',
        url: `/api/animals/${animal.id}/exit`,
        headers: { cookie },
        payload: { commandId: nuevoId(), version: animal.version, fecha: '2026-06-10', ...cuerpo },
      })

    const conTexto = await altaDe('Causa con texto')
    const respuestaTexto = await darDeBaja(conTexto, {
      motivo: 'death',
      causaDeMuerte: { texto: 'Se envenenó' },
    })
    expect(respuestaTexto.statusCode).toBe(200)
    expect(respuestaTexto.json().salida).toMatchObject({
      motivo: 'death',
      causaDeMuerte: { texto: 'Se envenenó' },
    })
    const fichaTexto = await app.inject({
      method: 'GET',
      url: `/api/animals/${conTexto.id}`,
      headers: { cookie },
    })
    expect(fichaTexto.json().salida).toMatchObject({ causaDeMuerte: { texto: 'Se envenenó' } })

    const dijoNoSe = await altaDe('Causa no sabida')
    const respuestaNoSe = await darDeBaja(dijoNoSe, {
      motivo: 'death',
      causaDeMuerte: { noSeSabe: true },
    })
    expect(respuestaNoSe.statusCode).toBe(200)
    expect(respuestaNoSe.json().salida.causaDeMuerte).toEqual({ noSeSabe: true })

    const sinAnotar = await altaDe('Causa sin anotar')
    const respuestaSinCausa = await darDeBaja(sinAnotar, { motivo: 'death' })
    expect(respuestaSinCausa.statusCode).toBe(200)
    expect(respuestaSinCausa.json().salida.causaDeMuerte).toBeNull()

    const venta = await altaDe('Vendida con causa')
    const respuestaVenta = await darDeBaja(venta, {
      motivo: 'sale',
      causaDeMuerte: { texto: 'no aplica' },
    })
    expect(respuestaVenta.statusCode).toBe(422)
    expect(respuestaVenta.json()).toEqual({ codigo: 'causa_sin_muerte' })
    const fichaVenta = await app.inject({
      method: 'GET',
      url: `/api/animals/${venta.id}`,
      headers: { cookie },
    })
    expect(fichaVenta.json().activo).toBe(true)

    const reintentado = await altaDe('Causa reintentada')
    const commandId = nuevoId()
    const cuerpoDeBaja = {
      commandId,
      version: reintentado.version,
      motivo: 'death',
      fecha: '2026-06-10',
      causaDeMuerte: { texto: 'Se envenenó' },
    }
    const primerEnvio = await app.inject({
      method: 'POST',
      url: `/api/animals/${reintentado.id}/exit`,
      headers: { cookie },
      payload: cuerpoDeBaja,
    })
    expect(primerEnvio.statusCode).toBe(200)
    const mismoEnvio = await app.inject({
      method: 'POST',
      url: `/api/animals/${reintentado.id}/exit`,
      headers: { cookie },
      payload: cuerpoDeBaja,
    })
    expect(mismoEnvio.statusCode).toBe(200)
    expect(mismoEnvio.json()).toEqual(primerEnvio.json())

    const otraCausa = await app.inject({
      method: 'POST',
      url: `/api/animals/${reintentado.id}/exit`,
      headers: { cookie },
      payload: { ...cuerpoDeBaja, causaDeMuerte: { texto: 'Otra causa' } },
    })
    expect(otraCausa.statusCode).toBe(409)
    expect(otraCausa.json()).toEqual({ codigo: 'idempotency_mismatch' })

    const correccion = await app.inject({
      method: 'POST',
      url: `/api/animals/${conTexto.id}/exit/corrections`,
      headers: { cookie },
      payload: {
        commandId: nuevoId(),
        version: respuestaTexto.json().version,
        motivo: 'se supo mejor',
        causaDeMuerte: { texto: 'Picadura de culebra' },
      },
    })
    expect(correccion.statusCode).toBe(200)
    expect(correccion.json().salida).toMatchObject({
      motivo: 'death',
      causaDeMuerte: { texto: 'Picadura de culebra' },
    })
    expect(correccion.json().correccionesDeSalida).toEqual([
      expect.objectContaining({
        motivoAnterior: 'death',
        causaDeMuerteAnterior: { texto: 'Se envenenó' },
        motivo: 'se supo mejor',
      }),
    ])
  })
})
