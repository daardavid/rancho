import { rutaDeJornada } from './jornada.ts'
import { ajustesDeCalidad, leerCalidad, type CalidadJornada } from './materiales.ts'

/**
 * Qué hacer cuando David cambia la calidad del dibujo (R-73).
 *
 * Este archivo es lógica pura: no toca el DOM, ni `window`, ni `three`. La vista
 * solo ejecuta los pasos que salen de aquí, en su orden, y así se puede probar
 * sin navegador la parte que se rompió en el ciclo 1.
 *
 * La regla que manda: **la calidad nueva se escribe en la ruta antes de
 * recargar**. El suavizado de bordes no se puede cambiar después de crear el
 * renderer, así que cambiar entre «baja» y «media» (o «alta») obliga a recargar
 * la página; si la ruta se escribiera después, el hash seguiría diciendo la
 * calidad vieja y la página volvería a abrir con ella. Con eso, elegir «Baja» se
 * quedaba en «Media», y salir de «Baja» tampoco se podía.
 */

/** Un paso que la vista ejecuta, en orden. */
export type PasoDeCambioDeCalidad =
  /** Deja esta ruta escrita, sin recargar ni navegar. */
  | { readonly tipo: 'ruta'; readonly ruta: string }
  /** Vuelve a armar la escena del día sin recargar la página. */
  | { readonly tipo: 'rearmar' }
  /** Recarga la página; al volver, la calidad sale de la ruta. */
  | { readonly tipo: 'recargar' }

export interface CambioDeCalidadPedido {
  /** La corrida que se está viendo, o `null` si todavía no hay ninguna. */
  readonly corridaId: string | null
  /** El día que se está viendo; se conserva al cambiar de calidad. */
  readonly dia: number
  /** La calidad con la que está dibujada la escena ahora. */
  readonly calidadActual: CalidadJornada
  /** Lo que trae el `<select>`, tal cual. */
  readonly calidadPedida: string | null | undefined
}

/** Lo que la vista tiene que hacer con el cambio de calidad, en orden. */
export interface PlanDeCambioDeCalidad {
  /** La calidad nueva, ya interpretada (una que no se entiende cae en la de omisión). */
  readonly calidad: CalidadJornada
  /** Los pasos a ejecutar, en este mismo orden. */
  readonly pasos: readonly PasoDeCambioDeCalidad[]
}

/** El plan para pasar de una calidad a otra conservando el día y la corrida. */
export function planDeCambioDeCalidad(pedido: CambioDeCalidadPedido): PlanDeCambioDeCalidad {
  const calidad = leerCalidad(pedido.calidadPedida)
  const cambiarElSuavizado =
    ajustesDeCalidad(calidad).antialias !== ajustesDeCalidad(pedido.calidadActual).antialias

  const pasos: PasoDeCambioDeCalidad[] = []
  /**
   * Primero la ruta, siempre: es lo que hace que recargar abra la calidad nueva.
   * Sin corrida no hay ruta que escribir, y tampoco hay escena que rearmar.
   */
  if (pedido.corridaId !== null) {
    pasos.push({ tipo: 'ruta', ruta: rutaDeJornada(pedido.corridaId, pedido.dia, calidad) })
    /**
     * Si se recarga, la escena se arma sola al volver con la calidad de la ruta:
     * rearmarla antes de recargar sería trabajo tirado.
     */
    pasos.push(cambiarElSuavizado ? { tipo: 'recargar' } : { tipo: 'rearmar' })
  }

  return { calidad, pasos }
}
