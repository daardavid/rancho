import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Escenario } from './escenario/esquema'
import { RAIZ_SALIDA } from './rutas'

/** Nombre del archivo con el escenario ya resuelto dentro de la carpeta de corrida. */
export const NOMBRE_ESCENARIO_RESUELTO = 'escenario.json'

export type OpcionesCorrida = {
  /** La usan las pruebas para escribir en una carpeta temporal. */
  readonly raizSalida?: string | undefined
}

export type Corrida = {
  readonly directorio: string
  readonly archivoEscenario: string
  readonly escenario: Escenario
}

/**
 * Prepara `.datos/simulador/<escenario>-<semilla>/` con el escenario resuelto
 * (después de `--dias` y `--semilla`). No escribe marcas de tiempo: la misma
 * entrada produce la misma carpeta y el mismo contenido.
 */
export function prepararCorrida(
  escenario: Escenario,
  opciones: OpcionesCorrida = {},
): Corrida {
  const raizSalida = opciones.raizSalida ?? RAIZ_SALIDA
  const directorio = join(raizSalida, `${escenario.id}-${escenario.semilla}`)
  mkdirSync(directorio, { recursive: true })

  const archivoEscenario = join(directorio, NOMBRE_ESCENARIO_RESUELTO)
  writeFileSync(archivoEscenario, `${JSON.stringify(escenario, null, 2)}\n`, 'utf8')

  return { directorio, archivoEscenario, escenario }
}
