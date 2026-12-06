import type { Escenario } from '../escenario/esquema.ts'
import { diasEntre, FECHA_INICIO_POR_OMISION, PATRON_DIA, sumarDias } from '../tiempo.ts'
import type {
  AnimalEnVerdad,
  Evento,
  EventoAlta,
  EventoCompra,
  EventoParto,
} from '../motor/tipos.ts'

/**
 * Lectura de una corrida para la vista 3D (R-51).
 *
 * Lee el `escenario.json` y el `verdad.jsonl` que ya escribió `npm run sim` y
 * los convierte en algo que la escena puede recorrer día por día. Todo lo que
 * se dibuja sale de la verdad; la vista no recalcula pesos, no inventa
 * nacimientos y no adivina potreros.
 *
 * Este archivo no toca `three`, ni el DOM, ni la red: se puede probar con
 * Vitest y sin navegador.
 */

/** Un cambio de estado de un animal, ya fechado dentro de la corrida. */
export interface CambioAnimal {
  /** Día de la corrida (0 = el primer día de la verdad). */
  readonly dia: number
  readonly tipo: 'alta' | 'movimiento' | 'pesaje' | 'salida'
  readonly potrero?: string
  /** Kilos de la verdad, como texto decimal. */
  readonly kilos?: string
  readonly motivoSalida?: 'venta' | 'muerte' | 'faltante'
}

export interface ResumenAnimal {
  readonly id: string
  readonly arete: string | null
  readonly categoria: string
  readonly sexo: string
  readonly madreId: string | null
  /** Raza que la verdad le pone al animal (R-83); `null` en verdades viejas. */
  readonly raza: string | null
  /**
   * Temperamento del 1 al 5 (R-78); `null` en una verdad escrita antes de R-78.
   * Es del laboratorio: la vista lo usa para dibujar y el árbitro para contar,
   * y no se manda a RANCHO.
   */
  readonly temperamento: number | null
  /** Día de la corrida en que apareció en la verdad. */
  readonly diaAlta: number
  readonly cambios: readonly CambioAnimal[]
}

export interface Corrida {
  readonly escenario: Escenario
  /** Primer día de la corrida (`AAAA-MM-DD`). */
  readonly fechaInicio: string
  /** Último día de la corrida (`AAAA-MM-DD`). */
  readonly fechaFin: string
  readonly dias: number
  readonly animales: ReadonlyMap<string, ResumenAnimal>
  /** Ids en el orden en que aparecieron; estable para repartirlos en la escena. */
  readonly orden: readonly string[]
  /** Los pesajes de la corrida, en orden, para el indicador de la báscula. */
  readonly pesajes: readonly PesajeEnCorrida[]
}

export interface PesajeEnCorrida {
  readonly dia: number
  readonly animalId: string
  readonly kilos: string
  readonly potrero: string
}

/** El archivo de la corrida no se puede leer o no tiene la forma esperada. */
export class CorridaInvalidaError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'CorridaInvalidaError'
  }
}

/** Lee una línea de `verdad.jsonl` como evento. Las líneas en blanco se ignoran. */
export function leerEventos(texto: string): Evento[] {
  const eventos: Evento[] = []
  const lineas = texto.split('\n')
  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i]?.trim() ?? ''
    if (linea === '') {
      continue
    }
    let datos: unknown
    try {
      datos = JSON.parse(linea)
    } catch {
      throw new CorridaInvalidaError(
        `La verdad tiene una línea que no es JSON (línea ${i + 1}).`,
      )
    }
    const evento = datos as Partial<Evento>
    if (typeof evento.tipo !== 'string' || typeof evento.dia !== 'string') {
      throw new CorridaInvalidaError(
        `La verdad tiene un evento sin tipo o sin día (línea ${i + 1}).`,
      )
    }
    eventos.push(datos as Evento)
  }
  return eventos
}

/**
 * Arma la corrida que la escena va a reproducir.
 *
 * El primer día es el del escenario o `FECHA_INICIO_POR_OMISION`, y los días
 * se cuentan desde ahí. Un evento con un día que no se puede leer rompe con un
 * mensaje claro en lugar de dibujarse en el día cero.
 */
