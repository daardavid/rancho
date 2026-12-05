import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Rutas del simulador calculadas desde este archivo, no desde el directorio de
 * trabajo. Así `npm run sim` escribe siempre en el `.datos/` del repo, aunque
 * se invoque desde otra carpeta.
 *
 * `src/rutas.ts` vive en `apps/simulador/src`, por eso `../` es el workspace.
 */
const DIRECTORIO_WORKSPACE = fileURLToPath(new URL('../', import.meta.url))

export const DIRECTORIO_ESCENARIOS = join(DIRECTORIO_WORKSPACE, 'escenarios')

export const RAIZ_REPO = resolve(DIRECTORIO_WORKSPACE, '..', '..')

/** `git` ya ignora `.datos/` ([.gitignore](../../../../.gitignore)). */
export const RAIZ_SALIDA = join(RAIZ_REPO, '.datos', 'simulador')
