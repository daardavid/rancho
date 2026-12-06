import type {
  EstiloDePantalla,
  FallasParciales,
  ImagenEnGris,
  VerdadDePantalla,
} from '../pantalla/tipos'
import type { Temperamento } from '../motor/temperamento'

/**
 * Tipos del emulador de una sesión de pesaje (R-59).
 *
 * La verdad de la sesión son los eventos de pesaje del motor: un animal, su
 * arete y sus kilos. El emulador arma la línea de tiempo de la báscula —sube,
 * oscila, se asienta, baja— y genera los cuadros con la pantalla de R-57. No
 * inventa pesos: el peso estable es el de la verdad.
 */

/** Un pesaje de la verdad, tal como sale del motor (R-48). */
export type PesajeDeLaVerdad = {
  readonly animalId: string
  readonly arete: string | null
  /** Kilos como texto con tres decimales, como en `EventoPesaje`. */
  readonly kilos: string
  /**
   * Si el animal trae chip electrónico en la verdad (R-62). Por omisión
   * `false`: sin este dato el bastón no puede leer nada y no se supone.
   */
  readonly conChip?: boolean | undefined
  /**
   * Temperamento del 1 al 5 (R-78), tal como lo trae la verdad del motor. Por
   * omisión 1: un pesaje construido a mano, sin temperamento, es el de un
   * animal tranquilo, y no se le inventa uno más bravo.
   */
  readonly temperamento?: Temperamento | undefined
}

/** Las fallas que puede provocar la sesión emulada. */
export type TipoDeFallaDeSesion =
  | 'lodo'
  | 'dos-animales'
  | 'no-regresa-a-cero'
  | 'sin-asentar'
  /** El animal se regresó de la manga: nunca subió, su peso queda en hueco. */
  | 'se-regreso'

/**
 * Las tasas de falla de la sesión, cada una de 0 a 1.
 *
 * Son supuestos del laboratorio, no medidas de campo. Una tasa de 0.1 pide
 * aproximadamente uno de cada diez animales; el emulador garantiza al menos uno
 * cuando la tasa es mayor que cero y hay animales suficientes.
 */
export type FallasDeSesion = {
  /** Cuadros tapados por lodo: el lector no puede leerlos y se saltan. */
  readonly lodo: number
  /** Otro animal sube sin que la báscula baje: el peso se suma. */
  readonly dosAnimales: number
  /** El animal anterior deja la báscula arriba de cero. */
  readonly noRegresaACero: number
  /** El animal se mueve y se va sin que el número se asiente. */
  readonly sinAsentar: number
  /**
   * El animal se regresa de la manga y nunca sube a la báscula (R-78). Su
   * pesaje queda en hueco: no es una baja ni una verificación del hato.
   */
  readonly seRegresa: number
}

/** Las fallas que se pueden pedir; las que no vienen quedan en cero. */
export type FallasDeSesionParciales = Partial<FallasDeSesion>

/** Las fases de la báscula dentro de un animal. */
export type FaseDeBascula =
  | 'cero'
  | 'subida'
  | 'oscilacion'
  | 'estable'
  | 'bajada'
  | 'residual'
  | 'salto'
  | 'sin-asentar'

/** Un cuadro de la sesión: la foto, su verdad y si el lodo lo tapó. */
export type CuadroEmulado = {
  readonly ocurridoEn: string
  readonly imagen: ImagenEnGris
  readonly verdad: VerdadDePantalla
  /** Si el lector no puede leerlo: el lodo tapa la pantalla. */
  readonly dudoso: boolean
  readonly fase: FaseDeBascula
}

/**
 * Lo que le pasó a un animal en la sesión, según la verdad.
 *
 * `subioEn`, `seAsentoEn` y `bajoEn` son instantes ISO. `kilosMostrados` es lo
 * que la báscula mostró cuando se fijó: en una báscula que no volvió a cero
 * incluye el residuo; en un animal que nunca se asentó o que se fue con otro,
 * es `null`.
 */
