/**
 * Emulador de la pantalla de un indicador de 7 segmentos (R-57).
 *
 * Genera la foto en grises que un celular le tomaría a la pantalla de una
 * báscula sin salida de datos, con su verdad: el texto que mostraba y la región
 * de la pantalla. Es lo que alimenta al lector de R-58 sin báscula conectada.
 * Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Este módulo importa `node:zlib` (para el PNG de la CLI), así que se queda en
 * `apps/simulador`: `packages/captura` no puede depender de él. El lector de
 * producción recibe solo la imagen en grises.
 */

export { fraccionDe, fraccionDeTexto, ruidoDePixel } from './azar.ts'
export {
  ANCHO_POR_OMISION,
  ALTO_POR_OMISION,
  centroDePiezaEnLaFoto,
  disposicionDePantalla,
  generarPantalla,
  matrizDeCamara,
  normalizarFallas,
  pixelDe,
  type DisposicionDePantalla,
  type OpcionesDePantalla,
} from './generador.ts'
export { codificarPgm, codificarPng } from './imagen.ts'
export {
  aplicarMatriz,
  cajaDePuntos,
  centroDePoligono,
  esquinasDeRectangulo,
  homografiaDeCuadradoA,
  invertirMatriz,
  puntoEnPoligono,
  type Matriz3,
  type Rectangulo,
} from './geometria.ts'
export {
  PIEZAS_DE_CELDA,
  SEGMENTOS_POR_GLIFO,
  centroDePieza,
  formaDePieza,
  formasDeCelda,
  type FormasDeCelda,
} from './segmentos.ts'
export {
  DIGITOS_DE_PANTALLA,
  celdasAlineadas,
  celdasDeTexto,
  normalizarTexto,
  TextoDePantallaInvalidoError,
} from './texto.ts'
export {
  FALLAS_EN_CERO,
  ESTILOS_DE_PANTALLA,
  SEGMENTOS,
  type CeldaDeTexto,
  type EstiloDePantalla,
  type FallasDePantalla,
  type FallasParciales,
  type Glifo,
  type ImagenEnGris,
  type Indicadores,
  type InstantaneaDePantalla,
  type ParpadeoDePantalla,
  type PiezaDeCelda,
  type Poligono,
  type Punto,
  type Segmento,
  type SegmentoFundido,
  type VerdadDePantalla,
} from './tipos.ts'
