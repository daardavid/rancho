import { createHash } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, relative, sep } from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { ReadableStream as ReadableStreamWeb } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'

import { DescargaError, HuellaInvalidaError } from './errores'
import {
  cargarListaRecursos,
  type ListaRecursos,
  type Recurso,
} from './esquema'
import {
  entradaDeManifiesto,
  guardarManifiesto,
  leerManifiesto,
  NOMBRE_LICENCIA,
  NOMBRE_MANIFIESTO,
  registrarEnManifiesto,
  type Manifiesto,
} from './manifiesto'
import { ARCHIVO_RECURSOS, resolverRaizRecursos, type Entorno } from './rutas'

/**
 * Baja lo que falte de `recursos.json` a
 * `<RANCHO_RECURSOS>/<tipo>/<id>-<versión>/`, verifica la huella SHA-256,
 * guarda la licencia junto al recurso y actualiza `manifiesto.json`.
 *
 * Lo que ya está con la huella correcta no se vuelve a bajar. Un archivo con
 * huella distinta falla sin dejar el archivo a medias: se escribe en un
 * `.parte` y solo se renombra después de verificar.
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

export async function sincronizarRecursos(
  opciones: OpcionesSincronizacion = {},
): Promise<ResumenRecursos> {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))
  const ahora = opciones.ahora ?? (() => new Date())

  const lista = cargarListaRecursos(opciones.archivoRecursos ?? ARCHIVO_RECURSOS)
  const raiz = opciones.raizRecursos ?? resolverRaizRecursos(opciones.entorno)
  mkdirSync(raiz, { recursive: true })

  const archivoManifiesto = join(raiz, NOMBRE_MANIFIESTO)
  const manifiesto = leerManifiesto(archivoManifiesto)

  const descargados: string[] = []
  const reutilizados: string[] = []
  const pendientes: string[] = []
  const fallidos: FalloRecurso[] = []

  const registrarYGuardar = (
    recurso: Recurso,
    url: string,
    destino: string,
    huella: string,
    descargadoEn: string,
  ): void => {
    registrarEnManifiesto(manifiesto, {
      id: recurso.id,
      tipo: recurso.tipo,
      version: recurso.version,
      url,
      licencia: recurso.licencia,
      archivo: relative(raiz, destino).split(sep).join('/'),
      bytes: statSync(destino).size,
      huella,
      descargadoEn,
    })
    guardarManifiesto(archivoManifiesto, manifiesto)
  }

  anunciar(`Recursos en ${raiz}.`)

  for (const recurso of lista.recursos) {
    if (recurso.url === null || recurso.huella === null) {
      pendientes.push(recurso.id)
      avisar(
        `Pendiente «${recurso.id}»: todavía no tiene URL y huella para bajar` +
          `${recurso.nota !== undefined ? ` — ${recurso.nota}` : '.'}`,
      )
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
        const previa = entradaDeManifiesto(manifiesto, recurso.id)
        const descargadoEn =
          previa !== undefined && previa.huella === yaEstaba
            ? previa.descargadoEn
            : fecha
        registrarYGuardar(recurso, url, destino, yaEstaba, descargadoEn)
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

      rmSync(destino, { force: true })
      renameSync(temporal, destino)
      registrarYGuardar(recurso, url, destino, descargada, fecha)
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

  return { raiz, descargados, reutilizados, pendientes, fallidos, manifiesto }
}

/** Lista validada, para pruebas o herramientas que solo quieren leerla. */
export function leerRecursos(archivo = ARCHIVO_RECURSOS): ListaRecursos {
  return cargarListaRecursos(archivo)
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
