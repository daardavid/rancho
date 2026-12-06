import {
  LARGO_MAXIMO_DE_ARETE,
  type MotivoDeIdentidadNoLeida,
} from './identidad'

/**
 * Lector de aretes dichos en voz alta (R-60).
 *
 * Recibe el texto que ya transcribió el celular —no audio— y saca el arete que
 * el vaquero dijo: «cuatro dos» y «cuarenta y dos» son el mismo 42, «el cero
 * cuarenta y dos» conserva el cero que sí se dijo y «la pinta del ochenta y
 * siete» es 87. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Reglas que este lector no rompe:
 *
 * - **No completa ni recorta dígitos.** El cero que se dijo queda; el que no se
 *   dijo, no se inventa. Cuántos dígitos tiene un arete oficial es pregunta
 *   abierta (`OQ-ID-001`) y este archivo no la contesta.
 * - **Si no hay un número claro, no hay arete.** Devuelve el motivo, no un
 *   arete a medias: un arete inventado es peor que un peso sin animal.
 * - **Dígito por dígito o en número.** «cuatro dos» da 42 porque cada palabra
 *   es un número suelto y se pegan en orden; «cuarenta y dos» da 42 porque el
 *   español compone un solo número. La diferencia la decide la gramática, no
 *   una lista de aretes conocidos.
 * - **Las palabras de relleno se ignoran** («el», «la pinta del», «arete»,
 *   «es», «vaquero»), pero una palabra guía cambia qué número se toma: si el
 *   vaquero dijo «arete 1 2 3 4» y antes había otro número, manda el del arete.
 *
 * Lo que este lector **no** decide: si el arete dicho corresponde a un animal
 * del hato, ni qué hacer con dos frases seguidas. Eso es del emparejador
 * (R-61), que además conoce la historia de cada arete.
 */

/** Las palabras que anuncian el arete y por lo tanto mandan sobre el resto. */
const PALABRAS_GUIA: readonly string[] = ['arete', 'pinta', 'numero', 'marca']

/**
 * Palabras que hablan de una cantidad y no de una identidad. Sin palabra guía,
 * un número junto a una de ellas puede ser un conteo («subieron cuarenta y dos
 * animales») y no un arete: el lector lo marca como ambiguo en vez de adivinar.
 *
 * Es un supuesto del laboratorio; la frase típica del vaquero es solo el arete.
 */
const PALABRAS_DE_CANTIDAD: readonly string[] = [
  'animal',
  'animales',
  'becerro',
  'becerros',
  'cabezas',
  'dias',
  'kilo',
  'kilos',
  'lotes',
  'meses',
  'peso',
  'pesos',
  'vacas',
  'veces',
  'anos',
]

/** Palabras con las que el vaquero se corrige: lo que sigue es lo que vale. */
const PALABRAS_DE_CORRECCION: readonly string[] = [
  'perdon',
  'digo',
  'dije',
  'equivocado',
  'equivoco',
]

type Clase = 'unidad' | 'decena' | 'adolescente' | 'centena' | 'millar'

type Pieza = { readonly valor: number; readonly clase: Clase }

/** El orden de las clases dentro de un número: una clase solo sigue a otra mayor. */
const ORDEN: Record<Clase, number> = {
  unidad: 1,
  decena: 2,
  adolescente: 2,
  centena: 3,
  millar: 4,
}

const UNIDADES: Record<string, number> = {
  cero: 0,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
}

const ADOLESCENTES: Record<string, number> = {
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
}

const DECENAS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
}

const CENTENAS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  trescientos: 300,
  cuatrocientos: 400,
  quinientos: 500,
  seiscientos: 600,
  setecientos: 700,
  ochocientos: 800,
  novecientos: 900,
}

