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
  sexo: 'female' | 'male' | 'unknown'
  categoria: 'calf' | 'cow' | 'bull' | 'other' | 'unknown'
  marcas: { valor: string; desde: string | null }[]
  salida: { motivo: string; fecha: string } | null
}

type FilaFalsa = {
  readonly animalId: string
  readonly resultado: 'pesado' | 'hueco'
  readonly kilos: string | null
  readonly calidad: string | null
  readonly dia: string
}

type Estado = {
  readonly animales: Map<string, AnimalFalso>
  readonly marcas: Set<string>
  readonly sesiones: Map<string, readonly FilaFalsa[]>
  readonly comandos: Map<string, Recibo>
  readonly nacimientos: Map<string, string | null>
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
  /** Las fichas como las devuelve `/api/animals`: lo que lee el árbitro (R-50). */
  fichas(): readonly import('../src/arbitro/tipos').AnimalEnRancho[]
  /** Las filas pesadas como las devuelve la exportación (R-50). */
  pesos(): readonly import('../src/arbitro/tipos').PesoEnRancho[]
  /** Los nacimientos como los devuelve la exportación de eventos (R-50). */
  nacimientos(): readonly import('../src/arbitro/tipos').NacimientoEnRancho[]
  cerrar(): Promise<void>
}

