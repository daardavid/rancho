/**
 * Días de calendario del simulador (R-48).
 *
 * El motor nunca lee la hora del reloj: la corrida empieza en la fecha del
 * escenario o, si no la trae, en `FECHA_INICIO_POR_OMISION`. Así el mismo
 * escenario y la misma semilla dan la misma verdad.
 */

export const PATRON_DIA = /^(\d{4})-(\d{2})-(\d{2})$/

/** Supuesto del laboratorio: fecha de arranque cuando el escenario no la dice. */
export const FECHA_INICIO_POR_OMISION = '2026-01-01'

const MILISEGUNDOS_POR_DIA = 86_400_000

/** Un día `AAAA-MM-DD` que existe en el calendario (el 31 de febrero no pasa). */
export function esDiaReal(valor: string): boolean {
  const coincidencia = PATRON_DIA.exec(valor)
  if (coincidencia === null) {
    return false
  }
  const anio = Number(coincidencia[1])
  const mes = Number(coincidencia[2])
  const dia = Number(coincidencia[3])
  const fecha = new Date(Date.UTC(anio, mes - 1, dia))
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  )
}

/** Instante UTC de un día `AAAA-MM-DD`, sin leer la hora del sistema. */
export function instanteUtc(fecha: string): number {
  const coincidencia = PATRON_DIA.exec(fecha)
  if (coincidencia === null) {
    throw new RangeError(`Fecha inválida: «${fecha}». Se espera AAAA-MM-DD.`)
  }
  const anio = Number(coincidencia[1])
  const mes = Number(coincidencia[2])
  const dia = Number(coincidencia[3])
  return Date.UTC(anio, mes - 1, dia)
}

/** Días de calendario de `desde` a `hasta`; negativo si `hasta` es anterior. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((instanteUtc(hasta) - instanteUtc(desde)) / MILISEGUNDOS_POR_DIA)
}

/** Suma días a un `AAAA-MM-DD` sin usar la hora del sistema. */
export function sumarDias(fecha: string, dias: number): string {
  const instante = instanteUtc(fecha) + dias * MILISEGUNDOS_POR_DIA
  const resultado = new Date(instante)
  return (
    `${String(resultado.getUTCFullYear()).padStart(4, '0')}-` +
    `${String(resultado.getUTCMonth() + 1).padStart(2, '0')}-` +
    `${String(resultado.getUTCDate()).padStart(2, '0')}`
  )
}
