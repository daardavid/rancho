import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'

import type { Plugin, ViteDevServer } from 'vite'

import { RAIZ_SALIDA, DIRECTORIO_ESCENARIOS } from '../rutas.ts'
import { NOMBRE_ESCENARIO_RESUELTO, NOMBRE_VERDAD } from '../corrida.ts'
import { NOMBRE_MANIFIESTO } from '../recursos/manifiesto.ts'
import { resolverRaizRecursos } from '../recursos/rutas.ts'
import { PATRON_ID_ESCENARIO } from '../escenario/esquema.ts'

/**
 * Servidor de datos de la vista 3D (R-51).
 *
 * La vista corre en el navegador y no puede leer el disco. Este plugin de Vite,
 * que solo existe en `npm run dev:sim` y en la vista previa local, expone dos
 * cosas y nada más:
 *
 * - Las corridas que `npm run sim` ya escribió en `.datos/simulador/`.
 * - Los recursos de `RANCHO_RECURSOS` (o `.datos/recursos/`), si están.
 *
 * Nunca lee la base de Neon, nunca escribe y no pide red: si una corrida o un
 * recurso no está, responde 404 y la vista se arma sin él.
 */

const TIPOS_MIME: Readonly<Record<string, string>> = {
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.hdr': 'image/vnd.radiance',
  '.exr': 'image/x-exr',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
}

export interface OpcionesServidorVista {
  /** La usan las pruebas para leer corridas de una carpeta temporal. */
  readonly raizCorridas?: string | undefined
  /** La usan las pruebas para leer escenarios de una carpeta temporal. */
  readonly directorioEscenarios?: string | undefined
  /** La usan las pruebas para leer recursos de una carpeta temporal. */
  readonly raizRecursos?: string | undefined
}

export interface CorridaDisponible {
  readonly id: string
  readonly escenario: string
  /** `true` si ya tiene `verdad.jsonl`; sin ella solo se puede ver el rancho. */
  readonly completa: boolean
}

/**
 * Las corridas que hay en `.datos/simulador/`, en orden alfabético.
 *
 * Una corrida sin `verdad.jsonl` se reporta como incompleta: la vista la lista,
 * pero avisa que hay que correr `npm run sim` antes de reproducirla.
 */
export function listarCorridas(raizCorridas = RAIZ_SALIDA): CorridaDisponible[] {
  if (!existsSync(raizCorridas)) {
    return []
  }
  const corridas: CorridaDisponible[] = []
  for (const nombre of readdirSync(raizCorridas).sort()) {
    const directorio = join(raizCorridas, nombre)
    if (!esDirectorio(directorio)) {
      continue
    }
    const archivoEscenario = join(directorio, NOMBRE_ESCENARIO_RESUELTO)
    if (!existsSync(archivoEscenario)) {
      continue
    }
    let id = nombre
    try {
      const datos = JSON.parse(readFileSync(archivoEscenario, 'utf8')) as { id?: unknown }
      if (typeof datos.id === 'string' && datos.id.length > 0) {
        id = datos.id
      }
    } catch {
      continue
    }
    corridas.push({
      id: nombre,
      escenario: id,
      completa: existsSync(join(directorio, NOMBRE_VERDAD)),
    })
  }
  return corridas
}

/** Los escenarios versionados, por si todavía no hay ninguna corrida corrida. */
export function listarEscenariosDeVista(directorio = DIRECTORIO_ESCENARIOS): string[] {
  if (!existsSync(directorio)) {
    return []
  }
  return readdirSync(directorio)
    .filter((nombre) => nombre.endsWith('.json'))
    .map((nombre) => nombre.slice(0, -'.json'.length))
    .filter((id) => PATRON_ID_ESCENARIO.test(id))
    .sort()
}

/** Los archivos de un recurso, relativos a su carpeta y con `/`. */
export function listarArchivosRecurso(directorio: string, base = directorio): string[] {
  if (!existsSync(directorio)) {
    return []
  }
  const archivos: string[] = []
  for (const nombre of readdirSync(directorio)) {
    const ruta = join(directorio, nombre)
    if (esDirectorio(ruta)) {
      archivos.push(...listarArchivosRecurso(ruta, base))
    } else {
      archivos.push(ruta.slice(base.length + 1).split(sep).join('/'))
    }
  }
  return archivos.sort()
}

/**
 * Manifiesto resumido para el navegador: qué recursos hay y qué archivos trae
 * cada uno. No incluye rutas absolutas del disco.
 */
export interface RecursosParaVista {
  readonly raiz: string
  readonly recursos: readonly {
    readonly id: string
    readonly tipo: string
    readonly version: string
    readonly licencia: string
    readonly archivos: readonly string[]
  }[]
}

