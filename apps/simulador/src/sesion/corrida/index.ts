/**
 * La corrida completa de una sesión de pesaje por video con voz (R-64).
 *
 * Toma la verdad del motor, arma una sesión por día de pesaje y la pasa por
 * pantalla (R-57), lector (R-58), detector (R-59), voz (R-60) o RFID (R-62) y
 * emparejador (R-61), midiendo el resultado contra la verdad. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

export { DIAS_DE_SESION_POR_OMISION } from './cli'

export { corridaDeSesion, corridaSinFallas, veredictoDeIdentidad, type VeredictoDeIdentidad } from './corrida'

export { cuentasDeLaCorrida, medirCorrida, type OpcionesDeMedicion } from './medicion'

export { NIVELES_DE_FALLAS, SIN_FALLAS } from './niveles'

export { seccionDeSesionDeLasCorridas, tasasDelNivel } from './seccion'

export { diasDePesajeDeLaVerdad } from './verdad'

export {
  FUENTES_DE_CORRIDA,
  NIVELES_DE_CORRIDA,
  type DiaDePesaje,
  type FallasDelNivel,
  type FuenteDeCorrida,
  type NivelDeCorrida,
  type OpcionesDeLaCorrida,
  type PesajeDeLaCorrida,
  type PesoConAnimalEquivocado,
  type ResultadoDeCorrida,
} from './tipos'
