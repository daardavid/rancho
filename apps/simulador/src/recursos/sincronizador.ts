import { createHash } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, relative, sep } from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { ReadableStream as ReadableStreamWeb } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'

import { DescargaError, HuellaInvalidaError, RecursosInvalidosError } from './errores.ts'
import {
  cargarListaRecursos,
  type ListaRecursos,
  type Recurso,
} from './esquema.ts'
import {
  entradaDeManifiesto,
  guardarManifiesto,
  leerManifiesto,
  NOMBRE_LICENCIA,
  NOMBRE_MANIFIESTO,
  registrarEnManifiesto,
  type Manifiesto,
} from './manifiesto.ts'
import { ARCHIVO_RECURSOS, resolverRaizRecursos, type Entorno } from './rutas.ts'
import { esZipEnDisco, extraerZipSiHaceFalta } from './zip.ts'

/**
 * Baja lo que falte de `recursos.json` a
 * `<RANCHO_RECURSOS>/<tipo>/<id>-<versión>/`, verifica la huella SHA-256,
 * guarda la licencia junto al recurso y actualiza `manifiesto.json`.
 *
 * Lo que ya está con la huella correcta no se vuelve a bajar. Un archivo con
 * huella distinta falla sin dejar el archivo a medias: se escribe en un
 * `.parte` y solo se renombra después de verificar. Un zip se extrae dentro de
 * la carpeta del recurso, nunca fuera.
 */

export type OpcionesSincronizacion = {
  /** La usan las pruebas para leer una lista temporal. */
  readonly archivoRecursos?: string | undefined
  /** La usan las pruebas para escribir en una carpeta temporal. */
  readonly raizRecursos?: string | undefined
  /** Si no se pasa `raizRecursos`, se resuelve desde aquí. */
  readonly entorno?: Entorno | undefined
  /** La usan las pruebas para fijar la fecha del manifiesto. */
  readonly ahora?: (() => Date) | undefined
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
}

export type FalloRecurso = {
  readonly id: string
  readonly mensaje: string
}

export type ResumenRecursos = {
  readonly raiz: string
  readonly descargados: readonly string[]
  readonly reutilizados: readonly string[]
  readonly pendientes: readonly string[]
  readonly fallidos: readonly FalloRecurso[]
  readonly manifiesto: Manifiesto
}

export type ResultadoFijacion = {
  readonly id: string
  readonly url: string
  readonly huellaAnterior: string | null
  readonly huella: string
  /** `true` si la huella cambió respecto de la que tenía `recursos.json`. */
  readonly cambio: boolean
}

type Contexto = {
  readonly anunciar: (linea: string) => void
  readonly avisar: (linea: string) => void
  readonly ahora: () => Date
  readonly archivoRecursos: string
  readonly lista: ListaRecursos
  readonly raiz: string
  readonly archivoManifiesto: string
  readonly manifiesto: Manifiesto
}

function abrirContexto(opciones: OpcionesSincronizacion): Contexto {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))
  const ahora = opciones.ahora ?? (() => new Date())
  const archivoRecursos = opciones.archivoRecursos ?? ARCHIVO_RECURSOS
  const lista = cargarListaRecursos(archivoRecursos)
  const raiz = opciones.raizRecursos ?? resolverRaizRecursos(opciones.entorno)
  mkdirSync(raiz, { recursive: true })

  const archivoManifiesto = join(raiz, NOMBRE_MANIFIESTO)
  const manifiesto = leerManifiesto(archivoManifiesto)
  return {
    anunciar,
    avisar,
    ahora,
    archivoRecursos,
    lista,
    raiz,
    archivoManifiesto,
    manifiesto,
  }
}

