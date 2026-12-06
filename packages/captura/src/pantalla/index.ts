/**
 * El lector propio de la pantalla de un indicador de 7 segmentos (R-58).
 *
 * Es la ruta principal para una báscula sin salida de datos: el celular va fijo
 * en un soporte, la persona calibra la zona de los dígitos una vez y el lector
 * mide los segmentos encendidos. Sin dependencias, sin modelos de visión y sin
 * Tesseract ni ssocr. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Este módulo no importa `node:zlib` ni nada del simulador: solo recibe la
 * imagen en grises y entrega una `LecturaDePeso`.
 */

export {
  ESTILOS_DE_PANTALLA,
  MAXIMO_DE_DIGITOS,
  MINIMO_DE_DIGITOS,
  calibracionDePantallaSchema,
  esquinasDeCalibracion,
  parsearCalibracion,
  proporcionDeCelda,
  validarCalibracion,
  type CalibracionDePantalla,
  type EstiloDePantalla,
  type ProblemaDeCalibracion,
  type ResultadoDeValidacionDeCalibracion,
} from './calibracion'

export {
  grisEn,
  imagenEnGrisSchema,
  parsearImagen,
  type ImagenEnGris,
} from './imagen'

export {
  aplicarMatriz,
  areaDelCuadrilatero,
  esConvexo,
  homografiaDeCuadradoA,
  muestrearBilineal,
  type Cuadrilatero,
  type Matriz3,
  type Punto,
} from './geometria'

export {
  GLIFOS_LEIDOS,
  SEGMENTOS,
  cajasDeCelda,
  glifoDePatron,
  patronDe,
  segmentosDeGlifo,
  type CajaDeMuestra,
  type CajasDeCelda,
  type GlifoLeido,
  type Segmento,
} from './segmentos'

export { mediana, separarEnDosClases, type Separacion } from './umbral'

export {
  CONFIANZA_MINIMA_POR_OMISION,
  leerPantalla,
  type LecturaDeDigito,
  type OpcionesDeLectura,
  type ProblemaDeLecturaDePantalla,
  type ResultadoDeLecturaDePantalla,
} from './lector'
