/**
 * Decir un número de arete en voz alta, en español de México (R-60).
 *
 * Es el espejo del lector de `@rancho/packages/captura/src/identidad/voz.ts`:
 * ese entiende «cuatro dos» y «cuarenta y dos», y este produce las dos formas.
 * Sirve para que el emulador de transcripción escriba lo que un vaquero diría,
 * no una cadena de dígitos que nadie dice.
 *
 * El emulador es del laboratorio: no reproduce acentos ni entonación, solo las
 * palabras. Las reglas de composición son las del español estándar.
 */

const DIGITOS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']

const ESPECIALES: Record<number, string> = {
  10: 'diez',
  11: 'once',
  12: 'doce',
  13: 'trece',
  14: 'catorce',
  15: 'quince',
  16: 'dieciséis',
  17: 'diecisiete',
  18: 'dieciocho',
  19: 'diecinueve',
  20: 'veinte',
  21: 'veintiuno',
  22: 'veintidós',
  23: 'veintitrés',
  24: 'veinticuatro',
  25: 'veinticinco',
  26: 'veintiséis',
  27: 'veintisiete',
  28: 'veintiocho',
  29: 'veintinueve',
}

const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']

const CENTENAS: Record<number, string> = {
  1: 'ciento',
  2: 'doscientos',
  3: 'trescientos',
  4: 'cuatrocientos',
  5: 'quinientos',
  6: 'seiscientos',
  7: 'setecientos',
  8: 'ochocientos',
  9: 'novecientos',
}

/**
 * El número escrito como se dice.
 *
 * Llega hasta 999 sin `mil`: los aretes que el emulador produce se dicen así y
 * un número más grande sería más largo que una frase de manga. Por arriba de
 * eso, el emulador prefiere decir dígito por dígito, que es lo que hace la
 * gente con un arete largo.
 */
export function enPalabras(numero: number): string {
  if (!Number.isInteger(numero) || numero < 0 || numero > 999) {
    throw new RangeError(`«${String(numero)}» no se dice como número de arete.`)
  }

  if (numero < 10) {
    return DIGITOS[numero] ?? ''
  }

  const especial = ESPECIALES[numero]
  if (especial !== undefined) {
    return especial
  }

  if (numero < 100) {
    const decena = Math.trunc(numero / 10)
    const unidad = numero % 10
    /** Una decena redonda no lleva unidad: «treinta», no «treinta y cero». */
    if (unidad === 0) {
      return DECENAS[decena] ?? ''
    }
    return `${DECENAS[decena] ?? ''} y ${DIGITOS[unidad] ?? ''}`
  }

  if (numero === 100) {
    return 'cien'
  }

  const centena = Math.trunc(numero / 100)
  const resto = numero % 100
  const prefijo = CENTENAS[centena] ?? ''
  return resto === 0 ? prefijo : `${prefijo} ${enPalabras(resto)}`
}

/** Los dígitos de un arete, uno por uno: `"042"` es «cero, cuatro, dos». */
export function digitoPorDigito(digitos: string): readonly string[] {
  return [...digitos].map((digito) => {
    const valor = Number(digito)
    if (!Number.isInteger(valor) || valor < 0 || valor > 9) {
      throw new RangeError(`«${digito}» no es un dígito de un arete.`)
    }
    return DIGITOS[valor] ?? ''
  })
}

/**
 * Un dígito distinto del que se dijo, elegido de forma determinista.
 *
 * Nunca devuelve el mismo dígito: el error tiene que cambiar el número o no es
 * un error. Los candidatos son los diez dígitos menos el actual, `0` incluido:
 * la función no recibe la posición del dígito y no sabe si era la primera, así
 * que un cero mal oído puede quedar de adelante.
 */
export function otroDigito(digito: string, elegir: (minimo: number, maximo: number) => number): string {
  const actual = Number(digito)
  const candidatos = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((valor) => valor !== actual)
  return String(candidatos[elegir(0, candidatos.length - 1)] ?? actual)
}
