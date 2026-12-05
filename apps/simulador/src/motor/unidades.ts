/**
 * Kilos y dinero como texto decimal, igual que en RANCHO.
 *
 * Adentro del motor el peso se guarda en gramos enteros y el dinero en
 * centavos enteros. Un `number` de JavaScript nunca es el valor autoritativo
 * de un peso o de dinero que sale a la verdad.
 */

/** Kilos con tres decimales, como `numeric(12,3)`. */
export function formatearKilos(gramos: number): string {
  return (gramos / 1000).toFixed(3)
}

/** Dinero con dos decimales, como `numeric(12,2)`. */
export function formatearDinero(centavos: number): string {
  return (centavos / 100).toFixed(2)
}

/** Importe en centavos de un peso en gramos a un precio por kilo en centavos. */
export function calcularImporte(gramos: number, centavosPorKilo: number): number {
  return Math.round((gramos * centavosPorKilo) / 1000)
}
