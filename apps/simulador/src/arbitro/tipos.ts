import type { Evento } from '../motor/tipos.ts'
import type { TrazaDeCaptura } from '../captura/manual.ts'

/**
 * Piezas del árbitro (R-50, ADR-020).
 *
 * El árbitro no habla con la base ni importa `apps/api/src`: recibe la verdad
 * del motor, lo que quedó en RANCHO tal como lo devuelven sus lecturas y
 * exportaciones, y la traza de la captura. Devuelve un reporte.
 *
 * Nada de aquí es verdad del rancho: son datos sintéticos del laboratorio.
 */

/** Una marca tal como la devuelve la ficha del animal (`GET /api/animals/:id`). */
export type MarcaEnRancho = {
  readonly tipo: string
  readonly valor: string
  readonly desde: string | null
  readonly estado: string
}

export type SalidaEnRancho = {
  readonly motivo: string
  readonly fecha: string
}

/** La ficha tal como la devuelve RANCHO, recortada a lo que el árbitro compara. */
export type AnimalEnRancho = {
  readonly id: string
  readonly sexo: string
  readonly categoria: string
  readonly activo: boolean
  readonly salida: SalidaEnRancho | null
  readonly marcas: readonly MarcaEnRancho[]
}

/** Una fila pesada de `GET /api/exports/weights`. Los huecos no entran. */
export type PesoEnRancho = {
  readonly animalId: string
  readonly dia: string
  readonly kilos: string
  readonly calidad: string
}

/** Un nacimiento de `GET /api/exports/events`. */
export type NacimientoEnRancho = {
  readonly animalId: string
  /** Vacío cuando la fecha del parto no se anotó. */
  readonly dia: string | null
}

/** Lo que RANCHO tiene guardado, ya leído por HTTP. */
export type RegistrosDeRancho = {
  readonly animales: readonly AnimalEnRancho[]
  readonly pesos: readonly PesoEnRancho[]
  readonly nacimientos: readonly NacimientoEnRancho[]
}

/**
 * La correspondencia entre el id del animal en la verdad y el id con que se
 * capturó en RANCHO. Es una declaración del emulador: sin ella el árbitro
 * tendría que emparejar por arete, que falla justo cuando el arete se equivocó.
 */
export type IdentidadDeAnimales = Readonly<Record<string, string>>

export type EntradaDelArbitro = {
  readonly eventos: readonly Evento[]
  readonly registros: RegistrosDeRancho
  readonly identidad: IdentidadDeAnimales
  /** Sin traza no se puede saber de dónde salió un peso ni cuándo se tecleó. */
  readonly traza?: TrazaDeCaptura | undefined
}

/**
 * Tolerancias y supuestos con los que el árbitro mide.
 *
 * Van en el reporte para que nadie tenga que adivinar con qué vara se midió.
 * `toleranciaKilos` es media unidad de la pantalla de una báscula de manga
 * (0.5 kg): una diferencia mayor ya es otro peso, no redondeo.
 */
export type OpcionesDelArbitro = {
  readonly toleranciaKilos?: string | undefined
}

export const TOLERANCIA_KILOS_POR_OMISION = '0.500'

export type EstadoDeEvento = 'cubierto' | 'faltante' | 'noEnviado' | 'sinDestino'

export type Discrepancia = {
  readonly tipo: string
  readonly evento: string
  readonly animalEnLaVerdad: string | null
  readonly dia: string
  readonly problema: string
  readonly esperado: string
  readonly encontrado: string
  /** El hecho no está en RANCHO, en vez de estar torcido. */
  readonly faltante: boolean
}

export type EvaluacionDeEvento = {
  readonly tipo: string
  readonly evento: string
  readonly animal: string | null
  readonly dia: string
  readonly estado: EstadoDeEvento
  /** `null` cuando el evento no se cubrió: no hay nada que comparar. */
  readonly exacto: boolean | null
  readonly problemas: readonly string[]
  /** Horas entre el día del hecho y el día en que se tecleó. */
  readonly latenciaHoras: number | null
}

export type ConteoDeMetrica = {
  readonly eventos: number
  readonly cubiertos: number
  readonly noEnviados: number
  readonly sinDestino: number
  readonly faltantes: number
  readonly exactos: number
}

export type MetricasDeCalidad = {
  /** Pesos que RANCHO guardó como `measured`. */
  readonly medidosEnRancho: number
  /** De esos, los que la traza dice que salieron de una báscula. */
  readonly medidosHonestos: number
  /** De esos, los que la traza dice que se teclearon de un mensaje. */
  readonly medidosDeshonestos: number
  /** De esos, los que la traza no alcanza a explicar. */
  readonly medidosSinClasificar: number
  /** Pesos que salieron de la báscula y RANCHO no guardó como `measured`. */
  readonly basculaSinMedir: number
  /** Hechos con `measured` sobre el total de hechos pesados que están en RANCHO. */
  readonly medidosSobrePesados: number
  readonly pesadosEnRancho: number
}

export type SinDestino = {
  readonly tipo: string
  readonly eventos: number
  readonly motivo: string
}

export type Latencia = {
  readonly horasPromedio: number | null
  readonly horasMediana: number | null
  readonly horasMaxima: number | null
  readonly medidos: number
  readonly sinMedir: number
}

