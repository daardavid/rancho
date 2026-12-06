/**
 * Tipos del emulador de transcripción de aretes dichos (R-60).
 *
 * El emulador no graba audio ni transcribe de verdad: eso llega en la fase 3
 * con Vosk o whisper.cpp y su propio incremento. Lo que hace aquí es escribir
 * el texto que un transcriptor entregaría —con su hora y sus errores— para
 * probar el lector de `@rancho/captura` y el emparejador de R-61 contra la
 * verdad de la sesión de R-59. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

/**
 * Los errores que puede cometer el transcriptor, y una forma más de decir el
 * arete que no es un error.
 *
 * Todos los nombres son de laboratorio: no hay todavía una tasa medida de
 * errores de transcripción en la manga de Balancán.
 */
export type FallaDeTranscripcion =
  /** Un dígito se oyó mal: el texto dice otro número. */
  | 'digito-mal-oido'
  /** El arete no se dijo, o el transcriptor lo perdió: no hay lectura. */
  | 'arete-omitido'
  /** El arete se dijo cuando el siguiente animal ya había subido. */
  | 'dicho-tarde'
  /** Palabras sueltas alrededor del arete, del ruido del corral. */
  | 'ruido-de-fondo'
  /** El mismo arete aparece dos veces en el texto. */
  | 'arete-repetido'
  /**
   * El arete no trae dígitos que se puedan decir en voz alta. No es una falla
   * del transcriptor: es un animal que no se puede identificar por voz.
   */
  | 'arete-sin-numero'
  /** El animal no subió solo a la báscula: no hubo arete que decir. */
  | 'no-paso'

/**
 * Las tasas de falla, cada una de 0 a 1.
 *
 * Son supuestos del laboratorio. Una tasa de 0.1 pide aproximadamente uno de
 * cada diez animales; cuando la tasa es mayor que cero y hay animales
 * suficientes, el emulador garantiza al menos uno para que la prueba no pase
 * de casualidad.
 */
export type FallasDeTranscripcion = {
  readonly digitoMalOido: number
  readonly areteOmitido: number
  readonly dichoTarde: number
  readonly ruidoDeFondo: number
  readonly areteRepetido: number
}

export type FallasDeTranscripcionParciales = Partial<FallasDeTranscripcion>

/** Una línea del transcriptor: el texto y la hora en que se dijo. */
export type LecturaTranscrita = {
  readonly ocurridoEn: string
  /** Lo que el transcriptor escribió, con sus errores si los hubo. */
  readonly texto: string
  /** Qué tan seguro está el transcriptor, de 0 a 1. */
  readonly confianza: number
}

/**
 * Lo que le pasó a un animal en la transcripción, según la verdad.
 *
 * `areteDicho` son los dígitos que el vaquero dijo —lo que el lector debería
 * sacar con fallas en cero— y no el arete completo del hato: un arete
 * sintético como `SINIIGA-balancan-hoy-000000001` se dice por sus dígitos.
 * `dichoEn` es el instante en que se dijo, ya con el retraso si lo hubo.
 */
export type LineaDeTranscripcion = {
  readonly animalId: string
  /** El arete de la verdad, tal como lo trae la sesión de R-59. */
  readonly areteDeLaVerdad: string | null
  /** Los dígitos que se dijeron, o `null` si no se dijo nada. */
  readonly areteDicho: string | null
  /** El instante en que se dijo, o `null` si no se dijo nada. */
  readonly dichoEn: string | null
  /** Cuándo subió el animal según la sesión de R-59. */
  readonly subioEn: string | null
  readonly fallas: readonly FallaDeTranscripcion[]
  /** Cuántas líneas dejó este animal en el texto, contando el repetido. */
  readonly lecturas: number
}

/** La transcripción emulada completa: sus líneas, su guion y sus fallas. */
export type TranscripcionEmulada = {
  readonly inicio: string
  readonly fin: string
  /** Las líneas del transcriptor, en el orden en que se dijeron. */
  readonly lecturas: readonly LecturaTranscrita[]
  readonly guion: readonly LineaDeTranscripcion[]
  readonly fallas: FallasDeTranscripcion
  /** Cuántas líneas se dijeron como número compuesto, no dígito por dígito. */
  readonly dichasEnNumero: number
}

/** Lo que se puede ajustar del emulador. */
export type OpcionesDelEmuladorDeTranscripcion = {
  /** Semilla del azar. Por omisión 1. */
  readonly semilla?: number
  /** Las tasas de falla. Por omisión, ninguna. */
  readonly fallas?: FallasDeTranscripcionParciales
  /**
   * Cuánto tarda el vaquero en decir el arete desde que el animal subió, en
   * milisegundos. Por omisión 400 ms: cae dentro de la subida del animal.
   */
  readonly desfaseDichoMs?: number
  /**
   * El temblor del turno de palabra, en milisegundos, sumado al desfase. Por
   * omisión 200 ms. Determinista: sale de la semilla.
   */
  readonly temblorDichoMs?: number
  /**
   * Cuánto después de la subida del siguiente animal se dice un arete tardío,
   * en milisegundos. Por omisión 600 ms: ya no cae en la ventana del suyo.
   */
  readonly retrasoDichoMs?: number
  /**
   * Qué tanto se dice un arete de hasta tres dígitos como número compuesto
   * («cuarenta y dos») en vez de dígito por dígito. Por omisión 0.3. Es una
   * suposición del laboratorio sobre cómo habla el vaquero, no una falla.
   */
  readonly dichoEnNumero?: number
  /** La confianza que reporta el transcriptor. Por omisión 0.9. */
  readonly confianzaDelTranscriptor?: number
}