export function construirCorrida(escenario: Escenario, eventos: readonly Evento[]): Corrida {
  const fechaInicio = escenario.fechaInicio ?? FECHA_INICIO_POR_OMISION
  const porAnimal = new Map<string, {
    id: string
    arete: string | null
    categoria: string
    sexo: string
    madreId: string | null
    raza: string | null
    temperamento: number | null
    diaAlta: number
    cambios: CambioAnimal[]
  }>()
  const orden: string[] = []
  const pesajes: PesajeEnCorrida[] = []
  let ultimoDia = 0

  const diaDe = (fecha: string): number => {
    if (!PATRON_DIA.test(fecha)) {
      throw new CorridaInvalidaError(`La verdad trae un día inválido: «${fecha}».`)
    }
    const dia = diasEntre(fechaInicio, fecha)
    if (dia < 0) {
      ultimoDia = Math.max(ultimoDia, 0)
      return 0
    }
    ultimoDia = Math.max(ultimoDia, dia)
    return dia
  }

  const registrarAlta = (animal: AnimalEnVerdad, dia: number): void => {
    if (porAnimal.has(animal.id)) {
      return
    }
    porAnimal.set(animal.id, {
      id: animal.id,
      arete: animal.arete,
      categoria: animal.categoria,
      sexo: animal.sexo,
      madreId: animal.madreId,
      raza: animal.raza ?? null,
      temperamento: animal.temperamento ?? null,
      diaAlta: dia,
      cambios: [{ dia, tipo: 'alta', potrero: animal.potrero, kilos: animal.kilos }],
    })
    orden.push(animal.id)
  }

  const registrarCambio = (animalId: string, cambio: CambioAnimal): void => {
    const resumen = porAnimal.get(animalId)
    if (resumen === undefined) {
      return
    }
    resumen.cambios.push(cambio)
  }

  const registrarArete = (animalId: string, arete: string): void => {
    const resumen = porAnimal.get(animalId)
    if (resumen !== undefined && resumen.arete === null) {
      resumen.arete = arete
    }
  }

  for (const evento of eventos) {
    const dia = diaDe(evento.dia)
    switch (evento.tipo) {
      case 'alta': {
        const alta = evento as EventoAlta
        registrarAlta(alta.animal, dia)
        break
      }
      case 'compra': {
        const compra = evento as EventoCompra
        for (const animal of compra.animales) {
          registrarAlta(animal, dia)
        }
        break
      }
      case 'parto': {
        const parto = evento as EventoParto
        registrarAlta(parto.cria, dia)
        break
      }
      case 'arete':
        registrarArete(evento.animalId, evento.arete)
        break
      case 'movimiento':
        registrarCambio(evento.animalId, {
          dia,
          tipo: 'movimiento',
          potrero: evento.a,
        })
        break
      case 'pesaje':
        registrarCambio(evento.animalId, {
          dia,
          tipo: 'pesaje',
          kilos: evento.kilos,
          potrero: evento.potrero,
        })
        pesajes.push({
          dia,
          animalId: evento.animalId,
          kilos: evento.kilos,
          potrero: evento.potrero,
        })
        break
      case 'venta':
        registrarCambio(evento.animalId, { dia, tipo: 'salida', motivoSalida: 'venta' })
        break
      case 'muerte':
        registrarCambio(evento.animalId, { dia, tipo: 'salida', motivoSalida: 'muerte' })
        break
      case 'faltante':
        registrarCambio(evento.animalId, { dia, tipo: 'salida', motivoSalida: 'faltante' })
        break
      case 'destete':
        // El destete no cambia de potrero ni de peso; la verdad lo guarda, la
        // escena no necesita otra cosa para dibujar.
        break
      default:
        break
    }
  }

  const dias = Math.max(escenario.dias, ultimoDia)
  const fechaFin = sumarDias(fechaInicio, dias)

  return {
    escenario,
    fechaInicio,
    fechaFin,
    dias,
    animales: porAnimal,
    orden,
    pesajes,
  }
}

/** Día de la corrida que corresponde a una fecha; se recorta a `[0, dias]`. */
export function diaDeFecha(corrida: Corrida, fecha: string): number {
  const dia = diasEntre(corrida.fechaInicio, fecha)
  return Math.min(corrida.dias, Math.max(0, dia))
}

/** Estado de un animal en un día de la corrida. */
export interface EstadoAnimalVista {
  readonly id: string
  readonly arete: string | null
  readonly categoria: string
  readonly sexo: string
  readonly madreId: string | null
  /** Raza del animal según la verdad (R-83); `null` si la verdad no la trae. */
  readonly raza: string | null
  /** Temperamento del 1 al 5 (R-78); `null` si la verdad no lo trae. */
  readonly temperamento: number | null
  readonly diaAlta: number
  /** `null` cuando todavía no nace o ya salió. */
  readonly potrero: string | null
  /** Último peso conocido hasta ese día; la vista no lo interpola. */
  readonly kilos: string | null
  /** Día del último pesaje conocido, o `null` si nunca se pesó. */
  readonly diaUltimoPesaje: number | null
  readonly presente: boolean
  readonly salida: 'venta' | 'muerte' | 'faltante' | null
}

/**
 * Reconstruye el estado de un animal en un día aplicando sus cambios en orden.
 *
 * Es la misma verdad que el motor escribió: el potrero viene de `movimiento` y
 * el peso del último `pesaje`. Nada se calcula ni se interpola.
 */
export function estadoEnDia(resumen: ResumenAnimal, dia: number): EstadoAnimalVista {
  let potrero: string | null = null
  let kilos: string | null = null
  let diaUltimoPesaje: number | null = null
  let salida: 'venta' | 'muerte' | 'faltante' | null = null
  let presente = false

  for (const cambio of resumen.cambios) {
    if (cambio.dia > dia) {
      break
    }
    if (cambio.tipo === 'salida') {
      salida = cambio.motivoSalida ?? null
      presente = false
      continue
    }
    if (cambio.tipo === 'alta') {
      presente = true
      potrero = cambio.potrero ?? null
      kilos = cambio.kilos ?? null
      continue
    }
    if (cambio.tipo === 'movimiento' && cambio.potrero !== undefined) {
      potrero = cambio.potrero
      continue
    }
    if (cambio.tipo === 'pesaje') {
      kilos = cambio.kilos ?? kilos
      diaUltimoPesaje = cambio.dia
      if (cambio.potrero !== undefined) {
        potrero = cambio.potrero
      }
    }
  }

  return {
    id: resumen.id,
    arete: resumen.arete,
    categoria: resumen.categoria,
    sexo: resumen.sexo,
    madreId: resumen.madreId,
    raza: resumen.raza,
    temperamento: resumen.temperamento,
    diaAlta: resumen.diaAlta,
    potrero,
    kilos,
    diaUltimoPesaje,
    presente,
    salida,
  }
}

/** Último pesaje de la corrida hasta un día; es lo que muestra la báscula. */
export function ultimoPesajeHasta(
  corrida: Corrida,
  dia: number,
): PesajeEnCorrida | null {
  let ultimo: PesajeEnCorrida | null = null
  for (const pesaje of corrida.pesajes) {
    if (pesaje.dia > dia) {
      break
    }
    ultimo = pesaje
  }
  return ultimo
}
