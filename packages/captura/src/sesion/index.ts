/**
 * La sesión de pesaje (R-59).
 *
 * Convierte los cuadros ya leídos de la pantalla en los pesos estables de la
 * jornada, uno por animal, y marca lo raro sin adivinarlo. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

export {
  DETECTOR_DE_SESION_POR_OMISION,
  cuadroDeResultado,
  detectarPesosEstables,
  type CasoRaroDeSesion,
  type CuadroDePantalla,
  type OpcionesDelDetectorDeSesion,
  type PesoEstable,
  type ResultadoDeDeteccionDeSesion,
} from './detector'
