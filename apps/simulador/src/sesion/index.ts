/**
 * Emulador de una sesión de pesaje por video (R-59).
 *
 * Arma la línea de tiempo de la báscula desde los pesajes de la verdad y genera
 * los cuadros con el emulador de pantalla de R-57. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 */

export {
  EMULADOR_DE_SESION_POR_OMISION,
  INICIO_POR_OMISION,
  emularSesion,
} from './emulador'

export type {
  CuadroEmulado,
  FaseDeBascula,
  FallasDeSesion,
  FallasDeSesionParciales,
  GuionDeAnimal,
  OpcionesDelEmuladorDeSesion,
  PesajeDeLaVerdad,
  SesionEmulada,
  TipoDeFallaDeSesion,
} from './tipos'
