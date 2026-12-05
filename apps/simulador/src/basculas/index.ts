export {
  crearAparatoEmulado,
  type AnimalEmulado,
  type AparatoEmulado,
  type OpcionesDelAparato,
  type VentanaSinCable,
} from './aparato'
export {
  decimalesDeGraduacion,
  esGraduacionMostrable,
  GRADUACIONES_VALIDAS,
  gramosDeKilosTexto,
  redondearAGraduacion,
  textoDeGramos,
} from './kilos'
export {
  crearLectorDeBascula,
  fabricarPuertoReal,
  opcionesDePuerto,
  TEMPORIZADOR_REAL,
  type AvisoDeLectura,
  type EstadoDeConexion,
  type EventoDelLector,
  type FabricarPuerto,
  type LectorDeBascula,
  type OpcionesDePuerto,
  type OpcionesDelLector,
  type PuertoSerial,
  type ReglasDelLector,
  type Temporizador,
} from './lector'
export {
  ESTILOS_DE_BASCULA,
  PERFIL_FLUJO_CONTINUO,
  PERFIL_PAQUETE_CON_ESTABLE,
  PERFIL_PREGUNTA_RESPUESTA,
  PERFILES_DE_ESTILO,
  perfilDeEstilo,
  type EstiloDeBascula,
} from './perfiles'
export {
  crearPuertoFalso,
  dejarCorrer,
  type PuertoFalso,
  type RelojDeCorrida,
} from './puerto-falso'
