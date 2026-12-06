export {
  crearAparatoEmulado,
  type AnimalEmulado,
  type AparatoEmulado,
  type OpcionesDelAparato,
  type VentanaSinCable,
} from './aparato.ts'
export {
  decimalesDeGraduacion,
  esGraduacionMostrable,
  GRADUACIONES_VALIDAS,
  gramosDeKilosTexto,
  redondearAGraduacion,
  textoDeGramos,
} from './kilos.ts'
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
} from './lector.ts'
export {
  ESTILOS_DE_BASCULA,
  PERFIL_FLUJO_CONTINUO,
  PERFIL_PAQUETE_CON_ESTABLE,
  PERFIL_PREGUNTA_RESPUESTA,
  PERFILES_DE_ESTILO,
  perfilDeEstilo,
  type EstiloDeBascula,
} from './perfiles.ts'
export {
  crearPuertoFalso,
  dejarCorrer,
  type PuertoFalso,
  type RelojDeCorrida,
} from './puerto-falso.ts'
export {
  basuraDe,
  cuerpoDeLaTrama,
  ruido,
  tocaBasura,
  tramaDeBasura,
  tramaDePeso,
  type PesoEnLaTrama,
} from './tramas.ts'