/** Minúsculas y sin acentos: así «veintidós» y «veintidos» son la misma palabra. */
function normalizarToken(token: string): string {
  return token
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/**
 * Parte el texto en tokens. Los signos de puntuación y los guiones separan
 * palabras; un número escrito con cifras queda como un solo token.
 */
function tokenizar(texto: string): string[] {
  return normalizarToken(texto)
    .replace(/[.,;:!?¡¿"'()]/g, ' ')
    .replace(/[-_/\\]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0)
}

function piezaDe(token: string): Pieza | null {
  const unidad = UNIDADES[token]
  if (unidad !== undefined) {
    return { valor: unidad, clase: 'unidad' }
  }
  const adolescente = ADOLESCENTES[token]
  if (adolescente !== undefined) {
    return { valor: adolescente, clase: 'adolescente' }
  }
  const decena = DECENAS[token]
  if (decena !== undefined) {
    return { valor: decena, clase: 'decena' }
  }
  const centena = CENTENAS[token]
  if (centena !== undefined) {
    return { valor: centena, clase: 'centena' }
  }
  if (token === 'mil') {
    return { valor: 1000, clase: 'millar' }
  }
  return null
}

/** Un grupo de tokens que forma un solo número, y dónde acabó en la lista. */
type NumeroLeido = {
  /** El valor numérico, sin ceros a la izquierda. */
  readonly valor: number
  /** El texto del número tal como se dijo: `"042"` conserva el cero. */
  readonly texto: string
  /** El índice del token donde sigue el texto. */
  readonly fin: number
}

/**
 * Lee un número a partir de la posición `inicio`.
 *
 * Acepta un número escrito con cifras (`"042"` se queda como `"042"`) o la
 * composición española: centenas, decenas, «y», unidades y «mil». Devuelve
 * `null` cuando el token no es un número.
 *
 * La composición es estricta a propósito: una unidad no sigue a otra unidad
 * («cuatro dos» son dos números, no 42 dentro de un solo grupo) y una unidad
 * después de una decena solo vale con la «y» («treinta y dos» sí, «treinta
 * dos» son 30 y 2). Así «cuatro dos» y «cuarenta y dos» llegan al mismo arete
 * por caminos distintos, que es justo lo que se quiere probar.
 */
function leerNumero(tokens: readonly string[], inicio: number): NumeroLeido | null {
  const primero = tokens[inicio]
  if (primero === undefined) {
    return null
  }

  if (/^\d+$/.test(primero)) {
    return { valor: Number(primero), texto: primero, fin: inicio + 1 }
  }

  let valor = 0
  let ultima: Clase | null = null
  let esperandoUnidad = false
  let fin = inicio
  /** Dónde terminaba el número antes de una «y» que se quedó sin unidad. */
  let finValido = inicio

  while (fin < tokens.length) {
    const token = tokens[fin]
    if (token === undefined) {
      break
    }

    if (token === 'y') {
      /** La «y» solo une una decena redonda con su unidad: «cuarenta y dos». */
      if (ultima === 'decena' && !esperandoUnidad) {
        esperandoUnidad = true
        fin += 1
        continue
      }
      break
    }

    const pieza = piezaDe(token)
    if (pieza === null) {
      break
    }

    if (pieza.clase === 'millar') {
      if (ultima === 'millar' || esperandoUnidad) {
        break
      }
      valor = valor === 0 ? 1000 : valor * 1000
      ultima = 'millar'
      fin += 1
      finValido = fin
      continue
    }

    if (esperandoUnidad) {
      /**
       * La unidad que sigue a la «y» tiene que ser un dígito de verdad: «cero» tras
       * «y» no existe en español («treinta y cero») y sumarlo en silencio dejaría
       * pasar una frase mal dicha como si fuera un número compuesto.
       */
      if (pieza.clase !== 'unidad' || pieza.valor === 0) {
        break
      }
      valor += pieza.valor
      esperandoUnidad = false
      ultima = 'unidad'
      fin += 1
      finValido = fin
      continue
    }

    if (ultima !== null) {
      if (ORDEN[pieza.clase] >= ORDEN[ultima]) {
        break
      }
      if (ultima === 'decena' && pieza.clase === 'unidad') {
        break
      }
    }

    valor += pieza.valor
    ultima = pieza.clase
    fin += 1
    finValido = fin
  }

  /**
   * Una «y» al final no suma nada («cuarenta y», sin la unidad): el número
   * vale lo que valía antes de la «y» y el texto sigue desde ahí.
   */
  if (finValido === inicio) {
    return null
  }

  return { valor, texto: String(valor), fin: finValido }
}

/**
 * Palabras que no cortan un grupo de números: son el relleno normal de una
 * frase hablada. «el cero, el cero, el cuatro» se dice con pausas y artículos,
 * y sigue siendo un arete dígito por dígito.
 */
const PALABRAS_DE_RELLENO: readonly string[] = [
  'a',
  'al',
  'ahi',
  'aqui',
  'bueno',
  'de',
  'del',
  'eh',
  'el',
  'era',
  'es',
  'esa',
  'ese',
  'eso',
  'esta',
  'este',
  'esto',
  'la',
  'las',
  'lo',
  'los',
  'mas',
  'muchachos',
  'no',
  'oye',
  'orale',
  'pues',
  'si',
  'son',
  'un',
  'una',
  'unos',
  'unas',
  'va',
  'vaquero',
  'ya',
]

/** Una palabra de relleno no corta el grupo; cualquier otra sí. */
function esRelleno(token: string): boolean {
  return PALABRAS_DE_RELLENO.includes(token)
}

type Grupo = {
  /** Los grupos de número pegados, en orden: `["cuarenta y dos", "3"]`. */
  readonly textos: readonly string[]
  /** El índice del token donde empieza el primer número. */
  readonly desde: number
}

/**
 * Junta los números en grupos.
 *
 * Un grupo son los números que se dijeron pegados, sin una palabra de contenido
 * en medio: «arete 1 2 3 4» es un grupo de cuatro números, «el cero, el cero, el
 * cuatro» es un grupo de tres porque los artículos son relleno y «el arete
 * cuarenta y dos, pesa trescientos veinte» son dos grupos: la palabra «pesa»
 * corta.
 *
 * Agrupar así es lo que evita que un peso dicho en la misma frase se pegue al
 * arete y produzca un número que nadie dijo. Los números y las palabras guía
 * también cortan: cada uno anuncia un número nuevo.
 */
function gruposDe(tokens: readonly string[]): Grupo[] {
  const grupos: Grupo[] = []
  let indice = 0
  let inicioDeGrupo: number | null = null
  let textos: string[] = []

  const cerrar = (): void => {
    if (inicioDeGrupo !== null && textos.length > 0) {
      grupos.push({ textos, desde: inicioDeGrupo })
    }
    inicioDeGrupo = null
    textos = []
  }

  while (indice < tokens.length) {
    const token = tokens[indice] ?? ''
    const lectura = leerNumero(tokens, indice)

    if (lectura !== null && lectura.fin > indice) {
      if (inicioDeGrupo === null) {
        inicioDeGrupo = indice
      }
      textos.push(lectura.texto)
      indice = lectura.fin
      continue
    }

    /**
     * Una palabra de relleno deja el grupo abierto; una de contenido, una guía
     * o una corrección lo cierra.
     */
    if (!esRelleno(token)) {
      cerrar()
    }
    indice += 1
  }

  cerrar()
  return grupos
}

/** El último token que sea una de las palabras dadas; `-1` si no hay ninguna. */
function ultimoIndice(tokens: readonly string[], palabras: readonly string[]): number {
  for (let indice = tokens.length - 1; indice >= 0; indice -= 1) {
    const token = tokens[indice]
    if (token !== undefined && palabras.includes(token)) {
      return indice
    }
  }
  return -1
}

/** Si la frase trae alguna de las palabras dadas. */
function contiene(tokens: readonly string[], palabras: readonly string[]): boolean {
  return tokens.some((token) => palabras.includes(token))
}

export type ResultadoDeAreteDicho =
  | {
    readonly ok: true
    /** El arete tal como se dijo, sin completar ni recortar. */
    readonly arete: string
    /** Qué tan claro salió el número, de 0 a 1. */
    readonly confianza: number
    /** Los grupos de número que se pegaron, para poder auditarlos. */
    readonly grupos: readonly string[]
  }
  | {
    readonly ok: false
    readonly motivo: MotivoDeIdentidadNoLeida
    readonly detalle: string
  }

/**
 * Saca el arete de una frase dicha en voz alta.
 *
 * Devuelve `ok: false` con su motivo —nunca un arete inventado— cuando el texto
 * está vacío, no trae ningún número, la frase se corrigió sin dejar un número
 * nuevo o el número puede ser una cantidad. El arete siempre es texto: un
 * número de arete grande no pierde dígitos por pasar por `number`.
 */
export function leerAreteDicho(texto: string): ResultadoDeAreteDicho {
  if (texto.trim().length === 0) {
    return { ok: false, motivo: 'texto-vacio', detalle: 'No se dijo nada.' }
  }

  const tokens = tokenizar(texto)
  const grupos = gruposDe(tokens)

  /** Una corrección manda: solo vale lo que se dijo después de ella. */
  const correccion = ultimoIndice(tokens, PALABRAS_DE_CORRECCION)
  const trasCorreccion =
    correccion >= 0 ? grupos.filter((grupo) => grupo.desde > correccion) : grupos

  if (correccion >= 0 && trasCorreccion.length === 0) {
    return {
      ok: false,
      motivo: 'correccion',
      detalle: 'Se corrigió la frase pero no quedó un número nuevo: no se sabe qué arete vale.',
    }
  }

  if (grupos.length === 0) {
    return {
      ok: false,
      motivo: 'sin-numero',
      detalle: 'La frase no trae ningún número: no hay arete que sacar.',
    }
  }

  const guia = ultimoIndice(tokens, PALABRAS_GUIA)
  const trasGuia = guia >= 0 ? trasCorreccion.filter((grupo) => grupo.desde > guia) : []
  const usados = trasGuia.length > 0 ? trasGuia : trasCorreccion

  if (guia < 0 && contiene(tokens, PALABRAS_DE_CANTIDAD)) {
    return {
      ok: false,
      motivo: 'ambiguo',
      detalle:
        'Hay un número junto a una cantidad y ninguna palabra que anuncie el arete: puede ser un conteo.',
    }
  }

  /**
   * Solo se toma el primer número de la frase (o el primero después de la
   * palabra guía). Un segundo número separado por una palabra es otra cosa: un
   * peso, una fecha o un conteo. Pegarlos sería inventar un arete que nadie
   * dijo, y el arete tiene que quedar tal como se dijo.
   */
  const primero = usados[0]
  if (primero === undefined) {
    return {
      ok: false,
      motivo: 'sin-numero',
      detalle: 'La frase no trae ningún número: no hay arete que sacar.',
    }
  }

  const arete = primero.textos.join('')

  if (arete.length > LARGO_MAXIMO_DE_ARETE) {
    return {
      ok: false,
      motivo: 'demasiado-largo',
      detalle: `El número que salió tiene ${arete.length} caracteres y un arete no pasa de ${LARGO_MAXIMO_DE_ARETE}.`,
    }
  }

  return {
    ok: true,
    arete,
    confianza: confianzaDe(primero.textos, guia >= 0, usados.length > 1),
    grupos: primero.textos,
  }
}

/**
 * La confianza del lector.
 *
 * Son supuestos del laboratorio, no medidas: un número compuesto de una sola
 * pieza es lo más claro que se oye; dígito por dígito es algo menos claro
 * porque cada palabra puede confundirse con otra; una mezcla es lo más frágil.
 * La palabra guía suma un poco porque anuncia que el número es el arete; un
 * segundo número en la frase resta, porque deja duda de si se tomó el bueno.
 */
function confianzaDe(
  textos: readonly string[],
  conGuia: boolean,
  hayMasNumeros: boolean,
): number {
  const todosDeUnDigito = textos.every((texto) => texto.length === 1)
  let confianza = 0.8
  if (textos.length === 1 && textos[0] !== undefined && textos[0].length > 1) {
    confianza = 0.95
  } else if (todosDeUnDigito) {
    confianza = 0.9
  }
  if (conGuia) {
    confianza = Math.min(0.98, confianza + 0.03)
  }
  if (hayMasNumeros) {
    confianza = Math.max(0.5, confianza - 0.1)
  }
  return Math.round(confianza * 100) / 100
}
