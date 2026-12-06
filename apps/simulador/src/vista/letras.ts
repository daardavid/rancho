/**
 * Letras para el arete de la cámara de la manga (R-69).
 *
 * La cámara que va arriba de la manga tiene que mostrar el arete del animal con
 * el texto sintético de la verdad: el mismo arete que trae `verdad.jsonl`. Su
 * lectura por cámara queda para otro incremento, así que aquí no hay
 * reconocimiento de nada: solo se dibuja la placa con su número para que se vea
 * lo que la cámara ve.
 *
 * El dibujante es un mapa de bits de 5 × 7 puntos por letra. Se dibuja aquí, en
 * un arreglo de bytes, y no en un `canvas`: así la placa es determinista, se
 * puede probar sin navegador y no depende de la fuente que tenga la máquina.
 *
 * Lo que **no** es verdad: el color de la placa, su tamaño y su tipografía son
 * presentación del laboratorio. El número sí es el de la verdad.
 */

import type { ImagenEnGris } from '@rancho/captura'

/** Ancho de cada letra, en puntos. */
const ANCHO_DE_LETRA = 5
/** Alto de cada letra, en puntos. */
const ALTO_DE_LETRA = 7
/** Un punto de hueco entre letras. */
const HUECO_ENTRE_LETRAS = 1

/**
 * Las letras que caben en una placa de arete: mayúsculas, dígitos, el guion y el
 * espacio. Un carácter que no esté aquí se dibuja como un hueco y se marca con
 * `?` en `faltantes`, en vez de inventar una letra.
 */
const GLIFOS: Readonly<Record<string, readonly string[]>> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
}

/** Los grises de una placa de arete: el metal, el marco y la tinta del número. */
const GRIS_DE_LA_PLACA = 214
const GRIS_DEL_MARCO = 96
const GRIS_DE_LA_TINTA = 26

/** Cuántos puntos mide cada punto del mapa, con un poco de aire alrededor. */
const ESCALA_POR_OMISION = 3
/** Margen de la placa, en puntos del mapa. */
const MARGEN = 4
/** Cuántas letras caben en un renglón antes de bajar a la siguiente. */
const LETRAS_POR_RENGLON = 16

export type OpcionesDeArete = {
  /** Cuántos pixeles mide cada punto del mapa. Por omisión 3. */
  readonly escala?: number
  /** Cuántas letras caben en un renglón. Por omisión 16. */
  readonly letrasPorRenglon?: number
}

export type ImagenDeArete = {
  readonly imagen: ImagenEnGris
  /** Los caracteres que la placa no sabe dibujar; vacío cuando se dibujó todo. */
  readonly faltantes: readonly string[]
}

/**
 * Las letras de un arete repartidas en renglones.
 *
 * Se parte por cualquier carácter que no sea letra ni dígito —el guion del arete
 * sintético— para que un arete largo se lea sin cortar un número a la mitad.
 */
export function renglonesDeArete(texto: string, letrasPorRenglon = LETRAS_POR_RENGLON): readonly string[] {
  if (!Number.isInteger(letrasPorRenglon) || letrasPorRenglon < 1) {
    throw new RangeError(`Las letras por renglón tienen que ser un entero de 1 o más; recibí ${String(letrasPorRenglon)}.`)
  }

  const limpio = texto.trim().toUpperCase()
  if (limpio.length === 0) {
    return []
  }

  const partes = limpio.split(/[^A-Z0-9]+/).filter((parte) => parte.length > 0)
  const renglones: string[] = []
  for (const parte of partes) {
    let resto = parte
    while (resto.length > letrasPorRenglon) {
      renglones.push(resto.slice(0, letrasPorRenglon))
      resto = resto.slice(letrasPorRenglon)
    }
    if (resto.length > 0) {
      renglones.push(resto)
    }
  }
  return renglones
}

/**
 * Dibuja la placa de un arete: un rectángulo claro con marco oscuro y el número
 * en tinta oscura, renglón por renglón.
 *
 * El tamaño de la placa sale del texto, no de una constante: la cámara de la
 * manga encuadra la placa completa, y un arete de 32 caracteres necesita más
 * placa que uno de 3.
 */
export function dibujarArete(texto: string, opciones: OpcionesDeArete = {}): ImagenDeArete {
  const escala = opciones.escala ?? ESCALA_POR_OMISION
  if (!Number.isInteger(escala) || escala < 1) {
    throw new RangeError(`La escala de la placa tiene que ser un entero de 1 o más; recibí ${String(escala)}.`)
  }

  const letrasPorRenglon = opciones.letrasPorRenglon ?? LETRAS_POR_RENGLON
  const renglones = renglonesDeArete(texto, letrasPorRenglon)
  const faltantes = new Set<string>()
  for (const caracter of texto.toUpperCase()) {
    if (caracter.trim().length > 0 && GLIFOS[caracter] === undefined) {
      faltantes.add(caracter)
    }
  }

  const letrasDelRenglonMasLargo = renglones.reduce((maximo, renglon) => Math.max(maximo, renglon.length), 0)
  const anchoEnPuntos =
    MARGEN * 2 + Math.max(ANCHO_DE_LETRA, letrasDelRenglonMasLargo * (ANCHO_DE_LETRA + HUECO_ENTRE_LETRAS) - HUECO_ENTRE_LETRAS)
  const altoEnPuntos =
    MARGEN * 2 +
    Math.max(ALTO_DE_LETRA, renglones.length * (ALTO_DE_LETRA + 1) - 1)

  const ancho = anchoEnPuntos * escala
  const alto = altoEnPuntos * escala
  const pixeles = new Uint8Array(ancho * alto)

  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const borde = y < escala * 2 || y >= alto - escala * 2 || x < escala * 2 || x >= ancho - escala * 2
      pixeles[y * ancho + x] = borde ? GRIS_DEL_MARCO : GRIS_DE_LA_PLACA
    }
  }

  const pintarPunto = (puntoX: number, puntoY: number): void => {
    const desdeX = puntoX * escala
    const desdeY = puntoY * escala
    for (let dy = 0; dy < escala; dy += 1) {
      for (let dx = 0; dx < escala; dx += 1) {
        const x = desdeX + dx
        const y = desdeY + dy
        if (x >= 0 && x < ancho && y >= 0 && y < alto) {
          pixeles[y * ancho + x] = GRIS_DE_LA_TINTA
        }
      }
    }
  }

  renglones.forEach((renglon, indiceDelRenglon) => {
    const origenY = MARGEN + indiceDelRenglon * (ALTO_DE_LETRA + 1)
    for (let indice = 0; indice < renglon.length; indice += 1) {
      const caracter = renglon[indice] ?? ' '
      const glifo = GLIFOS[caracter]
      if (glifo === undefined) {
        continue
      }
      const origenX = MARGEN + indice * (ANCHO_DE_LETRA + HUECO_ENTRE_LETRAS)
      for (let renglonDelGlifo = 0; renglonDelGlifo < ALTO_DE_LETRA; renglonDelGlifo += 1) {
        const fila = glifo[renglonDelGlifo] ?? '00000'
        for (let columna = 0; columna < ANCHO_DE_LETRA; columna += 1) {
          if (fila[columna] === '1') {
            pintarPunto(origenX + columna, origenY + renglonDelGlifo)
          }
        }
      }
    }
  })

  return { imagen: { ancho, alto, pixeles }, faltantes: [...faltantes] }
}
