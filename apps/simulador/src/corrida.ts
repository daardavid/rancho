import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Escenario } from './escenario/esquema.ts'
import { simular } from './motor/motor.ts'
import type { Animal, Evento } from './motor/tipos.ts'
import { RAIZ_SALIDA } from './rutas.ts'

/** Nombre del archivo con el escenario ya resuelto dentro de la carpeta de corrida. */
export const NOMBRE_ESCENARIO_RESUELTO = 'escenario.json'

/** Nombre del archivo con la verdad de la corrida, un evento JSON por línea. */
export const NOMBRE_VERDAD = 'verdad.jsonl'

export type OpcionesCorrida = {
  /** La usan las pruebas para escribir en una carpeta temporal. */
  readonly raizSalida?: string | undefined
}

export type Corrida = {
  readonly directorio: string
  readonly archivoEscenario: string
  readonly archivoVerdad: string
  readonly escenario: Escenario
  readonly eventos: readonly Evento[]
  readonly animales: readonly Animal[]
}

/**
 * Prepara `.datos/simulador/<escenario>-<semilla>/` con el escenario resuelto
 * (después de `--dias` y `--semilla`) y la verdad que produjo el motor.
 *
 * No escribe marcas de tiempo: la misma entrada produce la misma carpeta y el
 * mismo `verdad.jsonl`.
 */
export function prepararCorrida(
  escenario: Escenario,
  opciones: OpcionesCorrida = {},
): Corrida {
  // Se simula antes de tocar el disco: si el escenario o sus parámetros no
  // sirven, no queda una carpeta de corrida a medias.
  const resultado = simular(escenario)

  const raizSalida = opciones.raizSalida ?? RAIZ_SALIDA
  const directorio = join(raizSalida, `${escenario.id}-${escenario.semilla}`)
  mkdirSync(directorio, { recursive: true })

  const archivoEscenario = join(directorio, NOMBRE_ESCENARIO_RESUELTO)
  writeFileSync(archivoEscenario, `${JSON.stringify(escenario, null, 2)}\n`, 'utf8')

  const archivoVerdad = join(directorio, NOMBRE_VERDAD)
  writeFileSync(archivoVerdad, resultado.verdad, 'utf8')

  return {
    directorio,
    archivoEscenario,
    archivoVerdad,
    escenario,
    eventos: resultado.eventos,
    animales: resultado.animales,
  }
}
