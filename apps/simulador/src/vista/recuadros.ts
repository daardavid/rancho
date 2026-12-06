import {
  estabilidadDeLaLectura,
  type LecturaDeLaCamara,
} from './camaras.ts'
import type { CuadroDePantalla, ProblemaDeLecturaDePantalla } from '@rancho/captura'

/**
 * Lo que el recuadro del celular le dice a quien mira (R-69).
 *
 * Junta tres cosas que son distintas y que no se deben mezclar:
 *
 * 1. **Lo que leyó el lector de R-58** —el número y su confianza—, que es lo que
 *    la cámara cree ver en el indicador.
 * 2. **Si el lector está seguro**, que es distinto de acertar: un lector puede
 *    devolver un número con confianza baja porque una posición salió dudosa.
 * 3. **Si cuenta como peso estable**, que lo decide el detector de R-59 sobre la
 *    ventana de cuadros, no el lector ni la verdad.
 *
 * Cuando el lector no está seguro, el texto lo dice y no se pone el peso. No hay
 * un «peso probable»: o hay lectura segura o no hay.
 *
 * Este archivo es presentación pura: recibe la lectura y devuelve textos. Se
 * prueba sin navegador y no importa `three` ni el DOM.
 */

/** En qué estado está el recuadro del celular. */
export type EstadoDelLector = 'leyendo' | 'seguro' | 'dudoso' | 'tapado'

/** Lo que se escribe en el recuadro del celular. */
export type PanelDelLector = {
  readonly estado: EstadoDelLector
  /** Lo que dijo el lector: el número, o el aviso de que no leyó. */
  readonly numero: string
  /** La confianza de la lectura, ya escrita como porcentaje. */
  readonly confianza: string
  /**
   * Si el número cuenta como peso estable según R-59. `null` cuando no hay
   * lectura segura: no se puede hablar de estabilidad de un número que no se leyó.
   */
  readonly estable: boolean | null
  /** Una frase corta que explica el estado, en lenguaje del rancho. */
  readonly nota: string
}

/** Cómo se lee cada problema del lector, en lenguaje del rancho. */
const PROBLEMAS_EN_PALABRAS: Readonly<Record<ProblemaDeLecturaDePantalla, string>> = {
  'sin-contraste': 'La pantalla está apagada o tapada: no se distingue nada.',
  'estilo-al-reves': 'El aparato no es del estilo que dice la calibración.',
  'sin-digitos': 'No se ve ningún dígito en la pantalla.',
  'digito-desconocido': 'Una posición se ve rara: el lector no adivina qué número es.',
  'confianza-baja': 'El lector no está seguro del número.',
  'unidad-desconocida': 'No se sabe si el aparato marca kilos o libras.',
  'peso-no-anotable': 'El número que se ve no es un peso que se pueda anotar.',
}

/** El estado del recuadro a partir de la lectura del lector y su ventana. */
export function describirLecturaDelLector(
  lectura: LecturaDeLaCamara,
  ventana: readonly CuadroDePantalla[],
): PanelDelLector {
  const confianza = `${Math.round(lectura.confianza * 100)} %`

  if (!lectura.segura) {
    /**
     * Un cuadro tapado no es lo mismo que un número dudoso: el lodo tapa la
     * pantalla y no hay nada que leer, así que se dice así en vez de mostrar un
     * número que no existe.
     */
    const tapada = lectura.problemas.includes('sin-contraste') || lectura.problemas.includes('sin-digitos')
    return {
      estado: tapada ? 'tapado' : 'dudoso',
      numero: lectura.texto.length > 0 ? lectura.texto : '—',
      confianza,
      estable: null,
      nota: lectura.problemas
        .map((problema) => PROBLEMAS_EN_PALABRAS[problema] ?? problema)
        .join(' '),
    }
  }

  const estabilidad = estabilidadDeLaLectura(ventana, lectura)
  return {
    estado: 'seguro',
    numero: lectura.texto,
    confianza,
    estable: estabilidad.estable,
    nota: estabilidad.estable
      ? 'El número está quieto y el detector lo cuenta como peso estable.'
      : 'El lector lo ve claro, pero el detector todavía no lo cuenta como peso estable.',
  }
}

/** El estado del recuadro antes de que la cámara haya tomado su primer cuadro. */
export const LECTOR_SIN_CUADRO: PanelDelLector = Object.freeze({
  estado: 'leyendo' as const,
  numero: '—',
  confianza: '—',
  estable: null,
  nota: 'La cámara todavía no ha tomado un cuadro de la pantalla.',
})

/** Cómo se escribe el arete que muestra la cámara de la manga. */
export function describirArete(arete: string | null): string {
  if (arete === null || arete.trim().length === 0) {
    return 'Sin arete todavía'
  }
  return arete.trim()
}

/**
 * Lo que la cámara de la manga dice de su cuadro.
 *
 * Es honesta sobre lo que no hace: el arete se **ve**, no se lee. La lectura de
 * aretes por cámara queda para otro incremento, y decirlo en el recuadro evita
 * que alguien crea que ya está.
 */
export const NOTA_DE_LA_MANGA =
  'Aquí se ve el arete de la verdad, no lo que una cámara leería: la lectura de aretes por cámara queda para otro incremento.'

/** Lo que dice el recuadro del corral. */
export function describirCorral(esperando: number, enBascula: number): string {
  const enEspera = esperando === 1 ? '1 vaca esperando' : `${String(esperando)} vacas esperando`
  return enBascula > 0 ? `${enEspera} · hay ${String(enBascula)} en la báscula` : enEspera
}