export async function levantarServidorFalso(): Promise<ServidorFalso> {
  const estado: Estado = {
    animales: new Map(),
    marcas: new Set(),
    sesiones: new Map(),
    comandos: new Map(),
    nacimientos: new Map(),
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
    fichas: () => fichasDe(estado),
    pesos: () => pesosDe(estado),
    nacimientos: () => nacimientosDe(estado),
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

  if (metodo === 'GET') {
    atenderLectura(url, respuesta, estado)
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

  estado.animales.set(lectura.data.id, {
    activo: true,
    version: 1,
    sexo: lectura.data.sexo ?? 'unknown',
    categoria: lectura.data.categoria ?? 'unknown',
    marcas: [],
    salida: null,
  })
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

  estado.animales.set(lectura.data.id, {
    activo: true,
    version: 1,
    sexo: lectura.data.sexo ?? 'unknown',
    categoria: 'calf',
    marcas: [],
    salida: null,
  })
  estado.nacimientos.set(lectura.data.id, lectura.data.fechaNacimiento)
  const marca = lectura.data.marca
  if (marca !== undefined) {
    estado.marcas.add(marca.marcaId)
    // Como la API real: la marca del parto no anota desde cuándo se trae.
    estado.animales.get(lectura.data.id)?.marcas.push({ valor: marca.valor, desde: null })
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
  estado.animales.get(animalId)?.marcas.push({
    valor: lectura.data.valor,
    desde: lectura.data.desde ?? null,
  })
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
  animal.salida = { motivo: lectura.data.motivo, fecha: lectura.data.fecha }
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
          dia: lectura.data.fecha,
        }
      : {
          animalId: fila.animalId,
          resultado: 'pesado',
          kilos: fila.kilos,
          calidad: fila.calidad,
          dia: lectura.data.fecha,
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

/**
 * Las lecturas que el árbitro (R-50) usa: la lista y la ficha de animales y
 * las dos exportaciones. Devuelven lo mismo que la app en forma reducida.
 *
 * `GET /api/animals` sin filtro devuelve solo los activos; con
 * `?estado=salidas`, solo los que salieron, igual que la API real. Si no, un
 * animal vendido desaparecería y el árbitro lo contaría como faltante.
 */
function atenderLectura(url: URL, respuesta: ServerResponse, estado: Estado): void {
  const ruta = url.pathname

  if (ruta === '/api/animals') {
    const filtro = url.searchParams.get('estado')
    const todas = fichasDe(estado)
    const animales =
      filtro === 'salidas'
        ? todas.filter((animal) => !animal.activo)
        : todas.filter((animal) => animal.activo)
    responder(respuesta, 200, { animales })
    return
  }

  const ficha = /^\/api\/animals\/([^/]+)$/.exec(ruta)
  if (ficha !== null) {
    const id = decodeURIComponent(ficha[1] ?? '')
    const animal = fichasDe(estado).find((candidato) => candidato.id === id)
    if (animal === undefined) {
      responder(respuesta, 404, { codigo: 'no_encontrado' })
      return
    }
    responder(respuesta, 200, animal)
    return
  }

  if (ruta === '/api/exports/weights') {
    const filas = pesosDe(estado)
    const texto = [
      'Id del animal,Nombre o seña,SINIIGA,Día,Kilos,Calidad,Nota de la sesión,Corregido',
      ...filas.map(
        (fila) =>
          `${fila.animalId},,,"${fila.dia}","${fila.kilos}",${ETIQUETA_DE_CALIDAD[fila.calidad] ?? fila.calidad},,No`,
      ),
    ].join('\r\n')
    responderTexto(respuesta, 200, `\uFEFF${texto}\r\n`)
    return
  }

  if (ruta === '/api/exports/events') {
    const filas = nacimientosDe(estado)
    const texto = [
      ENCABEZADO_DE_EVENTOS.join(','),
      ...filas.map((fila) =>
        COLUMNAS_DE_EVENTOS.map((columna) => {
          switch (columna) {
            case 'Tipo':
              return 'Nacimiento'
            case 'Día':
              return fila.dia ?? ''
            case 'Id del animal':
              return fila.animalId
            default:
              return ''
          }
        })
          .map(citarComoCsv)
          .join(','),
      ),
    ].join('\r\n')
    responderTexto(respuesta, 200, `\uFEFF${texto}\r\n`)
    return
  }

  responder(respuesta, 404, { codigo: 'no_encontrado' })
}

/** Las 31 columnas de `/api/exports/events`, en su orden. */
const COLUMNAS_DE_EVENTOS = [
  'Tipo',
  'Día',
  'Precisión del día',
  'Nota del día',
  'Id del animal',
  'Animal',
  'Madre',
  'Id de la madre',
  'Certeza de la madre',
  'Nota de la madre',
  'Por qué la madre',
  'Padre',
  'Id del padre',
  'Certeza del padre',
  'Nota del padre',
  'Por qué el padre',
  'Motivo de la salida',
  'De qué murió',
  'Nota del motivo',
  'Qué fue',
  'Detalle',
  'Producto',
  'Se vio al animal',
  'Nota de si se vio',
  'Resultado',
  'Nota del resultado',
  'Potrero',
  'Nota del potrero',
  'Kilos',
  'Quién lo dijo',
  'Nota',
] as const

const ENCABEZADO_DE_EVENTOS: readonly string[] = COLUMNAS_DE_EVENTOS

/** Como la exportación real: entre comillas si el campo trae coma, comilla o salto. */
function citarComoCsv(valor: string): string {
  if (/[",\r\n]/.test(valor)) {
    return `"${valor.replaceAll('"', '""')}"`
  }
  return valor
}

const ETIQUETA_DE_CALIDAD: Readonly<Record<string, string>> = {
  measured: 'Medido en la báscula',
  observed: 'Visto, no medido',
  declared: 'Me lo dijeron',
}

/** La ficha como la lee el árbitro: sexo, categoría, salida y marcas. */
function fichasDe(estado: Estado): readonly import('../src/arbitro/tipos').AnimalEnRancho[] {
  return [...estado.animales.entries()].map(([id, animal]) => ({
    id,
    sexo: animal.sexo,
    categoria: animal.categoria,
    activo: animal.activo,
    salida: animal.salida,
    marcas: animal.marcas.map((marca) => ({
      tipo: 'siniiga',
      valor: marca.valor,
      desde: marca.desde,
      estado: 'active',
    })),
  }))
}

/** Los pesos como los lee el árbitro: una fila por renglón pesado. */
function pesosDe(estado: Estado): readonly import('../src/arbitro/tipos').PesoEnRancho[] {
  return [...estado.sesiones.values()]
    .flat()
    .filter((fila) => fila.resultado === 'pesado')
    .map((fila) => ({
      animalId: fila.animalId,
      dia: fila.dia,
      kilos: fila.kilos ?? '',
      calidad: fila.calidad ?? '',
    }))
}

function nacimientosDe(estado: Estado): readonly import('../src/arbitro/tipos').NacimientoEnRancho[] {
  return [...estado.nacimientos.entries()].map(([animalId, dia]) => ({ animalId, dia }))
}async function leerCuerpo(peticion: IncomingMessage): Promise<unknown> {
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

function responderTexto(respuesta: ServerResponse, estado: number, cuerpo: string): void {
  respuesta.statusCode = estado
  respuesta.setHeader('content-type', 'text/csv; charset=utf-8')
  respuesta.end(cuerpo)
}

function resumir(estado: Estado): ResumenFalso {
  const filas = [...estado.sesiones.values()].flat()
  return {
    animales: estado.animales.size,
    activos: [...estado.animales.values()].filter((animal) => animal.activo).length,
    marcas: estado.marcas.size,
    nacimientos: estado.nacimientos.size,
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
