import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

import { unzipSync } from 'fflate'

import { ExtraccionError } from './errores.ts'

/**
 * Extracción de zips de recursos ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 *
 * Muchos recursos gratis vienen en zip. Se extraen al bajarlos para que la vista
 * encuentre los `.glb`, `.gltf`, `.fbx` u `.obj` de adentro.
 *
 * Seguridad: ninguna entrada puede salir de la carpeta del recurso. Primero se
 * revisan todas las rutas y solo después se escribe; un zip con `../` se rechaza
 * completo y no deja nada fuera.
 */

/** Marca que evita volver a extraer el mismo zip en cada corrida. */
export const NOMBRE_MARCA_EXTRACCION = '.zip-extraido'

/** Revisa solo la cabecera `PK` de un archivo en disco, sin leerlo entero. */
export function esZipEnDisco(archivo: string): boolean {
  let descriptor: number | undefined
  try {
    descriptor = openSync(archivo, 'r')
    const cabecera = Buffer.alloc(2)
    const leidos = readSync(descriptor, cabecera, 0, 2, 0)
    return leidos === 2 && cabecera[0] === 0x50 && cabecera[1] === 0x4b
  } catch {
    return false
  } finally {
    if (descriptor !== undefined) {
      closeSync(descriptor)
    }
  }
}

/**
 * Resuelve el destino de una entrada del zip dentro de la carpeta del recurso,
 * o lanza `ExtraccionError` si la ruta se escapa.
 */
export function rutaSeguraDeZip(directorio: string, nombre: string): string {
  const limpio = nombre.replaceAll('\\', '/')
  const partes = limpio.split('/')
  const seEscapa =
    limpio.startsWith('/') ||
    /^[A-Za-z]:/.test(limpio) ||
    partes.includes('..') ||
    limpio.includes('\0')
  if (seEscapa) {
    throw new ExtraccionError(
      `El zip trae la ruta «${nombre}», que sale de la carpeta del recurso. ` +
        'No se extrajo nada.',
    )
  }

  const base = resolve(directorio)
  const destino = resolve(base, limpio)
  const prefijo = base + sep
  if (destino !== base && !destino.startsWith(prefijo)) {
    throw new ExtraccionError(
      `El zip trae la ruta «${nombre}», que sale de la carpeta del recurso. ` +
        'No se extrajo nada.',
    )
  }
  if (destino === base && !limpio.endsWith('/') && !limpio.endsWith('\\')) {
    throw new ExtraccionError(
      `El zip trae una entrada sin nombre de archivo válido: «${nombre}». ` +
        'No se extrajo nada.',
    )
  }
  return destino
}

/**
 * Extrae un zip dentro de `directorio`.
 *
 * Todas las entradas se validan antes de escribir la primera: si una sola se
 * escapa, no se escribe nada. Devuelve cuántos archivos escribió.
 */
export function extraerZip(archivoZip: string, directorio: string): number {
  let entradas: Record<string, Uint8Array>
  try {
    entradas = unzipSync(new Uint8Array(readFileSync(archivoZip)))
  } catch (error) {
    throw new ExtraccionError(
      `El zip «${archivoZip}» no se pudo abrir: ${mensajeDeError(error)}.`,
    )
  }

  const carpetas = new Set<string>()
  const archivos = new Map<string, Uint8Array>()
  for (const [nombre, contenido] of Object.entries(entradas)) {
    const destino = rutaSeguraDeZip(directorio, nombre)
    if (nombre.endsWith('/') || nombre.endsWith('\\')) {
      carpetas.add(destino)
    } else {
      archivos.set(destino, contenido)
    }
  }

  // Ya están validadas todas las rutas: ahora sí se escribe.
  for (const carpeta of carpetas) {
    mkdirSync(carpeta, { recursive: true })
  }
  for (const [destino, contenido] of archivos) {
    mkdirSync(dirname(destino), { recursive: true })
    writeFileSync(destino, contenido)
  }
  return archivos.size
}

/**
 * Extrae el zip si es la primera vez que se ve esa huella. Devuelve `true` si
 * extrajo y `false` si ya estaba extraído.
 */
export function extraerZipSiHaceFalta(
  archivoZip: string,
  directorio: string,
  huella: string,
): boolean {
  const marca = join(directorio, NOMBRE_MARCA_EXTRACCION)
  if (existsSync(marca)) {
    try {
      if (readFileSync(marca, 'utf8').trim() === huella) {
        return false
      }
    } catch {
      // Si la marca no se puede leer se extrae de nuevo.
    }
  }
  extraerZip(archivoZip, directorio)
  writeFileSync(marca, `${huella}\n`, 'utf8')
  return true
}

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
