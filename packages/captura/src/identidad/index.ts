/**
 * La identidad del animal en una sesión de pesaje (R-60).
 *
 * El arete llega por voz —dicho en voz alta y ya transcrito— o por un bastón
 * RFID, y se empareja con el peso por la hora. Ver INC-013 y
 * [ADR-021](../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Aquí no se decide qué animal es: eso es del emparejador (R-61). Aquí solo se
 * entiende qué arete se dijo, tal como se dijo, sin completar ni recortar
 * dígitos. `OQ-ID-001` sigue abierta.
 */

export {
  FUENTES_DE_IDENTIDAD,
  LARGO_MAXIMO_DE_ARETE,
  LARGO_MAXIMO_DE_TEXTO_ORIGINAL,
  MOTIVOS_DE_IDENTIDAD_NO_LEIDA,
  crearLecturaDeIdentidad,
  lecturaDeIdentidadSchema,
  type EntradaDeIdentidad,
  type FuenteDeIdentidad,
  type LecturaDeIdentidad,
  type MotivoDeIdentidadNoLeida,
} from './identidad'

export { leerAreteDicho, type ResultadoDeAreteDicho } from './voz'

export {
  leerIdentidadDeVoz,
  type OpcionesDeLecturaDeVoz,
  type ResultadoDeLecturaDeVoz,
} from './lector-voz'

export {
  DIGITOS_DE_PAIS_DEL_CHIP,
  DIGITOS_NACIONALES_DEL_CHIP,
  LARGO_DE_NUMERO_DE_CHIP,
  MOTIVOS_DE_LECTURA_DE_RFID,
  crearLectorDeBaston,
  leerIdentidadDeRfid,
  type LectorDeBaston,
  type MotivoDeLecturaDeRfid,
  type OpcionesDeLecturaDeRfid,
  type OpcionesDelLectorDeBaston,
  type ResultadoDeLecturaDeRfid,
} from './lector-rfid'
