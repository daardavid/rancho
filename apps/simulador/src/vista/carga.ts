import { validarEscenario, type Escenario } from '../escenario/esquema.ts'
import { construirCorrida, leerEventos, type Corrida } from './corrida.ts'

/**
 * Trae una corrida del servidor de datos de la vista (R-51).
 *
 * El navegador no lee el disco: pide el escenario y la verdad al plugin de Vite
 * (`servidor.ts`). Si la corrida todavía no tiene `verdad.jsonl`, se puede ver
 * el rancho pero no reproducir la verdad, y eso se dice sin romper la vista.
 */

export class SinCorridaError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'SinCorridaError'
  }
}

export interface CorridaDisponible {
  readonly id: string
  readonly escenario: string
  readonly completa: boolean
}

export interface CorridaCargada {
  readonly corrida: Corrida
  /** `null` cuando la corrida todavía no tiene verdad. */
  readonly verdad: string | null
}

async function pedirJson<T>(ruta: string): Promise<T> {
  const respuesta = await fetch(ruta)
  if (!respuesta.ok) {
    throw new SinCorridaError(
      `El servidor de la vista respondió ${respuesta.status} en ${ruta}.`,
    )
  }
  return (await respuesta.json()) as T
}

async function pedirTexto(ruta: string): Promise<string | null> {
  const respuesta = await fetch(ruta)
  if (respuesta.status === 404) {
    return null
  }
  if (!respuesta.ok) {
    throw new SinCorridaError(
      `El servidor de la vista respondió ${respuesta.status} en ${ruta}.`,
    )
  }
  return await respuesta.text()
}

/** Las corridas que `npm run sim` ya dejó escritas. */
export async function listarCorridasDelServidor(): Promise<CorridaDisponible[]> {
  const datos = await pedirJson<{ corridas?: CorridaDisponible[] }>('/api/vista/corridas')
  return datos.corridas ?? []
}

export interface RecursoVista {
  readonly id: string
  readonly tipo: string
  readonly version: string
  readonly licencia: string
  readonly archivos: readonly string[]
}

/** Los recursos de `RANCHO_RECURSOS` que el servidor puede describir. */
export async function listarRecursosDelServidor(): Promise<readonly RecursoVista[]> {
  try {
    const datos = await pedirJson<{ recursos?: RecursoVista[] }>('/api/vista/recursos')
    return datos.recursos ?? []
  } catch {
    // Sin recursos la vista usa figuras simples; no es un error.
    return []
  }
}

/** Carga una corrida por id; si no existe, rompe con un mensaje claro. */
export async function cargarCorrida(id: string): Promise<CorridaCargada> {
  const ruta = `/api/vista/corrida/${encodeURIComponent(id)}`
  const escenarioCrudo = await pedirJson<unknown>(`${ruta}/escenario`)
  const escenario: Escenario = validarEscenario(escenarioCrudo)
  const verdad = await pedirTexto(`${ruta}/verdad`)
  const eventos = verdad === null ? [] : leerEventos(verdad)
  return { corrida: construirCorrida(escenario, eventos), verdad }
}