export function describirRecursos(raiz = resolverRaizRecursos()): RecursosParaVista {
  const recursos: RecursosParaVista['recursos'][number][] = []
  const archivoManifiesto = join(raiz, NOMBRE_MANIFIESTO)
  let entradas: unknown = []
  try {
    if (existsSync(archivoManifiesto)) {
      const datos = JSON.parse(readFileSync(archivoManifiesto, 'utf8')) as {
        recursos?: unknown
      }
      if (Array.isArray(datos.recursos)) {
        entradas = datos.recursos
      }
    }
  } catch {
    entradas = []
  }

  for (const entrada of entradas as readonly Record<string, unknown>[]) {
    if (
      typeof entrada.id !== 'string' ||
      typeof entrada.tipo !== 'string' ||
      typeof entrada.version !== 'string'
    ) {
      continue
    }
    const directorio = join(raiz, entrada.tipo, `${entrada.id}-${entrada.version}`)
    if (!esDirectorio(directorio)) {
      continue
    }
    recursos.push({
      id: entrada.id,
      tipo: entrada.tipo,
      version: entrada.version,
      licencia: typeof entrada.licencia === 'string' ? entrada.licencia : 'desconocida',
      archivos: listarArchivosRecurso(directorio),
    })
  }

  return { raiz: '', recursos }
}

function esDirectorio(ruta: string): boolean {
  try {
    return statSync(ruta).isDirectory()
  } catch {
    return false
  }
}

/** Resuelve una ruta pedida por el navegador sin salirse de la carpeta base. */
function resolverDentro(base: string, pedida: string): string | null {
  const limpia = normalize(decodeURIComponent(pedida)).replace(/^([/\\])+/, '')
  if (limpia.split(/[/\\]/).includes('..')) {
    return null
  }
  const ruta = resolve(base, limpia)
  const prefijo = resolve(base) + sep
  if (ruta !== resolve(base) && !ruta.startsWith(prefijo)) {
    return null
  }
  return ruta
}

function responderJson(res: import('node:http').ServerResponse, datos: unknown): void {
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(datos))
}

function responderArchivo(
  res: import('node:http').ServerResponse,
  archivo: string,
): boolean {
  if (!existsSync(archivo) || esDirectorio(archivo)) {
    return false
  }
  res.statusCode = 200
  res.setHeader(
    'Content-Type',
    TIPOS_MIME[extname(archivo).toLowerCase()] ?? 'application/octet-stream',
  )
  res.setHeader('Cache-Control', 'no-store')
  res.end(readFileSync(archivo))
  return true
}

function noEncontrado(res: import('node:http').ServerResponse, mensaje: string): void {
  res.statusCode = 404
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify({ error: mensaje }))
}

/**
 * Plugin de Vite con los datos de la vista.
 *
 * Las rutas son deliberadamente chicas:
 * - `GET /api/vista/corridas` lista las corridas.
 * - `GET /api/vista/escenarios` lista los escenarios versionados.
 * - `GET /api/vista/corrida/<id>/escenario` y `/verdad` leen una corrida.
 * - `GET /api/vista/recursos` lista los recursos descargados.
 * - `GET /recursos/...` sirve los archivos de `RANCHO_RECURSOS`.
 */
export function pluginDatosVista(opciones: OpcionesServidorVista = {}): Plugin {
  return {
    name: 'rancho-datos-vista',
    configureServer(servidor: ViteDevServer) {
      servidor.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const ruta = url.pathname

        if (ruta === '/api/vista/corridas') {
          responderJson(res, {
            corridas: listarCorridas(opciones.raizCorridas ?? RAIZ_SALIDA),
          })
          return
        }

        if (ruta === '/api/vista/escenarios') {
          responderJson(res, {
            escenarios: listarEscenariosDeVista(
              opciones.directorioEscenarios ?? DIRECTORIO_ESCENARIOS,
            ),
          })
          return
        }

        if (ruta === '/api/vista/recursos') {
          responderJson(
            res,
            describirRecursos(opciones.raizRecursos ?? resolverRaizRecursos()),
          )
          return
        }

        const corrida = /^\/api\/vista\/corrida\/([^/]+)\/(escenario|verdad)$/.exec(ruta)
        if (corrida !== null) {
          const id = corrida[1] ?? ''
          const tipo = corrida[2]
          if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
            noEncontrado(res, `Corrida inválida: «${id}».`)
            return
          }
          const raiz = opciones.raizCorridas ?? RAIZ_SALIDA
          const directorio = resolverDentro(raiz, id)
          if (directorio === null) {
            noEncontrado(res, `Corrida inválida: «${id}».`)
            return
          }
          const nombre = tipo === 'escenario' ? NOMBRE_ESCENARIO_RESUELTO : NOMBRE_VERDAD
          if (!responderArchivo(res, join(directorio, nombre))) {
            noEncontrado(
              res,
              tipo === 'verdad'
                ? `La corrida «${id}» todavía no tiene verdad. Corre npm run sim.`
                : `La corrida «${id}» no tiene escenario resuelto.`,
            )
          }
          return
        }

        if (ruta.startsWith('/recursos/')) {
          const raiz = opciones.raizRecursos ?? resolverRaizRecursos()
          const archivo = resolverDentro(raiz, ruta.slice('/recursos/'.length))
          if (archivo === null || !responderArchivo(res, archivo)) {
            noEncontrado(res, `No está el recurso «${ruta}».`)
          }
          return
        }

        next()
      })
    },
  }
}
