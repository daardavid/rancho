/**
 * La sesión de pesaje (R-59 y R-61).
 *
 * Convierte los cuadros ya leídos de la pantalla en los pesos estables de la
 * jornada (R-59), uno por animal, y después empareja cada peso con su arete
 * dicho por voz o leído por RFID (R-61), marcando lo dudoso sin adivinarlo.
 * Ver INC-013 y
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

export {
  DUDAS_DE_EMPAREJAMIENTO,
  EMPAREJADOR_POR_OMISION,
  emparejarSesion,
  type DudaDeFila,
  type EntradaDeEmparejamiento,
  type EsperadoSinPeso,
  type FilaCandidata,
  type HistoriaDeArete,
  type MotivoDeHueco,
  type OpcionesDelEmparejador,
  type ResultadoDeEmparejamiento,
  type TipoDeDuda,
} from './emparejador'