export async function sincronizarRecursos(
  opciones: OpcionesSincronizacion = {},
): Promise<ResumenRecursos> {
  const contexto = abrirContexto(opciones)
  const { anunciar, avisar, ahora, raiz } = contexto

  const descargados: string[] = []
  const reutilizados: string[] = []
  const pendientes: string[] = []
  const fallidos: FalloRecurso[] = []

  anunciar(`Recursos en ${raiz}.`)

  for (const recurso of contexto.lista.recursos) {
    if (recurso.url === null || recurso.huella === null) {
      pendientes.push(recurso.id)
      avisar(mensajeDePendiente(recurso))
      continue
    }

    const { url, huella } = recurso
    const directorio = join(raiz, recurso.tipo, `${recurso.id}-${recurso.version}`)
    const destino = join(directorio, nombreDeArchivo(url, recurso.id))
    const temporal = `${destino}.parte`
    const fecha = ahora().toISOString()

    try {
      const yaEstaba = await huellaExistente(destino)
      if (yaEstaba === huella.toLowerCase()) {
        const previa = entradaDeManifiesto(contexto.manifiesto, recurso.id)
        const descargadoEn =
          previa !== undefined && previa.huella === yaEstaba
            ? previa.descargadoEn
            : fecha
        extraerZipSiCorresponde(destino, directorio, yaEstaba)
        registrarInstalacion(contexto, recurso, url, destino, yaEstaba, descargadoEn)
        escribirLicencia(directorio, recurso, url, descargadoEn)
        reutilizados.push(recurso.id)
        anunciar(
          `Ya estaba «${recurso.id}» ${recurso.version} con la huella correcta; ` +
            'no se vuelve a bajar.',
        )
        continue
      }

      mkdirSync(directorio, { recursive: true })
      const descargada = await descargar(url, temporal)
      if (descargada !== huella.toLowerCase()) {
        rmSync(temporal, { force: true })
        throw new HuellaInvalidaError(
          `La huella de «${recurso.id}» no coincide: esperada ${huella.toLowerCase()}, ` +
            `recibida ${descargada}. No se guardó el archivo.`,
        )
      }

      extraerZipSiCorresponde(temporal, directorio, descargada)
      rmSync(destino, { force: true })
      renameSync(temporal, destino)
      registrarInstalacion(contexto, recurso, url, destino, descargada, fecha)
      escribirLicencia(directorio, recurso, url, fecha)
      descargados.push(recurso.id)
      anunciar(
        `Bajado «${recurso.id}» ${recurso.version} ` +
          `(${statSync(destino).size} bytes) en ${destino}.`,
      )
    } catch (error) {
      const mensaje = mensajeDeError(error)
      rmSync(temporal, { force: true })
      fallidos.push({ id: recurso.id, mensaje })
      avisar(`Error en «${recurso.id}»: ${mensaje}`)
    }
  }

  return { raiz, descargados, reutilizados, pendientes, fallidos, manifiesto: contexto.manifiesto }
}

/**
 * Baja la URL que David ya puso en `recursos.json`, calcula su huella SHA-256,
 * deja el recurso instalado y escribe la huella en la lista. Es el único paso
 * manual que queda: pegar la URL directa y correr esto.
 */
export async function fijarHuellaRecurso(
  id: string,
  opciones: OpcionesSincronizacion = {},
): Promise<ResultadoFijacion> {
  const contexto = abrirContexto(opciones)
  const { anunciar, ahora, raiz } = contexto
  const recurso = contexto.lista.recursos.find((candidato) => candidato.id === id)
  if (recurso === undefined) {
    throw new RecursosInvalidosError(
      `No existe el recurso «${id}» en ${contexto.archivoRecursos}.`,
    )
  }
  if (recurso.url === null) {
    throw new RecursosInvalidosError(
      `El recurso «${id}» todavía no tiene URL. Pega la URL directa en ` +
        `${contexto.archivoRecursos} y vuelve a correr --fijar.`,
    )
  }

  const url = recurso.url
  const directorio = join(raiz, recurso.tipo, `${recurso.id}-${recurso.version}`)
  const destino = join(directorio, nombreDeArchivo(url, recurso.id))
  const temporal = `${destino}.parte`
  mkdirSync(directorio, { recursive: true })

  anunciar(`Bajando «${recurso.id}» desde ${url} para fijar su huella…`)
  try {
    const huella = await descargar(url, temporal)
    extraerZipSiCorresponde(temporal, directorio, huella)
    rmSync(destino, { force: true })
    renameSync(temporal, destino)

    const fecha = ahora().toISOString()
    registrarInstalacion(contexto, recurso, url, destino, huella, fecha)
    escribirLicencia(directorio, recurso, url, fecha)

    const huellaAnterior = recurso.huella?.toLowerCase() ?? null
    actualizarHuellaEnArchivo(contexto.archivoRecursos, recurso.id, huella)
    anunciar(
      `Guardado «${recurso.id}» ${recurso.version} ` +
        `(${statSync(destino).size} bytes) en ${destino}.`,
    )
    return {
      id: recurso.id,
      url,
      huellaAnterior,
      huella,
      cambio: huellaAnterior !== huella,
    }
  } catch (error) {
    rmSync(temporal, { force: true })
    throw error
  }
}

/** Lista validada, para pruebas o herramientas que solo quieren leerla. */
export function leerRecursos(archivo = ARCHIVO_RECURSOS): ListaRecursos {
  return cargarListaRecursos(archivo)
}

function registrarInstalacion(
  contexto: Contexto,
  recurso: Recurso,
  url: string,
  destino: string,
  huella: string,
  descargadoEn: string,
): void {
  registrarEnManifiesto(contexto.manifiesto, {
    id: recurso.id,
    tipo: recurso.tipo,
    version: recurso.version,
    url,
    licencia: recurso.licencia,
    archivo: relative(contexto.raiz, destino).split(sep).join('/'),
    bytes: statSync(destino).size,
    huella,
    descargadoEn,
  })
  guardarManifiesto(contexto.archivoManifiesto, contexto.manifiesto)
}

/** Extrae el zip si el archivo bajado lo es. Un archivo normal no se toca. */
function extraerZipSiCorresponde(
  archivo: string,
  directorio: string,
  huella: string,
): void {
  if (esZipEnDisco(archivo)) {
    extraerZipSiHaceFalta(archivo, directorio, huella)
  }
}

