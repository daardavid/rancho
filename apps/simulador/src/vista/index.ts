export { construirCorrida, diaDeFecha, estadoEnDia, leerEventos, ultimoPesajeHasta } from './corrida'
export type {
  CambioAnimal,
  Corrida,
  EstadoAnimalVista,
  PesajeEnCorrida,
  ResumenAnimal,
} from './corrida'
export {
  crearCacheCuadro,
  destinosDeDia,
  textoBascula,
  vacasDelCuadro,
  vacasEnDia,
} from './escena-plan'
export type { CacheCuadro, VacaDibujada, VacaEnEscena } from './escena-plan'
export { construirMundo, ladoTerreno, posicionEnPotrero } from './mundo'
export type { Mundo, PotreroMundo, Rectangulo } from './mundo'
export {
  Reproduccion,
  VELOCIDADES,
  VELOCIDAD_POR_OMISION,
  diaDeSemana,
  fechaEnPalabras,
} from './reproduccion'
export type { Velocidad } from './reproduccion'
export { construirEscena, geometriaVaca } from './escena3d'
export type { EscenaRancho, OpcionesEscena } from './escena3d'
