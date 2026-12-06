import type { TipoRancho } from '../escenario/esquema.ts'
import type { DefinicionPaquete } from '../motor/tipos.ts'
import {
  CATEGORIAS_CRIA,
  PARAMETROS_CRIA,
  crearPaqueteCriaExtensiva,
} from './cria-extensiva.ts'
import {
  CATEGORIAS_CORRAL,
  PARAMETROS_CORRAL,
  crearPaqueteEngordaCorral,
} from './engorda-corral.ts'
import {
  CATEGORIAS_ENGORDA,
  PARAMETROS_ENGORDA,
  crearPaqueteEngordaPastoreo,
} from './engorda-pastoreo.ts'

/**
 * Registro de paquetes de tipo de rancho (R-48).
 *
 * El motor busca aquí el paquete del escenario. Un tipo nuevo se agrega con su
 * propio archivo, sin tocar el motor.
 */
const DEFINICIONES: Readonly<Record<TipoRancho, DefinicionPaquete>> = {
  'engorda-pastoreo': {
    id: 'engorda-pastoreo',
    categorias: CATEGORIAS_ENGORDA,
    parametrosPorOmision: PARAMETROS_ENGORDA,
    crear: crearPaqueteEngordaPastoreo,
  },
  'cria-extensiva': {
    id: 'cria-extensiva',
    categorias: CATEGORIAS_CRIA,
    parametrosPorOmision: PARAMETROS_CRIA,
    crear: crearPaqueteCriaExtensiva,
  },
  'engorda-corral': {
    id: 'engorda-corral',
    categorias: CATEGORIAS_CORRAL,
    parametrosPorOmision: PARAMETROS_CORRAL,
    crear: crearPaqueteEngordaCorral,
  },
}

export function definicionDe(tipo: TipoRancho): DefinicionPaquete {
  return DEFINICIONES[tipo]
}
