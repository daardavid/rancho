/**
 * Tipos del emulador de bastón RFID (R-62).
 *
 * El bastón no habla un protocolo propio: escribe como un teclado el número del
 * arete electrónico y su final de línea. Este emulador produce esas líneas —con
 * su hora y sus fallas— para probar el lector de `@rancho/captura` y comparar
 * la identidad por RFID contra la identidad por voz de R-60. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Los números de chip son sintéticos: ningún arete electrónico del rancho real.
 */

/**
 * Lo que le puede pasar a un animal frente al bastón.
 *
 * Los cuatro primeros son fallas configurables del laboratorio; los dos
 * últimos no son fallas del aparato sino estados que impiden leer:
 */
export type FallaDeRfid =
  /** El bastón no leyó: el animal pasó en el cono ciego o muy rápido. */
  | 'lectura-perdida'
  /** El mismo chip se leyó dos veces, unos segundos aparte. */
  | 'lectura-doble'
  /** El bastón leyó el chip del animal vecino, no el de este. */
  | 'lectura-del-vecino'
  /** El bastón se quedó sin batería y no volvió a leer. */
  | 'baston-sin-bateria'
  /**
   * La verdad dice que el animal no trae chip: no hay nada que el bastón pueda
   * leer. No es un error del aparato.
   */
  | 'sin-chip'
  /** El animal no subió solo a la báscula: no pasó por el bastón. */
  | 'no-paso'

/**
 * Las tasas de falla, cada una de 0 a 1.
 *
 * Son supuestos del laboratorio, no medidas de la manga de Balancán. Una tasa
 * de 0.1 pide aproximadamente uno de cada diez animales; cuando la tasa es
 * mayor que cero y hay animales suficientes, el emulador garantiza al menos uno
 * para que la prueba no pase de casualidad.
 *
 * Que un animal tenga chip o no se configura en la verdad del escenario
 * (`probabilidadChip`), no aquí: el bastón no inventa esa condición.
 */
export type FallasDeRfid = {
  readonly lecturaPerdida: number
  readonly lecturaDoble: number
  readonly lecturaDelVecino: number
  /**
   * Qué tan probable es que al bastón se le acabe la batería en algún momento
   * de la jornada, de 0 a 1. El apagón empieza en un animal y sigue hasta el
   * final de la sesión: una batería no se recarga a media manga. Como las demás
   * tasas del laboratorio, una tasa mayor que cero con animales suficientes
   * garantiza al menos un apagón, para que la prueba no pase de casualidad.
   */
  readonly bastonSinBateria: number
}

export type FallasDeRfidParciales = Partial<FallasDeRfid>

/** Una línea del bastón: el texto que escribió y la hora en que leyó. */
export type LecturaDelBaston = {
  readonly ocurridoEn: string
  /** La línea tal como la manda el aparato, con su final de línea. */
  readonly texto: string
  /** Qué tan seguro reporta el bastón, de 0 a 1. */
  readonly confianza: number
}

/**
 * Lo que le pasó a un animal frente al bastón, según la verdad.
 *
 * `chipDeLaVerdad` es el número sintético que le tocó al animal y existe aunque
 * el bastón no lo haya leído; `chipLeido` es el número que el aparato escribió,
 * que es distinto cuando leyó al vecino. Guardar los dos es lo que permite
 * medir después qué se perdió y qué se confundió.
 */
export type LineaDeRfid = {
  readonly animalId: string
  /** El chip del animal según la verdad, o `null` si no trae chip. */
  readonly chipDeLaVerdad: string | null
  /** El chip que el bastón leyó, o `null` si no leyó nada. */
  readonly chipLeido: string | null
  /** El instante de la lectura, o `null` si no hubo. */
  readonly leidoEn: string | null
  /** Cuándo subió el animal según la sesión de R-59. */
  readonly subioEn: string | null
  readonly fallas: readonly FallaDeRfid[]
  /** Cuántas líneas dejó este animal, contando la repetida. */
  readonly lecturas: number
}

/** El bastón emulado completo: sus líneas, su guion y sus fallas. */
export type RfidEmulado = {
  readonly inicio: string
  readonly fin: string
  /** Las líneas del bastón, en el orden en que las soltó. */
  readonly lecturas: readonly LecturaDelBaston[]
  readonly guion: readonly LineaDeRfid[]
  readonly fallas: FallasDeRfid
  /** Cuántos animales con chip salieron en el guion. */
  readonly animalesConChip: number
  /** Cuántas líneas salieron con el espacio entre país y número. */
  readonly lecturasConEspacio: number
}

/** Lo que se puede ajustar del emulador. */
export type OpcionesDelEmuladorDeRfid = {
  /** Semilla del azar. Por omisión 1. */
  readonly semilla?: number
  /** Las tasas de falla. Por omisión, ninguna. */
  readonly fallas?: FallasDeRfidParciales
  /**
   * Cuánto antes de que el animal suba a la báscula lo lee el bastón, en
   * milisegundos. Por omisión 800 ms: en la manga primero se lee y después se
   * pesa, que es como el emparejador de R-61 espera la lectura.
   */
  readonly adelantoDeLecturaMs?: number
  /** El temblor del disparo, en milisegundos, sumado al adelanto. Por omisión 300 ms. */
  readonly temblorDeLecturaMs?: number
  /**
   * Cuánto después de la primera lectura cae la repetida, en milisegundos. Por
   * omisión 700 ms: sigue siendo el mismo animal arriba de la báscula.
   */
  readonly repetidaMs?: number
  /**
   * Qué tanto el aparato manda el espacio entre país y número. Por omisión
   * 0.3: los dos formatos existen y el lector tiene que entender los dos.
   */
  readonly conEspacioEntrePaisYNumero?: number
  /** La confianza que reporta el bastón. Por omisión 0.95. */
  readonly confianzaDelBaston?: number
}
