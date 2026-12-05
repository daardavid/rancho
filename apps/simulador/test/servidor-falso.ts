import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { AddressInfo } from 'node:net'

import {
  agregarMarcaSchema,
  crearRegistrarSesionSchema,
  iniciarSesionSchema,
  registrarAnimalSchema,
  registrarNacimientoSchema,
  registrarSalidaSchema,
} from '@rancho/api-contracts'

import { kilosTextoSchema } from '../src/captura/kilos'

/**
 * Servidor falso para las pruebas unitarias de la captura manual (R-49).
 *
 * No es un mock de funciones: es un HTTP de verdad que valida los cuerpos con
 * los mismos esquemas Zod que usa RANCHO y guarda un recibo por `commandId`.
 * Así la prueba ejercita el camino real del cliente (cookie, JSON, reintento,
 * idempotencia) sin exigir la app construida ni una base de datos.
 */

const COOKIE = 'rancho_sesion=falsa'
const sesionSchema = crearRegistrarSesionSchema(kilosTextoSchema)

type Recibo = {
  readonly huella: string
  readonly estado: number
  readonly cuerpo: unknown
}

type AnimalFalso = {
  activo: boolean
  version: number
}

type FilaFalsa = {
  readonly animalId: string
  readonly resultado: 'pesado' | 'hueco'
  readonly kilos: string | null
  readonly calidad: string | null
}

type Estado = {
  readonly animales: Map<string, AnimalFalso>
  readonly marcas: Set<string>
  readonly sesiones: Map<string, readonly FilaFalsa[]>
  readonly comandos: Map<string, Recibo>
  nacimientos: number
}

export type ResumenFalso = {
  readonly animales: number
  readonly activos: number
  readonly marcas: number
  readonly nacimientos: number
  readonly sesiones: number
  readonly filasPesadas: number
  readonly huecos: number
  readonly filas: readonly FilaFalsa[]
}

export type ServidorFalso = {
  readonly url: string
  resumen(): ResumenFalso
  cerrar(): Promise<void>
}

export async function levantarServidorFalso(): Promise<ServidorFalso> {
  const estado: Estado = {
    animales: new Map(),
    marcas: new Set(),
    sesiones: new Map(),
    comandos: new Map(),
    nacimientos: 0,
  }

  const servidor = createServer((peticion, respuesta) => {
    void atender(peticion, respuesta, estado).catch((error: unknown) => {
      responder(respuesta, 500, { codigo: 'falla_del_servidor_falso' })
      console.error(error)
    })
  })

  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  const direccion = servidor.address() as AddressInfo | null
  if (direccion === null) {
    throw new Error('El servidor falso no tiene dirección.')
  }

  return {
    url: `http://127.0.0.1:${String(direccion.port)}`,
    resumen: () => resumir(estado),
    cerrar: () => cerrar(servidor),
  }
}

async function atender(
  peticion: IncomingMessage,
  respuesta: ServerResponse,
  estado: Estado,
): Promise<void> {
  const url = new URL(peticion.url ?? '/', 'http://127.0.0.1')
  const ruta = url.pathname
  const metodo = peticion.method ?? 'GET'

  if (metodo === 'POST' && ruta === '/api/session') {
    const cuerpo = await leerCuerpo(peticion)
    if (!iniciarSesionSchema.safeParse(cuerpo).success) {
      responder(respuesta, 400, { codigo: 'cuerpo_invalido' })
      return
    }
    respuesta.setHeader('set-cookie', `${COOKIE}; HttpOnly; Path=/`)
    responder(respuesta, 200, {
      cuentaId: randomUUID(),
      rol: 'owner',
      ranchId: randomUUID(),
    })
    return
  }

  if (metodo === 'DELETE' && ruta === '/api/session') {
    responder(respuesta, 204, null)
    return
  }

  if (!tieneSesion(peticion)) {
    responder(respuesta, 401, { codigo: 'no_autenticado' })
    return
  }

  if (metodo !== 'POST') {
    responder(respuesta, 405, { codigo: 'metodo_no_permitido' })
    return
  }

  const cuerpo = await leerCuerpo(peticion)

  if (ruta === '/api/animals') {
    await alta(cuerpo, respuesta, estado)
    return
  }
  if (ruta === '/api/births') {
    await nacimiento(cuerpo, respuesta, estado)
    return
  }
  if (ruta === '/api/weighing-sessions') {
    await sesionDePesaje(cuerpo, respuesta, estado)
    return
  }

  const marca = /^\/api\/animals\/([^/]+)\/marks$/.exec(ruta)
  if (marca !== null) {
    await agregarMarca(cuerpo, respuesta, estado, marca[1] ?? '')
    return
  }

  const salida = /^\/api\/animals\/([^/]+)\/exit$/.exec(ruta)
  if (salida !== null) {
    await salidaDe(cuerpo, respuesta, estado, salida[1] ?? '')
    return
  }

  responder(respuesta, 404, { codigo: 'no_encontrado' })
}

