/**
 * Tipos de la corrida completa de una sesión de pesaje por video con voz
 * (R-64).
 *
 * La corrida toma la verdad del motor, arma una sesión de báscula por día de
 * pesaje, la pasa por el emulador de pantalla (R-57), el lector (R-58), el
 * detector de estables (R-59), la voz (R-60) o el bastón RFID (R-62) y el
 * emparejador (R-61), y compara el resultado contra la verdad.
 *
 * Todo lo que hay aquí es del laboratorio: ni un arete, ni un peso, ni una tasa
 * de falla es del rancho real. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

import type { FallasDeRfidParciales } from '../../rfid/index'
import type { FallasDeTranscripcionParciales } from '../../voz/index'
import type { Temperamento } from '../../motor/temperamento'
import type { FallasDeSesionParciales } from '../tipos'

/** Los tres niveles de falla que la corrida compara. */
export const NIVELES_DE_CORRIDA = ['bueno', 'normal', 'dificil'] as const

export type NivelDeCorrida = (typeof NIVELES_DE_CORRIDA)[number]

/** La fuente de identidad que se prueba en una corrida. */
export const FUENTES_DE_CORRIDA = ['voz', 'rfid'] as const

export type FuenteDeCorrida = (typeof FUENTES_DE_CORRIDA)[number]

/**
 * Las fallas de un nivel, ya repartidas entre las tres piezas que las tienen.
 *
 * Son **supuestos del laboratorio**, no medidas de la manga de Balancán. El
 * reporte los imprime todos para que nadie tenga que adivinar con qué se midió.
 */
export type FallasDelNivel = {
  readonly sesion: FallasDeSesionParciales
  readonly voz: FallasDeTranscripcionParciales
  readonly rfid: FallasDeRfidParciales
}

/**
 * Un peso de la verdad con lo que la corrida necesita para pasarlo por la
 * cadena: quién es, qué arete trae, cuánto pesó y si trae chip.
 */
export type PesajeDeLaCorrida = {
  readonly animalId: string
  readonly arete: string | null
  readonly kilos: string
  readonly conChip: boolean
  /** Temperamento del 1 al 5 (R-78). Por omisión 1, el animal tranquilo. */
  readonly temperamento: Temperamento
}

/**
 * Lo que la verdad dice de un día de pesaje: la sesión completa.
 *
 * `pesajes` viene en el orden en que pasaron. `aretesEsperados` son los aretes
 * del día tal como los diría el vaquero (los dígitos de su arete), que es la
 * lista que el dueño tendría en la mano.
 */
export type DiaDePesaje = {
  readonly dia: string
  readonly pesajes: readonly PesajeDeLaCorrida[]
  readonly aretesEsperados: readonly string[]
}

/** Un peso con el animal equivocado, con lo necesario para revisarlo. */
export type PesoConAnimalEquivocado = {
  /** El animal que de verdad subió a la báscula. */
  readonly animalDeLaVerdad: string
  /** Los kilos de la verdad. */
  readonly kilosDeLaVerdad: string
  /** El arete que se le pegó, o `null` si quedó sin animal. */
  readonly aretePegado: string | null
  /** Las dudas con las que la fila salió, en su nombre corto. */
  readonly dudas: readonly string[]
  /** Cómo se identificó la sesión: por voz o por bastón. */
  readonly fuente: FuenteDeCorrida
  readonly dia: string
}

/** Cómo terminó cada animal de la verdad. */
export type SuertesDeCorrida = {
  readonly claro: number
  readonly conDuda: number
  readonly sinArete: number
  readonly otroAnimal: number
  readonly perdido: number
  readonly noPaso: number
}

/**
 * Lo que se perdió en un temperamento (R-78), del 1 al 5.
 *
 * Es la cuenta que el dueño lee para ver que un hato bravo se captura peor: con
 * el mismo compás, los animales 4 y 5 pierden más pesos y más identidades que
 * los 1 y 2. Todo son supuestos del laboratorio: no hay una tasa medida de
 * cuánto se pierde con una vaca brava en la manga de Balancán.
 */
