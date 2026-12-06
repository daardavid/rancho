export { construirCorrida, diaDeFecha, estadoEnDia, leerEventos, ultimoPesajeHasta } from './corrida.ts'
export type {
  CambioAnimal,
  Corrida,
  EstadoAnimalVista,
  PesajeEnCorrida,
  ResumenAnimal,
} from './corrida.ts'
export {
  crearCacheCuadro,
  destinosDeDia,
  textoBascula,
  vacasDelCuadro,
  vacasEnDia,
} from './escena-plan.ts'
export type { CacheCuadro, VacaDibujada, VacaEnEscena } from './escena-plan.ts'
export { construirMundo, ladoTerreno, posicionEnPotrero } from './mundo.ts'
export type { Mundo, PotreroMundo, Rectangulo } from './mundo.ts'
export {
  Reproduccion,
  VELOCIDADES,
  VELOCIDAD_POR_OMISION,
  diaDeSemana,
  fechaEnPalabras,
} from './reproduccion.ts'
export type { Velocidad } from './reproduccion.ts'
export { construirEscena, geometriaVaca } from './escena3d.ts'
export type { EscenaRancho, OpcionesEscena } from './escena3d.ts'
