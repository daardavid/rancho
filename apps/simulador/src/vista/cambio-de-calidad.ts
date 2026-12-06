import { rutaDeJornada } from './jornada.ts'
import { ajustesDeCalidad, leerCalidad, type CalidadJornada } from './materiales.ts'

/**
 * Qué hacer cuando David cambia la calidad del dibujo (R-73).
 *
 * Este archivo es lógica pura: no toca el DOM, ni `window`, ni `three`. La vista
 * solo ejecuta el plan —escribir la ruta, recargar o rearmar— y así se puede
 * probar sin navegador la parte que se rompió en el ciclo 1.
 *
 * La regla que manda: **la calidad nueva se escribe en la ruta antes de
 * recargar**. El suavizado de bordes no se puede cambiar después de crear el
 * renderer, así que cambiar entre «baja» y «media» (o «alta») obliga a recargar
 * la página; si la ruta se escribiera después, el hash seguiría diciendo la
 * calidad vieja y al recargar volvería a abrir con ella. Con eso, elegir «Baja»
 * se quedaba en «Media» y salir de «Baja» tampoco se podía.
 */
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

/** Lo que la vista tiene que hacer con el cambio de calidad. */
export interface PlanDeCambioDeCalidad {
  /** La calidad nueva, ya interpretada (una que no se entiende cae en la de omisión). */
  readonly calidad: CalidadJornada
  /**
   * La ruta que hay que dejar escrita **antes** de recargar o rearmar, o `null`
   * si todavía no hay corrida y no hay ruta que escribir.
   */
  readonly ruta: string | null
  /**
   * Si hay que recargar la página porque la calidad cambia el suavizado de
   * bordes, que solo se elige al crear el renderer.
   */
  readonly recargar: boolean
  /** Si hay que volver a armar la escena sin recargar (sombras, texturas, modelo). */
  readonly rearmar: boolean
}

/** El plan para pasar de una calidad a otra conservando el día y la corrida. */
export function planDeCambioDeCalidad(pedido: CambioDeCalidadPedido): PlanDeCambioDeCalidad {
  const calidad = leerCalidad(pedido.calidadPedida)
  const cambiarElSuavizado =
    ajustesDeCalidad(calidad).antialias !== ajustesDeCalidad(pedido.calidadActual).antialias
  return {
    calidad,
    ruta:
      pedido.corridaId === null ? null : rutaDeJornada(pedido.corridaId, pedido.dia, calidad),
    recargar: cambiarElSuavizado,
    /**
     * Si se recarga, la escena se arma sola al volver con la calidad nueva de la
     * ruta: rearmarla antes de recargar sería trabajo tirado.
     */
    rearmar: !cambiarElSuavizado,
  }
}
