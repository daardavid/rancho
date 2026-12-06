/**
 * La geometría de un dígito de 7 segmentos y el patrón de cada glifo (R-58).
 *
 * Todo se mide en unidades de la **posición** de la pantalla: `P` es el ancho
 * de una posición y `H` su alto. Las proporciones son las de un dígito
 * comercial de 7 segmentos —el cuerpo ocupa el 86 % del ancho de la posición, un
 * segmento mide 17 % del ancho del cuerpo y el punto decimal va abajo a la
 * derecha, fuera del cuerpo— y se **calculan del alto real de la región**, no se
 * fijan a una sola forma: así la misma calibración sirve para una pantalla 1.5
 * veces más alta que ancha y para una más cuadrada.
 *
 * Son un supuesto del laboratorio, no una medida de campo: describen el estilo
 * de indicador que emula R-57, no la IBN ARGON-600 concreta, que sigue en
 * `OQ-SCALE-001`. Por eso las cajas de muestra se quedan en el **corazón** de
 * cada barra, lejos de las puntas y de las orillas, donde un cuerpo un poco más
 * chico o más grande, el desenfoque y el giro estorban menos.
 */

export const SEGMENTOS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const
export type Segmento = (typeof SEGMENTOS)[number]

/** Lo que puede leer una posición: un dígito, el menos, nada o algo que no es glifo. */
export const GLIFOS_LEIDOS = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'menos',
  'vacio',
  'desconocido',
] as const
export type GlifoLeido = (typeof GLIFOS_LEIDOS)[number]