function mensajeDePendiente(recurso: Recurso): string {
  if (recurso.url === null) {
    return (
      `Pendiente «${recurso.id}»: falta que David ponga la URL directa en ` +
      'recursos.json.' +
      `${recurso.nota !== undefined ? ` — ${recurso.nota}` : ''}`
    )
  }
  return (
    `Pendiente «${recurso.id}»: todavía no tiene huella. ` +
    `Corre npm run sim:recursos -- --fijar ${recurso.id}.`
  )
}

/**
 * Escribe la huella en `recursos.json` conservando el resto del archivo tal
 * como estaba (otros campos y el orden de los recursos).
 */
function actualizarHuellaEnArchivo(archivo: string, id: string, huella: string): void {
  let datos: unknown
  try {
    datos = JSON.parse(readFileSync(archivo, 'utf8'))
  } catch (error) {
    throw new RecursosInvalidosError(
      `No se pudo leer «${archivo}» para escribir la huella: ${mensajeDeError(error)}.`,
    )
  }
  if (typeof datos !== 'object' || datos === null) {
    throw new RecursosInvalidosError(
      `«${archivo}» no tiene la forma de una lista de recursos.`,
    )
  }
  const recursos = (datos as { recursos?: unknown }).recursos
  if (!Array.isArray(recursos)) {
    throw new RecursosInvalidosError(
      `«${archivo}» no tiene la lista de recursos que se esperaba.`,
    )
  }
  const recurso = (recursos as readonly unknown[]).find(
    (candidato): candidato is Record<string, unknown> =>
      typeof candidato === 'object' &&
      candidato !== null &&
      (candidato as { id?: unknown }).id === id,
  )
  if (recurso === undefined) {
    throw new RecursosInvalidosError(
      `No se encontró «${id}» en «${archivo}» al escribir la huella.`,
    )
  }
  recurso.huella = huella

  const temporal = `${archivo}.parte`
  writeFileSync(temporal, `${JSON.stringify(datos, null, 2)}\n`, 'utf8')
  rmSync(archivo, { force: true })
  renameSync(temporal, archivo)
}

async function descargar(url: string, temporal: string): Promise<string> {
  let respuesta: Response
  try {
    respuesta = await fetch(url, {
      signal: AbortSignal.timeout(600_000),
    })
  } catch (error) {
    throw new DescargaError(`No se pudo conectar a ${url}: ${mensajeDeError(error)}`)
  }
  if (!respuesta.ok || respuesta.body === null) {
    throw new DescargaError(
      `La descarga de ${url} respondió ${respuesta.status} ${respuesta.statusText}.`,
    )
  }

  const hash = createHash('sha256')
  // La huella se calcula al vuelo sin alterar el archivo: un `Hash` suelto en
  // el pipeline escribiría el digest en lugar del contenido.
  const medidor = new Transform({
    transform(trozo: Buffer, _codificacion, siguiente) {
      hash.update(trozo)
      siguiente(null, trozo)
    },
  })
  try {
    await pipeline(
      Readable.fromWeb(respuesta.body as unknown as ReadableStreamWeb),
      medidor,
      createWriteStream(temporal),
    )
  } catch (error) {
    rmSync(temporal, { force: true })
    throw new DescargaError(`Falló la descarga de ${url}: ${mensajeDeError(error)}`)
  }
  return hash.digest('hex')
}

async function huellaDeArchivo(archivo: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(archivo), hash)
  return hash.digest('hex')
}

async function huellaExistente(archivo: string): Promise<string | null> {
  if (!existsSync(archivo)) {
    return null
  }
  try {
    return await huellaDeArchivo(archivo)
  } catch {
    return null
  }
}

/** Nombre del archivo dentro de la carpeta del recurso, sacado de la URL. */
function nombreDeArchivo(url: string, id: string): string {
  let candidato = ''
  try {
    const partes = new URL(url).pathname.split('/').filter((parte) => parte !== '')
    candidato = decodeURIComponent(partes.at(-1) ?? '')
  } catch {
    candidato = ''
  }
  const limpio = candidato.replace(/[^A-Za-z0-9._-]/g, '_')
  if (limpio.length === 0 || limpio === '.' || limpio === '..') {
    return `${id}.bin`
  }
  return limpio
}

/** Deja la licencia declarada junto al recurso. */
function escribirLicencia(
  directorio: string,
  recurso: Recurso,
  url: string,
  descargadoEn: string,
): void {
  const lineas = [
    `Recurso: ${recurso.id} (versión ${recurso.version})`,
    `Licencia: ${recurso.licencia}`,
    `Origen: ${url}`,
    ...(recurso.pagina !== undefined ? [`Página: ${recurso.pagina}`] : []),
    `Descargado: ${descargadoEn}`,
    '',
  ]
  writeFileSync(join(directorio, NOMBRE_LICENCIA), lineas.join('\n'), 'utf8')
}

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
