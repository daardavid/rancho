/**
 * Capa universal de básculas, parte común.
 *
 * Este paquete no abre puertos ni habla con aparatos. Describe una báscula
 * (perfil), lee sus bytes (intérprete) y entrega el hecho normalizado de peso
 * ([integrations.md](../../docs/architecture/integrations.md)). Ver INC-012 y
 * [ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md).
 *
 * El dominio no conoce marcas: la lectura trae una referencia opaca del
 * instrumento y una calidad. Solo una lectura estable llegada por conexión de
 * datos es `measured`.
 */

export {
  UNIDADES_DE_PESO,
  formatearGramosATexto,
  kilosTextoSchema,
  normalizarAKilos,
  type KilosTexto,
  type MotivoDeRechazoDePeso,
  type ResultadoDeNormalizacion,
  type UnidadDePeso,
} from './kilos'

export { codificarTexto, decodificarBytes } from './bytes'

export {
  ORIGENES_DE_LECTURA,
  TIPOS_DE_PESO,
  crearLecturaDePeso,
  lecturaDePesoSchema,
  type EntradaDeLectura,
  type LecturaDePeso,
  type OrigenDeLectura,
  type TipoDePeso,
} from './lectura'

export {
  FINES_DE_LINEA,
  PARIDADES,
  bytesDeFinDeLinea,
  conexionSchema,
  formatoSchema,
  gruposDelPatron,
  parsearPerfil,
  perfilDeBasculaSchema,
  textoAConBytes,
  textoDeFinDeLinea,
  unidadFija,
  validarPerfil,
  type Conexion,
  type FinDeLinea,
  type Formato,
  type Paridad,
  type PerfilDeBascula,
  type PerfilValidado,
  type ProblemaDePerfil,
  type ResultadoDeValidacionDePerfil,
} from './perfil'

export {
  MOTIVOS_DE_DESCARTE,
  comandoDePeticion,
  crearInterprete,
  interpretarDeUnaVez,
  type Descarte,
  type Interprete,
  type MotivoDeDescarte,
  type OpcionesDelInterprete,
  type PesoDelMensaje,
  type ResultadoDeInterpretacion,
} from './interprete'

export {
  CapturaInvalidaError,
  escaparByte,
  escaparBytes,
  escribirCapturaDeArchivo,
  leerCapturaDeArchivo,
  type CapturaDeArchivo,
} from './captura-archivo'

export {
  CONFIANZA_MINIMA_POR_OMISION,
  ESTILOS_DE_PANTALLA,
  GLIFOS_LEIDOS,
  MAXIMO_DE_DIGITOS,
  MINIMO_DE_DIGITOS,
  SEGMENTOS,
  aplicarMatriz,
  areaDelCuadrilatero,
  cajasDeCelda,
  calibracionDePantallaSchema,
  esConvexo,
  esquinasDeCalibracion,
  glifoDePatron,
  grisEn,
  homografiaDeCuadradoA,
  imagenEnGrisSchema,
  leerPantalla,
  mediana,
  muestrearBilineal,
  parsearCalibracion,
  parsearImagen,
  patronDe,
  proporcionDeCelda,
  segmentosDeGlifo,
  separarEnDosClases,
  validarCalibracion,
  type CajaDeMuestra,
  type CajasDeCelda,
  type CalibracionDePantalla,
  type Cuadrilatero,
  type EstiloDePantalla,
  type GlifoLeido,
  type ImagenEnGris,
  type LecturaDeDigito,
  type Matriz3,
  type OpcionesDeLectura,
  type ProblemaDeCalibracion,
  type ProblemaDeLecturaDePantalla,
  type Punto,
  type ResultadoDeLecturaDePantalla,
  type ResultadoDeValidacionDeCalibracion,
  type Segmento,
  type Separacion,
} from './pantalla'

export {
  MINIMO_DE_MENSAJES_CON_PESO,
  PUNTAJE_MINIMO,
  VELOCIDADES_COMUNES,
  detectarPerfil,
  resumirBytes,
  type CandidatoDePerfil,
  type OpcionesDelDetector,
  type PlanDeConexion,
  type ResultadoDelDetector,
  type ResumenDeBytes,
  type SondeoDePerfil,
} from './detector'

export {
  DETECTOR_DE_SESION_POR_OMISION,
  cuadroDeResultado,
  detectarPesosEstables,
  type CasoRaroDeSesion,
  type CuadroDePantalla,
  type OpcionesDelDetectorDeSesion,
  type PesoEstable,
  type ResultadoDeDeteccionDeSesion,
} from './sesion'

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
} from './sesion'

export {
  DIGITOS_DE_PAIS_DEL_CHIP,
  DIGITOS_NACIONALES_DEL_CHIP,
  FUENTES_DE_IDENTIDAD,
  LARGO_DE_NUMERO_DE_CHIP,
  LARGO_MAXIMO_DE_ARETE,
  LARGO_MAXIMO_DE_TEXTO_ORIGINAL,
  MOTIVOS_DE_IDENTIDAD_NO_LEIDA,
  MOTIVOS_DE_LECTURA_DE_RFID,
  crearLecturaDeIdentidad,
  crearLectorDeBaston,
  lecturaDeIdentidadSchema,
  leerAreteDicho,
  leerIdentidadDeRfid,
  leerIdentidadDeVoz,
  type EntradaDeIdentidad,
  type FuenteDeIdentidad,
  type LecturaDeIdentidad,
  type LectorDeBaston,
  type MotivoDeIdentidadNoLeida,
  type MotivoDeLecturaDeRfid,
  type OpcionesDeLecturaDeRfid,
  type OpcionesDeLecturaDeVoz,
  type OpcionesDelLectorDeBaston,
  type ResultadoDeAreteDicho,
  type ResultadoDeLecturaDeRfid,
  type ResultadoDeLecturaDeVoz,
} from './identidad'