async function alta(
  cuerpo: unknown,
  respuesta: ServerResponse,
  estado: Estado,
): Promise<void> {
  const lectura = registrarAnimalSchema.safeParse(cuerpo)
  if (!lectura.success) {
    responder(respuesta, 400, { codigo: 'cuerpo_invalido' })
    return
  }

  const previo = revisarRecibo(estado, lectura.data.commandId, cuerpo)
  if (previo !== null) {
    responder(respuesta, previo.estado, previo.cuerpo)
    return
  }

  if (estado.animales.has(lectura.data.id)) {
    responder(respuesta, 409, { codigo: 'animal_ya_existe' })
    return
  }

  estado.animales.set(lectura.data.id, { activo: true, version: 1 })
  guardarRecibo(estado, lectura.data.commandId, cuerpo, 201, { id: lectura.data.id })
  responder(respuesta, 201, { id: lectura.data.id })
}

async function nacimiento(
  cuerpo: unknown,
  respuesta: ServerResponse,
  estado: Estado,
): Promise<void> {
  const lectura = registrarNacimientoSchema.safeParse(cuerpo)
  if (!lectura.success) {
    responder(respuesta, 400, { codigo: 'cuerpo_invalido' })
    return
  }

  const previo = revisarRecibo(estado, lectura.data.commandId, cuerpo)
  if (previo !== null) {
    responder(respuesta, previo.estado, previo.cuerpo)
    return
  }

  const madre = lectura.data.madre.animalId
  if (madre === null || !estado.animales.has(madre)) {
    responder(respuesta, 422, { codigo: 'progenitor_ausente' })
    return
  }
  if (estado.animales.has(lectura.data.id)) {
    responder(respuesta, 409, { codigo: 'animal_ya_existe' })
    return
  }

  estado.animales.set(lectura.data.id, { activo: true, version: 1 })
  estado.nacimientos += 1
  const marca = lectura.data.marca
  if (marca !== undefined) {
    estado.marcas.add(marca.marcaId)
  }

  guardarRecibo(estado, lectura.data.commandId, cuerpo, 201, { id: lectura.data.id })
  responder(respuesta, 201, { id: lectura.data.id })
}

async function agregarMarca(
  cuerpo: unknown,
  respuesta: ServerResponse,
  estado: Estado,
  animalId: string,
): Promise<void> {
  const lectura = agregarMarcaSchema.safeParse(cuerpo)
  if (!lectura.success) {
    responder(respuesta, 400, { codigo: 'cuerpo_invalido' })
    return
  }

  const previo = revisarRecibo(estado, lectura.data.commandId, cuerpo)
  if (previo !== null) {
    responder(respuesta, previo.estado, previo.cuerpo)
    return
  }

  if (!estado.animales.has(animalId)) {
    responder(respuesta, 404, { codigo: 'no_encontrado' })
    return
  }
  if (estado.marcas.has(lectura.data.marcaId)) {
    responder(respuesta, 409, { codigo: 'marca_ya_existe' })
    return
  }

  estado.marcas.add(lectura.data.marcaId)
  guardarRecibo(estado, lectura.data.commandId, cuerpo, 201, { id: lectura.data.marcaId })
  responder(respuesta, 201, { id: lectura.data.marcaId })
}

async function salidaDe(
  cuerpo: unknown,
  respuesta: ServerResponse,
  estado: Estado,
  animalId: string,
): Promise<void> {
  const lectura = registrarSalidaSchema.safeParse(cuerpo)
  if (!lectura.success) {
    responder(respuesta, 400, { codigo: 'cuerpo_invalido' })
    return
  }

  const previo = revisarRecibo(estado, lectura.data.commandId, cuerpo)
  if (previo !== null) {
    responder(respuesta, previo.estado, previo.cuerpo)
    return
  }

  const animal = estado.animales.get(animalId)
  if (animal === undefined) {
    responder(respuesta, 404, { codigo: 'no_encontrado' })
    return
  }
  if (animal.version !== lectura.data.version) {
    responder(respuesta, 409, { codigo: 'version_conflict' })
    return
  }

  animal.activo = false
  guardarRecibo(estado, lectura.data.commandId, cuerpo, 200, { id: animalId })
  responder(respuesta, 200, { id: animalId })
}

