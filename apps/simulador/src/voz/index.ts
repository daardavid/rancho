/**
 * Emulador de la transcripción de aretes dichos en voz alta (R-60).
 *
 * Escribe lo que un transcriptor entregaría para la sesión de R-59, con su
 * hora y sus fallas configurables, para probar el lector de `@rancho/captura`
 * y el emparejador de R-61 contra la verdad. No hay audio real. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

export { EMULADOR_DE_TRANSCRIPCION_POR_OMISION, TEXTO_SIN_NUMERO, emularTranscripcion, digitosDelArete } from './emulador'

export { AYUDA as AYUDA_DE_VOZ, NIVELES_DE_FALLA, ejecutarCliVoz } from './cli'

export { digitoPorDigito, enPalabras, otroDigito } from './palabras'

export type {
  FallaDeTranscripcion,
  FallasDeTranscripcion,
  FallasDeTranscripcionParciales,
  LecturaTranscrita,
  LineaDeTranscripcion,
  OpcionesDelEmuladorDeTranscripcion,
  TranscripcionEmulada,
} from './tipos'
