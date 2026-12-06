/**
 * Emulador de un bastón lector de aretes electrónicos (R-62).
 *
 * Escribe lo que un bastón de manga entregaría para la sesión de pesaje de
 * R-59: una línea con el número de quince dígitos del arete electrónico y su
 * hora. Sirve para comparar la identidad por RFID contra la identidad por voz
 * de R-60 con el lector y el emparejador de `@rancho/captura`. No hay Bluetooth
 * real. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

export {
  EMULADOR_DE_RFID_POR_OMISION,
  emularRfid,
  identidadesDelBaston,
} from './emulador'

export {
  DIGITOS_NACIONALES,
  PAIS_DE_MEXICO,
  chipDeAnimal,
  lineaDelChip,
} from './chip'

export { AYUDA as AYUDA_DE_RFID, NIVELES_DE_FALLA_DE_RFID, ejecutarCliRfid } from './cli'

export type {
  FallaDeRfid,
  FallasDeRfid,
  FallasDeRfidParciales,
  LecturaDelBaston,
  LineaDeRfid,
  OpcionesDelEmuladorDeRfid,
  RfidEmulado,
} from './tipos'