export type GuionDeAnimal = {
  readonly animalId: string
  readonly arete: string | null
  readonly kilos: string
  readonly kilosMostrados: string | null
  readonly subioEn: string | null
  readonly seAsentoEn: string | null
  readonly bajoEn: string | null
  readonly fallas: readonly TipoDeFallaDeSesion[]
  /** El animal que se llevó la báscula y absorbió este pesaje. */
  readonly consumidoPor: string | null
  /**
   * Si el animal trae chip en la verdad (R-62). Lo usa el bastón para saber a
   * quién puede leer; sin chip no hay arete electrónico que el bastón vea.
   */
  readonly conChip: boolean
  /**
   * Temperamento del animal (R-78), del 1 al 5. Viaja en el guion para que las
   * piezas de la cadena —la voz, el bastón y el árbitro— sepan con qué animal
   * trabajan y puedan desglosar lo que se perdió por su temperamento.
   */
  readonly temperamento: Temperamento
  /**
   * Cuánto tiempo de más le costó a la báscula este animal por su temperamento,
   * en milisegundos. Es la diferencia entre lo que tardó el número en asentarse
   * y lo que habría tardado un animal tranquilo con el mismo compás. Cero en un
   * animal que no subió o que se asentó al primer intento.
   */
  readonly tiempoExtraPorTemperamentoMs: number
}

/**
 * Un instante de la línea de tiempo, sin foto: lo que muestra el indicador y en
 * qué fase de la báscula va.
 *
 * Es la misma marca que se convertiría en `CuadroEmulado` si se generara la
 * foto. La vista de la jornada (R-68) usa estas marcas para el número del
 * indicador en cada instante y genera la foto solo del instante que se ve.
 */
export type MarcaDeSesion = {
  readonly ocurridoEn: string
  readonly texto: string
  readonly fase: FaseDeBascula
  /** Si el lodo tapa la pantalla en este cuadro. */
  readonly dudoso: boolean
}

/**
 * La línea de tiempo de una sesión, sin fotos.
 *
 * Sale de las mismas opciones que `emularSesion`, así que el texto de cada
 * marca coincide con el de la foto del mismo instante.
 */
export type LineaDeTiempoEmulada = {
  readonly inicio: string
  readonly fin: string
  readonly intervaloDeCuadroMs: number
  readonly guion: readonly GuionDeAnimal[]
  readonly marcas: readonly MarcaDeSesion[]
  readonly fallas: FallasDeSesion
}

/** La sesión emulada completa: su guion, sus cuadros y sus fallas. */
export type SesionEmulada = {
  readonly inicio: string
  readonly fin: string
  readonly pesajes: readonly PesajeDeLaVerdad[]
  readonly guion: readonly GuionDeAnimal[]
  readonly cuadros: readonly CuadroEmulado[]
  readonly fallas: FallasDeSesion
}

/** Lo que se puede ajustar del emulador. */
export type OpcionesDelEmuladorDeSesion = {
  /** Semilla del azar y de la pantalla. Por omisión 1. */
  readonly semilla?: number
  /** Instante en que arranca la sesión. Por omisión `2026-05-01T16:00:00.000Z`. */
  readonly inicio?: string
  /** Cada cuánto se toma un cuadro. Por omisión 500 ms. */
  readonly intervaloDeCuadroMs?: number
  /** Cuánto dura la báscula vacía antes del primer animal. Por omisión 1 s. */
  readonly esperaInicialMs?: number
  /** Cuánto dura la báscula vacía entre animales. Por omisión 1 s. */
  readonly esperaEntreAnimalesMs?: number
  /** Cuánto tarda el animal en subir. Por omisión 1.2 s. */
  readonly subidaMs?: number
  /** Cuánto oscila antes de asentarse. Por omisión 1.4 s. */
  readonly oscilacionMs?: number
  /** Cuánto se queda el número fijo. Por omisión 3.2 s. */
  readonly estableMs?: number
  /** Cuánto tarda en bajar. Por omisión 1 s. */
  readonly bajadaMs?: number
  /** El residuo que deja un animal que no regresa a cero, en kilos. Por omisión 20. */
  readonly residualKilos?: number
  /** Las tasas de falla. Por omisión, ninguna. */
  readonly fallas?: FallasDeSesionParciales
  /** El estilo de la pantalla. Por omisión LED. */
  readonly estilo?: EstiloDePantalla
  /** Ancho de la foto. Por omisión 900 px. */
  readonly ancho?: number
  /** Alto de la foto. Por omisión 380 px. */
  readonly alto?: number
  /** Fallas de la foto (ruido, giro, etc.), además del lodo. Por omisión, ninguna. */
  readonly fallasDePantalla?: FallasParciales
}
