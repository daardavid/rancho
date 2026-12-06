import {
  diaDeFecha,
  type Corrida,
} from './corrida.ts'
import { sumarDias } from '../tiempo.ts'

/**
 * Reloj de la reproducción de una corrida (R-51).
 *
 * No hay temporizadores aquí y no se lee la hora del reloj: la vista llama
 * `avanzar(ms)` en cada cuadro y el reloj dice en qué día de la corrida va.
 * Así se puede probar la fecha, la velocidad y el salto sin navegador.
 */

export interface Velocidad {
  readonly etiqueta: string
  /** Días de la corrida que pasan por cada segundo real. */
  readonly diasPorSegundo: number
}

export const VELOCIDADES: readonly Velocidad[] = [
  { etiqueta: '¼ día por segundo', diasPorSegundo: 0.25 },
  { etiqueta: '1 día por segundo', diasPorSegundo: 1 },
  { etiqueta: '3 días por segundo', diasPorSegundo: 3 },
  { etiqueta: '7 días por segundo', diasPorSegundo: 7 },
  { etiqueta: '15 días por segundo', diasPorSegundo: 15 },
  { etiqueta: '30 días por segundo', diasPorSegundo: 30 },
]

/** Índice de la velocidad que se usa al abrir la vista. */
export const VELOCIDAD_POR_OMISION = 3

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

const DIAS_SEMANA = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const

/** «5 de diciembre de 2026», en el calendario del día sin hora ni zona. */
export function fechaEnPalabras(fecha: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)
  if (partes === null) {
    return fecha
  }
  const mes = MESES[Number(partes[2]) - 1]
  if (mes === undefined) {
    return fecha
  }
  return `${Number(partes[3])} de ${mes} de ${partes[1]}`
}

/** «sábado», a partir del día de la semana en UTC. */
export function diaDeSemana(fecha: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)
  if (partes === null) {
    return ''
  }
  const instante = new Date(
    Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])),
  )
  return DIAS_SEMANA[instante.getUTCDay()] ?? ''
}

export interface OpcionesReproduccion {
  /** Día de la corrida donde arranca. Por omisión, el 0. */
  readonly diaInicial?: number
  readonly velocidad?: number
  readonly reproduciendo?: boolean
}

/**
 * Reloj de la corrida.
 *
 * Mantiene el día como número fraccionario (para poder mover las vacas entre
 * días) y expone el día entero que la escena dibuja. Al llegar al último día se
 * detiene y se queda ahí: no vuelve sola al principio.
 */
export class Reproduccion {
  readonly corrida: Corrida
  private diaActual: number
  private indiceVelocidad: number
  private activa: boolean

  constructor(corrida: Corrida, opciones: OpcionesReproduccion = {}) {
    this.corrida = corrida
    this.diaActual = recortar(opciones.diaInicial ?? 0, 0, corrida.dias)
    const indice = opciones.velocidad ?? VELOCIDAD_POR_OMISION
    this.indiceVelocidad = recortar(indice, 0, VELOCIDADES.length - 1)
    this.activa = opciones.reproduciendo ?? false
  }

  /** Día entero de la corrida que se está viendo. */
  get dia(): number {
    return Math.min(this.corrida.dias, Math.floor(this.diaActual))
  }

  /** Avance fino dentro del día, de 0 a 1; sirve para no dar saltos de un día a otro. */
  get fraccionDia(): number {
    return this.diaActual - this.dia
  }

  get fecha(): string {
    return sumarDias(this.corrida.fechaInicio, this.dia)
  }

  get fechaSiguiente(): string {
    return sumarDias(this.corrida.fechaInicio, Math.min(this.corrida.dias, this.dia + 1))
  }

  get velocidad(): Velocidad {
    return VELOCIDADES[this.indiceVelocidad] ?? VELOCIDADES[VELOCIDAD_POR_OMISION]!
  }

  get indiceDeVelocidad(): number {
    return this.indiceVelocidad
  }

  get reproduciendo(): boolean {
    return this.activa
  }

  get alFinal(): boolean {
    return this.diaActual >= this.corrida.dias
  }

  /** De 0 a 1, para la barra de avance. */
  get avance(): number {
    return this.corrida.dias === 0 ? 1 : this.diaActual / this.corrida.dias
  }

  reproducir(): void {
    if (this.alFinal) {
      this.diaActual = 0
    }
    this.activa = true
  }

  pausar(): void {
    this.activa = false
  }

  alternar(): void {
    if (this.activa) {
      this.pausar()
    } else {
      this.reproducir()
    }
  }

  /** Cambia la velocidad por su índice en `VELOCIDADES`. */
  ponerVelocidad(indice: number): void {
    this.indiceVelocidad = recortar(indice, 0, VELOCIDADES.length - 1)
  }

  /** Salta a un día de la corrida y se queda pausada, como al mover la barra. */
  saltarADia(dia: number): void {
    this.diaActual = recortar(dia, 0, this.corrida.dias)
    this.activa = false
  }

  /** Salta a una fecha (`AAAA-MM-DD`); una fecha fuera de la corrida se recorta. */
  saltarAFecha(fecha: string): void {
    this.saltarADia(diaDeFecha(this.corrida, fecha))
  }

  /** Salta al último día de la corrida. */
  irAlFinal(): void {
    this.saltarADia(this.corrida.dias)
  }

  /** Vuelve al primer día. */
  irAlPrincipio(): void {
    this.saltarADia(0)
  }

  /**
   * Avanza lo que pide un cuadro.
   *
   * Pausada no avanza. Al llegar al final se detiene en el último día en lugar
   * de salirse de la corrida.
   */
  avanzar(milisegundos: number): void {
    if (!this.activa || milisegundos <= 0) {
      return
    }
    const dias = (milisegundos / 1000) * this.velocidad.diasPorSegundo
    this.diaActual = Math.min(this.corrida.dias, this.diaActual + dias)
    if (this.diaActual >= this.corrida.dias) {
      this.diaActual = this.corrida.dias
      this.activa = false
    }
  }

  /** Fracción de día entre el día dibujado y el siguiente, para interpolar. */
  get paso(): number {
    return Math.min(1, Math.max(0, this.fraccionDia))
  }
}

function recortar(valor: number, minimo: number, maximo: number): number {
  if (!Number.isFinite(valor)) {
    return minimo
  }
  return Math.min(maximo, Math.max(minimo, valor))
}