async function sesionDePesaje(
  cuerpo: unknown,
  respuesta: ServerResponse,
  estado: Estado,
): Promise<void> {
  const lectura = sesionSchema.safeParse(cuerpo)
  if (!lectura.success) {
    responder(respuesta, 400, { codigo: 'cuerpo_invalido' })
    return
  }

  const previo = revisarRecibo(estado, lectura.data.commandId, cuerpo)
  if (previo !== null) {
    responder(respuesta, previo.estado, previo.cuerpo)
    return
  }

  const ids = new Set<string>()
  const filas = new Set<string>()
  for (const fila of lectura.data.filas) {
    if (filas.has(fila.id)) {
      responder(respuesta, 422, { codigo: 'fila_repetida' })
      return
    }
    filas.add(fila.id)
    if (ids.has(fila.animalId)) {
      responder(respuesta, 422, { codigo: 'animal_repetido' })
      return
    }
    ids.add(fila.animalId)

    const animal = estado.animales.get(fila.animalId)
    if (animal === undefined) {
      responder(respuesta, 422, { codigo: 'animal_ausente' })
      return
    }
    if (!animal.activo) {
      responder(respuesta, 422, { codigo: 'animal_inactivo' })
      return
    }
  }

  if (estado.sesiones.has(lectura.data.id)) {
    responder(respuesta, 409, { codigo: 'sesion_ya_existe' })
    return
  }

  const guardadas: FilaFalsa[] = lectura.data.filas.map((fila) =>
    fila.resultado === 'hueco'
      ? {
          animalId: fila.animalId,
          resultado: 'hueco',
          kilos: null,
          calidad: null,
        }
      : {
          animalId: fila.animalId,
          resultado: 'pesado',
          kilos: fila.kilos,
          calidad: fila.calidad,
        },
  )
  estado.sesiones.set(lectura.data.id, guardadas)

  guardarRecibo(estado, lectura.data.commandId, cuerpo, 201, { id: lectura.data.id })
  responder(respuesta, 201, { id: lectura.data.id })
}

function revisarRecibo(estado: Estado, commandId: string, cuerpo: unknown): Recibo | null {
  const previo = estado.comandos.get(commandId)
  if (previo === undefined) {
    return null
  }
  if (previo.huella !== JSON.stringify(cuerpo)) {
    return { huella: '', estado: 409, cuerpo: { codigo: 'idempotency_mismatch' } }
  }
  return previo
}

function guardarRecibo(
  estado: Estado,
  commandId: string,
  cuerpo: unknown,
  estadoHttp: number,
  respuesta: unknown,
): void {
  estado.comandos.set(commandId, {
    huella: JSON.stringify(cuerpo),
    estado: estadoHttp,
    cuerpo: respuesta,
  })
}

function tieneSesion(peticion: IncomingMessage): boolean {
  const cabecera = peticion.headers.cookie
  return typeof cabecera === 'string' && cabecera.includes(COOKIE)
}

async function leerCuerpo(peticion: IncomingMessage): Promise<unknown> {
  const partes: Buffer[] = []
  for await (const parte of peticion) {
    partes.push(typeof parte === 'string' ? Buffer.from(parte) : parte)
  }
  const texto = Buffer.concat(partes).toString('utf8')
  if (texto.trim() === '') {
    return null
  }
  try {
    return JSON.parse(texto) as unknown
  } catch {
    return null
  }
}

function responder(respuesta: ServerResponse, estado: number, cuerpo: unknown): void {
  respuesta.statusCode = estado
  if (cuerpo === null) {
    respuesta.end()
    return
  }
  respuesta.setHeader('content-type', 'application/json')
  respuesta.end(JSON.stringify(cuerpo))
}

function resumir(estado: Estado): ResumenFalso {
  const filas = [...estado.sesiones.values()].flat()
  return {
    animales: estado.animales.size,
    activos: [...estado.animales.values()].filter((animal) => animal.activo).length,
    marcas: estado.marcas.size,
    nacimientos: estado.nacimientos,
    sesiones: estado.sesiones.size,
    filasPesadas: filas.filter((fila) => fila.resultado === 'pesado').length,
    huecos: filas.filter((fila) => fila.resultado === 'hueco').length,
    filas,
  }
}

function cerrar(servidor: Server): Promise<void> {
  return new Promise((resolver, rechazar) => {
    servidor.close((error) => {
      if (error) {
        rechazar(error)
        return
      }
      resolver()
    })
  })
}
