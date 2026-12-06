import type { Evento } from './tipos.ts'

/**
 * Serializa la verdad como JSON Lines, una línea por evento y con salto de
 * línea al final. El orden es el orden en que el motor y el paquete vivieron
 * el día, así que es reproducible byte por byte con la misma semilla.
 */
export function serializarVerdad(eventos: readonly Evento[]): string {
  if (eventos.length === 0) {
    return ''
  }
  return `${eventos.map((evento) => JSON.stringify(evento)).join('\n')}\n`
}
