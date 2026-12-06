import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'

import { ManifiestoInvalidoError } from './errores.ts'
import type { TipoRecurso } from './esquema.ts'

/**
 * `manifiesto.json` vive en la raíz de recursos y registra lo que ya se bajó
 * y verificó: URL, licencia, tamaño, huella SHA-256 y fecha
 * ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 */

export const NOMBRE_MANIFIESTO = 'manifiesto.json'
export const NOMBRE_LICENCIA = 'LICENCIA.txt'

export type EntradaManifiesto = {
  readonly id: string
  readonly tipo: TipoRecurso
  readonly version: string
  readonly url: string
  readonly licencia: string
  /** Ruta del archivo relativa a la raíz de recursos, con `/`. */
  readonly archivo: string
  readonly bytes: number
  readonly huella: string
  /** Instante ISO-8601 de la descarga. */
  readonly descargadoEn: string
}

export type Manifiesto = {
  version: 1
  recursos: EntradaManifiesto[]
}

export function manifiestoVacio(): Manifiesto {
  return { version: 1, recursos: [] }
}

/** Lee el manifiesto; si no existe, devuelve uno vacío. */
export function leerManifiesto(archivo: string): Manifiesto {
  if (!existsSync(archivo)) {
    return manifiestoVacio()
  }

  let datos: unknown
  try {
    datos = JSON.parse(readFileSync(archivo, 'utf8'))
  } catch (error) {
    throw new ManifiestoInvalidoError(
      `El manifiesto «${archivo}» no es JSON válido: ${mensajeDeError(error)}. ` +
        'Corrígelo o bórralo para que el script lo reconstruya.',
    )
  }

  if (
    typeof datos !== 'object' ||
    datos === null ||
    !Array.isArray((datos as { recursos?: unknown }).recursos)
  ) {
    throw new ManifiestoInvalidoError(
      `El manifiesto «${archivo}» no tiene la forma esperada: ` +
        '{ "version": 1, "recursos": [...] }. Corrígelo o bórralo.',
    )
  }
  return datos as Manifiesto
}

/** Guarda el manifiesto con un reemplazo atómico para no dejarlo a medias. */
export function guardarManifiesto(archivo: string, manifiesto: Manifiesto): void {
  const temporal = `${archivo}.parte`
  writeFileSync(temporal, `${JSON.stringify(manifiesto, null, 2)}\n`, 'utf8')
  rmSync(archivo, { force: true })
  renameSync(temporal, archivo)
}

/** Reemplaza la entrada del recurso o la agrega al final. */
export function registrarEnManifiesto(
  manifiesto: Manifiesto,
  entrada: EntradaManifiesto,
): void {
  const indice = manifiesto.recursos.findIndex((otra) => otra.id === entrada.id)
  if (indice >= 0) {
    manifiesto.recursos[indice] = entrada
  } else {
    manifiesto.recursos.push(entrada)
  }
}

export function entradaDeManifiesto(
  manifiesto: Manifiesto,
  id: string,
): EntradaManifiesto | undefined {
  return manifiesto.recursos.find((entrada) => entrada.id === id)
}

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
