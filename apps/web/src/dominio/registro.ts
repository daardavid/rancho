import type { OrigenDeRegistro } from '@rancho/api-contracts'

import { haceCuantosDias } from './observacion'

/**
 * Cómo se lee el último registro en Inicio.
 *
 * No es la última vez que alguien vio al animal. El origen es el tipo del
 * hecho más reciente, en una palabra del rancho.
 */

export const QUE_CUENTA_COMO_REGISTRO =
  'Cualquier anotación cuenta: alta, peso, nacimiento, sanidad, destete, preñez, potrero, foto o corrección. La fecha es la del hecho; si no la tiene, la de cuando se anotó.'

export const DIFERENCIA_CON_DIAS_SIN_VERSE =
  'Solo cuando alguien vio al animal. No es «sin ningún registro», que cuenta cualquier anotación aunque no lo hayan visto.'

export function textoDeRegistro(origen: OrigenDeRegistro): string {
  switch (origen) {
    case 'alta':
      return 'alta'
    case 'peso':
      return 'peso'
    case 'nacimiento':
      return 'nacimiento'
    case 'sanidad':
      return 'sanidad'
    case 'destete':
      return 'destete'
    case 'prenez':
      return 'preñez'
    case 'potrero':
      return 'potrero'
    case 'foto':
      return 'foto'
    case 'correccion':
      return 'corrección'
    default: {
      const agotado: never = origen
      return agotado
    }
  }
}

/** «hace 10 días · peso». Cero días se dice «hoy», igual que en «Días sin verse». */
export function detalleDeRegistro(dias: number, origen: OrigenDeRegistro): string {
  return `${haceCuantosDias(dias)} · ${textoDeRegistro(origen)}`
}
