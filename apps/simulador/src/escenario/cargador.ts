import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { DIRECTORIO_ESCENARIOS } from '../rutas.ts'
import { EscenarioInvalidoError, EscenarioNoEncontradoError } from './errores.ts'
import {
  PATRON_ID_ESCENARIO,
  validarEscenario,
  type Escenario,
} from './esquema.ts'

export type OpcionesCarga = {
  /** La usan las pruebas para leer de una carpeta temporal. */
  readonly directorioEscenarios?: string | undefined
  /** Reemplaza los días del archivo, como `--dias`. */
  readonly dias?: number | undefined
  /** Reemplaza la semilla del archivo, como `--semilla`. */
  readonly semilla?: number | undefined
}

/**
 * Lee `escenarios/<id>.json`, aplica los ajustes de la línea de comandos y
 * devuelve el escenario ya validado. Lanza un error con mensaje claro si el id
 * no es válido, el archivo no existe, el JSON está roto o algún campo falla.
 */
export function cargarEscenario(id: string, opciones: OpcionesCarga = {}): Escenario {
  const directorio = opciones.directorioEscenarios ?? DIRECTORIO_ESCENARIOS

  if (!PATRON_ID_ESCENARIO.test(id)) {
    throw new EscenarioInvalidoError(
      `Id de escenario inválido: «${id}». Usa minúsculas, números y guiones; por ejemplo "balancan-hoy".`,
    )
  }

  const archivo = join(directorio, `${id}.json`)
  const texto = leerArchivo(archivo, id, directorio)

  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch (error) {
    throw new EscenarioInvalidoError(
      `El escenario «${id}» no es JSON válido: ${mensajeDeError(error)}`,
    )
  }

  const escenario = validarEscenario(conAjustes(datos, opciones))
  if (escenario.id !== id) {
    throw new EscenarioInvalidoError(
      `El escenario «${id}» declara otro id: «${escenario.id}». El id debe coincidir con el nombre del archivo.`,
    )
  }
  return escenario
}

/** Ids de los escenarios que hay en la carpeta, en orden alfabético. */
export function listarEscenarios(directorio = DIRECTORIO_ESCENARIOS): string[] {
  try {
    return readdirSync(directorio)
      .filter((nombre) => nombre.endsWith('.json'))
      .map((nombre) => nombre.slice(0, -'.json'.length))
      .filter((id) => PATRON_ID_ESCENARIO.test(id))
      .sort()
  } catch {
    return []
  }
}

function leerArchivo(archivo: string, id: string, directorio: string): string {
  try {
    return readFileSync(archivo, 'utf8')
  } catch (error) {
    if (esArchivoInexistente(error)) {
      const disponibles = listarEscenarios(directorio)
      const lista =
        disponibles.length > 0
          ? `Disponibles: ${disponibles.join(', ')}.`
          : `No hay escenarios en ${directorio}.`
      throw new EscenarioNoEncontradoError(
        `No existe el escenario «${id}». ${lista}`,
      )
    }
    throw error
  }
}

function conAjustes(datos: unknown, opciones: OpcionesCarga): unknown {
  if (opciones.dias === undefined && opciones.semilla === undefined) {
    return datos
  }
  if (typeof datos !== 'object' || datos === null || Array.isArray(datos)) {
    return datos
  }
  return {
    ...datos,
    ...(opciones.dias !== undefined ? { dias: opciones.dias } : {}),
    ...(opciones.semilla !== undefined ? { semilla: opciones.semilla } : {}),
  }
}

function esArchivoInexistente(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  const codigo = (error as NodeJS.ErrnoException).code
  return codigo === 'ENOENT' || codigo === 'ENOTDIR'
}

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