export type Reporte = {
  readonly escenario: {
    readonly id: string
    readonly tipoRancho: string
    readonly cabezas: number
    readonly dias: number
    readonly semilla: number
  }
  readonly supuestos: readonly string[]
  readonly metricas: {
    readonly eventosEnLaVerdad: number
    readonly cobertura: ConteoDeMetrica
    readonly coberturaSobreIntentados: number | null
    readonly exactitud: number | null
    readonly duplicados: number
    /** Toques humanos por cada 100 eventos de la verdad. */
    readonly toquesHumanosPorCien: number | null
    readonly toquesHumanos: number
    readonly latencia: Latencia
    readonly calidad: MetricasDeCalidad
    readonly sinDestino: readonly SinDestino[]
  }
  /** Las peores discrepancias, con el ejemplo concreto de cada una. */
  readonly peores: readonly Discrepancia[]
  /**
   * Si esta corrida de verdad comparó contra RANCHO. Por omisión `true`.
   *
   * La corrida de sesión (`sim:sesion`) no habla con RANCHO: mide la cadena de
   * captura por pantalla contra la verdad. Sin esta marca su reporte diría que
   * RANCHO no tiene ningún hecho, que es falso —no se preguntó— y escondería
   * la sección de sesión entre veinte discrepancias inventadas por el silencio.
   */
  readonly capturaEvaluada?: boolean | undefined
  /**
   * La sección de la sesión por video con voz (R-64). Viene cuando la corrida
   * midió una sesión de pesaje; sin ella el reporte es el de la captura manual.
   */
  readonly sesion?: SeccionDeSesion | undefined
}

/**
 * Las tasas de falla de un nivel, tal como se corrieron.
 *
 * Cada tasa es un supuesto del laboratorio, no una medida del rancho. Se
 * imprimen completas para que el dueño pueda leer una corrida difícil al lado
 * de una corrida buena y ver qué cambió, en vez de tener que confiar en la
 * palabra «normal».
 */
export type TasaDeNivel = {
  readonly nivel: string
  /** La tasa por animal o por cuadro de cada falla de la manga. */
  readonly tasas: readonly { readonly nombre: string; readonly valor: string }[]
}

/**
 * Una corrida de un nivel y una fuente, como la lee el reporte.
 *
 * Un número de aquí no se imprime solo: la sección lleva al lado las tasas de
 * falla del nivel (`SeccionDeSesion.niveles`), que son las que explican el
 * número y las que el reporte declara como supuesto.
 */
export type FilaDeCorrida = {
  readonly nivel: string
  readonly fuente: string
  readonly dias: number
  readonly animalesDeLaVerdad: number
  readonly pesosDetectados: number
  readonly pesosPerdidos: number
  readonly duplicados: number
  readonly errorEnKilos: number
  readonly peorErrorKilos: string | null
  readonly animalesEquivocados: number
  readonly filas: number
  readonly filasConDuda: number
  readonly huecos: number
  readonly toquesHumanos: number
}

/**
 * Lo que se perdió con un temperamento, tal como lo imprime el reporte (R-78).
 *
 * Todos los números salen de una corrida con tasas supuestas: el reporte los
 * imprime bajo el título «supuesto» y no como una medida de la manga real.
 */
export type FilaPorTemperamento = {
  readonly temperamento: number
  readonly animales: number
  readonly subieron: number
  readonly pesosPerdidos: number
  readonly identidadesFaltantes: number
  readonly tiempoExtraMs: number
  readonly perdidosPorAnimal: number | null
}

/** El desglose de una corrida: qué nivel, qué fuente y una fila por temperamento. */
export type CorridaPorTemperamento = {
  readonly nivel: string
  readonly fuente: string
  readonly filas: readonly FilaPorTemperamento[]
}

/**
 * La sección de sesión del reporte (R-64).
 *
 * `supuestos` dice de qué fuente sale cada tasa: ninguna es una medida de la
 * manga de Balancán, y una métrica sin fuente se declara supuesto en vez de
 * presentarse como dato.
 */
export type SeccionDeSesion = {
  readonly titulo: string
  readonly corridas: readonly FilaDeCorrida[]
  /**
   * Las tasas de falla con las que se midió, nivel por nivel.
   *
   * Van en el reporte porque un número sin la tasa que lo produjo no dice
   * nada: sin esto nadie puede saber qué tan difícil fue el nivel «normal» que
   * dio tantos pesos perdidos. Todas son supuestos del laboratorio.
   */
  readonly niveles: readonly TasaDeNivel[]
  readonly supuestos: readonly string[]
  /**
   * El desglose por temperamento, del 1 al 5 (R-78), por corrida. Son supuestos
   * del laboratorio: los efectos del temperamento no se midieron en el rancho.
   */
  readonly porTemperamento: readonly CorridaPorTemperamento[]
  /** Los pesos con el animal equivocado que la corrida encontró, con su duda. */
  readonly equivocados: readonly {
    readonly nivel: string
    readonly fuente: string
    readonly dia: string
    readonly animalDeLaVerdad: string
    readonly kilosDeLaVerdad: string
    readonly aretePegado: string | null
    readonly dudas: readonly string[]
  }[]
  /**
   * Cuántos de esos pesos con el animal equivocado no llevaban ninguna duda.
   * Cualquier número mayor que cero es un error del producto y el reporte lo
   * grita.
   */
  readonly equivocadosSinDuda: number
}