/** Una caja de muestreo: de la esquina de arriba a la izquierda a la de abajo a la derecha. */
export type CajaDeMuestra = {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

/** Las cajas de una posición, en fracciones de su ancho y del alto de la región. */
export type CajasDeCelda = {
  readonly segmentos: Readonly<Record<Segmento, CajaDeMuestra>>
  readonly punto: CajaDeMuestra
}

/** Las proporciones de un indicador comercial, en unidades del ancho de la posición. */
const ANCHO_DE_CELDA = 0.86
const ESPESOR = 0.17 * ANCHO_DE_CELDA
/** Lo que se aparta el cuerpo del borde de la posición para dejar sitio al punto. */
const MARGEN_DEL_PUNTO = 0.85 * ESPESOR
const ANCHO_DEL_CUERPO = ANCHO_DE_CELDA - MARGEN_DEL_PUNTO
const X_DE_LA_CELDA = (1 - ANCHO_DE_CELDA) / 2
const HUECO = 0.35 * ESPESOR
/** Radio del disco del punto. */
const RADIO_DEL_PUNTO = 0.3 * MARGEN_DEL_PUNTO

/** Cuánto se encoge cada caja hacia adentro de su barra: un tercio de su grosor por lado. */
const MARGEN_INTERIOR = 0.055

function caja(x0: number, y0: number, x1: number, y1: number, alto: number): CajaDeMuestra {
  return { x0, y0: y0 / alto, x1, y1: y1 / alto }
}

function barra(x0: number, x1: number, y0: number, y1: number, alto: number): CajaDeMuestra {
  const mx = Math.min(MARGEN_INTERIOR, (x1 - x0) * 0.3)
  const my = Math.min(MARGEN_INTERIOR, (y1 - y0) * 0.3)
  return caja(x0 + mx, y0 + my, x1 - mx, y1 - my, alto)
}

/**
 * Las cajas de muestreo de una posición, calculadas del alto real de la región.
 *
 * `alto` es la razón entre el alto de la región y el ancho de una posición
 * (`H / P`). Con `H / P = 1.5` sale la forma clásica de un indicador de seis
 * dígitos.
 */
export function cajasDeCelda(alto: number): CajasDeCelda {
  const x0 = X_DE_LA_CELDA
  const yBarras = 0
  const anchoBarra = ANCHO_DEL_CUERPO
  /** Las barras no llegan a la punta: dejan el hueco que las separa de la vertical. */
  const xBarra0 = x0 + ESPESOR * 0.75
  const xBarra1 = x0 + anchoBarra - ESPESOR * 0.75
  const xVerticalIzquierda0 = x0
  const xVerticalIzquierda1 = x0 + ESPESOR
  const xVerticalDerecha0 = x0 + anchoBarra - ESPESOR
  const xVerticalDerecha1 = x0 + anchoBarra

  const medioArriba = (alto - ESPESOR) / 2
  const medioAbajo = (alto + ESPESOR) / 2

  return {
    segmentos: {
      /** Arriba, horizontal. */
      a: barra(xBarra0, xBarra1, yBarras, yBarras + ESPESOR, alto),
      /** Arriba a la derecha, vertical. */
      b: barra(xVerticalDerecha0, xVerticalDerecha1, ESPESOR + HUECO, medioArriba - HUECO, alto),
      /** Abajo a la derecha, vertical. */
      c: barra(xVerticalDerecha0, xVerticalDerecha1, medioAbajo + HUECO, alto - ESPESOR - HUECO, alto),
      /** Abajo, horizontal. */
      d: barra(xBarra0, xBarra1, alto - ESPESOR, alto, alto),
      /** Abajo a la izquierda, vertical. */
      e: barra(xVerticalIzquierda0, xVerticalIzquierda1, medioAbajo + HUECO, alto - ESPESOR - HUECO, alto),
      /** Arriba a la izquierda, vertical. */
      f: barra(xVerticalIzquierda0, xVerticalIzquierda1, ESPESOR + HUECO, medioArriba - HUECO, alto),
      /** En medio, horizontal. */
      g: barra(xBarra0, xBarra1, medioArriba, medioAbajo, alto),
    },
    /**
     * El disco del punto decimal: su círculo envolvente.
     *
     * Empieza a la derecha del cuerpo del dígito y por debajo de donde terminan
     * las verticales, así que no toca ninguna barra: ahí solo están el punto y
     * el panel.
     */
    punto: caja(
      x0 + ANCHO_DEL_CUERPO + MARGEN_DEL_PUNTO / 2 - RADIO_DEL_PUNTO,
      alto - ESPESOR * 0.55 - RADIO_DEL_PUNTO,
      x0 + ANCHO_DEL_CUERPO + MARGEN_DEL_PUNTO / 2 + RADIO_DEL_PUNTO,
      alto - ESPESOR * 0.55 + RADIO_DEL_PUNTO,
      alto,
    ),
  }
}

/** Los segmentos que enciende cada glifo. */
const SEGMENTOS_POR_GLIFO: Readonly<Record<GlifoLeido, readonly Segmento[]>> = Object.freeze({
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'g', 'e', 'd'],
  '3': ['a', 'b', 'g', 'c', 'd'],
  '4': ['f', 'g', 'b', 'c'],
  '5': ['a', 'f', 'g', 'c', 'd'],
  '6': ['a', 'f', 'g', 'e', 'c', 'd'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
  menos: ['g'],
  vacio: [],
  desconocido: [],
})

/** Los segmentos que enciende un glifo; el desconocido no enciende ninguno. */
export function segmentosDeGlifo(glifo: GlifoLeido): readonly Segmento[] {
  return SEGMENTOS_POR_GLIFO[glifo]
}

/** El patrón de siete bits de unos segmentos encendidos: `a` es el bit menos significativo. */
export function patronDe(encendidos: readonly Segmento[]): number {
  let patron = 0
  for (const segmento of encendidos) {
    patron |= 1 << SEGMENTOS.indexOf(segmento)
  }
  return patron
}

/**
 * El patrón de siete bits contra el glifo que lo dibuja.
 *
 * Un patrón que no es de ningún glifo —por ejemplo `a` y `b` solos— **no se
 * adivina**: queda desconocido. Y como un patrón repetido sería una tabla
 * ambigua, se revisa al armarse.
 */
const GLIFO_POR_PATRON: ReadonlyMap<number, GlifoLeido> = (() => {
  const tabla = new Map<number, GlifoLeido>()
  for (const glifo of GLIFOS_LEIDOS) {
    if (glifo === 'desconocido') {
      continue
    }
    const patron = patronDe(SEGMENTOS_POR_GLIFO[glifo])
    const previo = tabla.get(patron)
    if (previo !== undefined) {
      throw new Error(`«${glifo}» y «${previo}» dibujan el mismo patrón de siete segmentos.`)
    }
    tabla.set(patron, glifo)
  }
  return tabla
})()

/** Traduce un patrón de siete bits al glifo que lo dibuja, o a desconocido. */
export function glifoDePatron(patron: number): GlifoLeido {
  return GLIFO_POR_PATRON.get(patron) ?? 'desconocido'
}