export type DesglosePorTemperamento = {
  readonly temperamento: Temperamento
  /** Animales de la verdad con ese temperamento que entraron a la sesión. */
  readonly animales: number
  /** Animales con ese temperamento que subieron solos a la báscula. */
  readonly subieron: number
  /** Pesos de la verdad que la cadena no fijó. */
  readonly pesosPerdidos: number
  /**
   * Identidades faltantes: pesos con ese temperamento que quedaron sin arete o
   * con el arete de otro animal, más los que se regresaron sin subir.
   */
  readonly identidadesFaltantes: number
  /**
   * Tiempo extra acumulado por el temperamento en la báscula, en milisegundos:
   * lo que tardó en asentarse de más contra un animal tranquilo.
   */
  readonly tiempoExtraMs: number
  /** Los pesos perdidos como fracción de los animales que subieron. */
  readonly perdidosPorAnimal: number | null
}

/** El resultado medido de una corrida: un nivel, una fuente. */
export type ResultadoDeCorrida = {
  readonly escenario: string
  readonly semilla: number
  readonly nivel: NivelDeCorrida
  readonly fuente: FuenteDeCorrida
  /** Los días de pesaje que entraron a la corrida. */
  readonly dias: number
  /** Cuántos animales de la verdad subieron solos a la báscula. */
  readonly animalesDeLaVerdad: number
  /** Cuántos pesos estables detectó la cadena. */
  readonly pesosDetectados: number
  /** Pesos de la verdad que la cadena no fijó. */
  readonly pesosPerdidos: number
  /**
   * Pesos de más: dos pesos estables para el mismo animal, o un peso que ningún
   * animal de la verdad explica. Es lo que el dueño tendría que borrar o unir.
   */
  readonly duplicados: number
  /** Pesos cuya diferencia con la verdad pasa la tolerancia, en kilos. */
  readonly errorEnKilos: number
  /** La peor diferencia absoluta en kilos entre lo detectado y la verdad. */
  readonly peorErrorKilos: string | null
  /** Los pesos con un animal que no es el suyo. */
  readonly conAnimalEquivocado: readonly PesoConAnimalEquivocado[]
  /** Filas candidatas que el dueño tiene que revisar (con al menos una duda). */
  readonly filasConDuda: number
  /** Todas las filas candidatas de la sesión, incluidas las de identidad sin peso. */
  readonly filas: number
  /** Huecos de pesaje: aretes esperados que no tuvieron peso. No son bajas. */
  readonly huecos: number
  /** Los toques humanos que la fila pide: cada fila con duda, más cada hueco. */
  readonly toquesHumanos: number
  /** Cómo terminó cada animal de la verdad. */
  readonly suertes: SuertesDeCorrida
  /**
   * Lo que se perdió por temperamento, del 1 al 5 (R-78). Son supuestos del
   * laboratorio: el reporte lo declara y no los presenta como medida del rancho.
   */
  readonly porTemperamento: readonly DesglosePorTemperamento[]
}

export type OpcionesDeLaCorrida = {
  /** La semilla de todos los emuladores. Por omisión la del escenario. */
  readonly semilla?: number
  /**
   * Cuántos días de pesaje entran. Por omisión, todos los del escenario. Una
   * corrida chica pide pocos para que la prueba no tarde.
   */
  readonly maximoDeDias?: number
  /**
   * Cuántos animales se pesan por día. Por omisión, todos los del día. Solo
   * existe para la corrida chica de las pruebas: recorta la sesión, no la
   * verdad del escenario, y el reporte dice con cuántos animales se midió.
   */
  readonly maximoDeAnimalesPorDia?: number
  /** Los niveles que se corren. Por omisión, los tres. */
  readonly niveles?: readonly NivelDeCorrida[]
  /** Las fuentes que se corren. Por omisión, voz y RFID. */
  readonly fuentes?: readonly FuenteDeCorrida[]
  /**
   * El tamaño de la foto de la pantalla. Por omisión 900 × 380, como la cámara
   * de campo. Una corrida de prueba lo baja para leer menos píxeles.
   */
  readonly ancho?: number
  readonly alto?: number
}
