import { codificarTexto, textoDeFinDeLinea } from '@rancho/captura'

import { perfilDeEstilo, type EstiloDeBascula } from './perfiles.ts'

/**
 * El armado de las tramas de un indicador: la parte pura de R-54 (R-70).
 *
 * En R-54 esta lógica vivía dentro del aparato emulado (`aparato.ts`), que
 * también simula la plataforma, el animal y el cable. La vista de la jornada
 * necesita **los mismos bytes** para poder verlos en el panel del cable: los
 * bytes en texto y en hexadecimal y lo que el intérprete de R-53 saca de ellos.
 * Armar una trama no necesita nada de Node, así que vive aquí, sola, y la usan
 * los dos lados: el aparato que corre en Node y el panel que corre en el
 * navegador. Un formato escrito dos veces se separa; uno solo no.
 *
 * Este archivo no importa `node:`, ni `serialport`, ni `three`, ni el DOM.
 */

/**
 * El peso que va en una trama, ya como texto de indicador (`"352.5"`,
 * `"1200.0"`): el número que la pantalla de ese aparato mostraría en ese
 * instante, con los decimales que su graduación le deja escribir.
 */
export type PesoEnLaTrama = {
  readonly kilos: string
  /** Si el indicador ya se quedó quieto. Es la letra `Q` de los tres estilos. */
  readonly estable: boolean
  /**
   * Si el peso es neto o bruto. Solo lo dice el estilo `paquete-con-estable`;
   * en los otros dos el campo no aparece en la trama.
   */
  readonly tipoDePeso?: 'neto' | 'bruto'
}

/**
 * El cuerpo del mensaje de un estilo, sin el fin de línea.
 *
 * | Estilo | Quieto | Moviéndose |
 * | --- | --- | --- |
 * | `flujo-continuo` | `Q,352.5,kg` | `M,352.5,kg` |
 * | `pregunta-respuesta` | `=352.5kg` | `~352.5kg` |
 * | `paquete-con-estable` | `#W;N;352.5;kg;Q` | `#W;N;352.5;kg;M` |
 *
 * El paquete lleva `B` en vez de `N` cuando el peso es bruto.
 */
export function cuerpoDeLaTrama(estilo: EstiloDeBascula, peso: PesoEnLaTrama): string {
  const tipoDePeso = peso.tipoDePeso ?? 'neto'

  switch (estilo) {
    case 'flujo-continuo':
      return `${peso.estable ? 'Q' : 'M'},${peso.kilos},kg`
    case 'pregunta-respuesta':
      return `${peso.estable ? '=' : '~'}${peso.kilos}kg`
    case 'paquete-con-estable':
      return `#W;${tipoDePeso === 'bruto' ? 'B' : 'N'};${peso.kilos};kg;${peso.estable ? 'Q' : 'M'}`
  }
}

/** El fin de línea con el que el perfil de ese estilo cierra sus mensajes. */
function finDeLinea(estilo: EstiloDeBascula): string {
  return textoDeFinDeLinea(perfilDeEstilo(estilo).conexion.finDeLinea)
}

/** La trama completa de un peso: cuerpo y fin de línea, en bytes. */
export function tramaDePeso(estilo: EstiloDeBascula, peso: PesoEnLaTrama): Uint8Array {
  return codificarTexto(`${cuerpoDeLaTrama(estilo, peso)}${finDeLinea(estilo)}`)
}

/**
 * Mezcla entera de semilla, instante y canal: un número en `[0, 1)`.
 *
 * Es el ruido del laboratorio. El mismo instante y la misma semilla dan el mismo
 * número, así que el aparato de R-54 y el panel de R-70 deciden lo mismo sin
 * `Math.random()` ni la hora del reloj
 * ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 */
export function ruido(semilla: number, ms: number, canal: number): number {
  let mezcla = (semilla >>> 0) ^ Math.imul(ms | 0, 0x9e3779b1) ^ Math.imul(canal | 0, 0x85ebca6b)
  mezcla = Math.imul(mezcla ^ (mezcla >>> 16), 0x7feb352d)
  mezcla = Math.imul(mezcla ^ (mezcla >>> 15), 0x846ca68b)
  mezcla ^= mezcla >>> 16
  return (mezcla >>> 0) / 4294967296
}

/** Bytes de una línea de basura: signos y números que no arman una trama. */
export function basuraDe(semilla: number, ms: number, canal: number): string {
  const alfabeto = '%&/()=?¿*+-.0123456789'
  const largo = 3 + Math.floor(ruido(semilla, ms, canal) * 14)
  let texto = ''
  for (let indice = 0; indice < largo; indice += 1) {
    const posicion = Math.floor(ruido(semilla, ms, canal * 100 + indice) * alfabeto.length)
    texto += alfabeto.charAt(Math.min(posicion, alfabeto.length - 1))
  }
  return texto
}

/** Si en ese instante le toca a una trama salir como basura. */
export function tocaBasura(
  semilla: number,
  ms: number,
  canal: number,
  probabilidad: number,
): boolean {
  return ruido(semilla, ms, canal + 900) < probabilidad
}

/**
 * Una trama de basura completa: lo que se ve cuando el cable mete ruido. El
 * `canal` es el de la basura (el aparato usa el del animal más 700), para que
 * dos canales distintos del mismo instante no suelten la misma basura.
 */
export function tramaDeBasura(
  estilo: EstiloDeBascula,
  semilla: number,
  ms: number,
  canal: number,
): Uint8Array {
  return codificarTexto(`${basuraDe(semilla, ms, canal)}${finDeLinea(estilo)}`)
}
