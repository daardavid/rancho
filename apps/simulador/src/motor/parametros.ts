import type { TipoRancho } from '../escenario/esquema.ts'

/** El escenario pidió un parámetro que el paquete no conoce. */
export class ParametrosDelEscenarioInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ParametrosDelEscenarioInvalidosError'
  }
}

/**
 * Mezcla los valores por omisión del paquete con los del escenario.
 *
 * Un nombre desconocido se rechaza: un parámetro que se ignora en silencio
 * hace creer que la corrida cambió cuando no cambió.
 */
export function resolverParametros(
  tipo: TipoRancho,
  porOmision: Readonly<Record<string, number>>,
  propios: Readonly<Record<string, number>> | undefined,
): Readonly<Record<string, number>> {
  const resueltos: Record<string, number> = { ...porOmision }
  for (const [nombre, valor] of Object.entries(propios ?? {})) {
    if (!(nombre in porOmision)) {
      const validos = Object.keys(porOmision).sort().join(', ')
      throw new ParametrosDelEscenarioInvalidosError(
        `Parámetro desconocido para el paquete «${tipo}»: «${nombre}». Válidos: ${validos}.`,
      )
    }
    resueltos[nombre] = valor
  }
  return resueltos
}
