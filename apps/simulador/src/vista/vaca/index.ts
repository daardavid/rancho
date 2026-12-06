/**
 * Las vacas de la vista: esqueleto base, variantes y malla (R-74).
 *
 * Un solo punto de importación para lo que dibuja vacas. Ver
 * [INC-015](../../../../../../docs/product/increments/INC-015-vacas-realistas-y-temperamento.md)
 * y [ADR-023](../../../../../../docs/architecture/adr/ADR-023-vacas-realistas.md).
 *
 * La vista funciona sin nada de esto cargado: si el taller de R-75 no generó
 * vacas, `hato.ts` arma la vaca de respaldo con el esqueleto base.
 */

export {
  ALTO_DE_REFERENCIA_M,
  ESQUELETO_BASE,
  FACTOR_DE_ESCALA,
  HUESOS_DE_COLA,
  HUESOS_DE_COLUMNA,
  HUESOS_DE_PEZUNA,
  NOMBRES_HUESO,
  PATAS,
  hijosDe,
  huesoPorNombre,
  posicionesDeEscena,
  posicionesDeReposo,
  revisarEsqueleto,
} from './esqueleto.ts'
export type {
  HuesoBase,
  NombreHueso,
  ParteDelCuerpo,
  PataBase,
  Punto,
  RevisionDeEsqueleto,
} from './esqueleto.ts'

export {
  FAMILIAS,
  RASGOS_POR_FAMILIA,
  aspectoDeVaca,
  condicionCorporal,
  elegirPelaje,
  familiaDeRaza,
  pesoAdultoDeFamilia,
  pesoMedioDeCategoria,
} from './variantes.ts'
export type { AspectoDeVaca, DatosDeAspecto, Familia, Pelaje, RasgosDeFamilia } from './variantes.ts'

export {
  REGIONES,
  colorDeRegion,
  contarVertices,
  escalaPorCondicion,
  escribirMatrizDeRegion,
  geometriasPorFamilia,
} from './malla.ts'
export type { EscalaDeRegion, Region } from './malla.ts'

export {
  colorDeInstancia,
  escribirMatrizDeInstancia,
  escalaUniforme,
  leerInstancia,
} from './matriz.ts'
export type { EscalaDeInstancia } from './matriz.ts'

export { crearHato } from './hato.ts'
export type { HatoDeVacas, LugarDeVaca, OpcionesHato, VacaParaElHato } from './hato.ts'
