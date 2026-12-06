import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { RAIZ_REPO } from '../rutas.ts'

/**
 * `src/recursos/rutas.ts` vive en `apps/simulador/src/recursos`, por eso
 * `../../` es el workspace del simulador.
 */
const DIRECTORIO_WORKSPACE = fileURLToPath(new URL('../../', import.meta.url))

/** Lista versionada de recursos requeridos. */
export const ARCHIVO_RECURSOS = join(DIRECTORIO_WORKSPACE, 'recursos.json')

/** Sin `RANCHO_RECURSOS` los recursos van aquí; `.gitignore` ya ignora `.datos/`. */
export const RAIZ_RECURSOS_POR_OMISION = join(RAIZ_REPO, '.datos', 'recursos')

export type Entorno = { readonly RANCHO_RECURSOS?: string | undefined }

/**
 * Carpeta donde viven los recursos pesados: `RANCHO_RECURSOS` si está
 * declarada (en la laptop de David, `D:\Downloads\rancho`) o
 * `.datos/recursos/` del repo si no.
 */
export function resolverRaizRecursos(entorno: Entorno = process.env): string {
  const declarada = entorno.RANCHO_RECURSOS?.trim()
  return declarada !== undefined && declarada.length > 0
    ? resolve(declarada)
    : RAIZ_RECURSOS_POR_OMISION
}
