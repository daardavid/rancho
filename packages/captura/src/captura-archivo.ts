/**
 * El archivo de captura: lo que una báscula mandó, guardado para mandarlo.
 *
 * El problema que resuelve: nadie sabe qué manda la báscula de David, y para
 * averiguarlo hace falta que David grabe lo que sale del cable y lo mande. El
 * archivo tiene que poder abrirse con el Bloc de notas, caber en un mensaje y
 * no confundir un byte con una letra.
 *
 * Formato, en texto:
 *
 * ```text
 * # Captura de la báscula de la manga
 * peso_conocido: 352.4
 * velocidad: 9600
 * nota: animal de prueba, plataforma quieta
 * ---
 * Q,352.500,kg\r\n
 * Q,352.500,kg\r\n
 * M,349.100,kg\r\n
 * ```
 *
 * - El encabezado va antes de la línea `---`; cada línea es `clave: valor`.
 *   Las líneas que empiezan con `#` y las vacías se ignoran.
 * - Después de `---` van los bytes **con escapes**, como en `textoAConBytes`:
 *   `\r`, `\n`, `\t`, `\\` y `\xHH` para cualquier otro byte.
 * - Los saltos de línea **del archivo** son de acomodo: no son bytes del
 *   aparato. Para que la captura tenga un retorno de carro hay que escribir
 *   `\r`, no apretar Enter.
 *
 * Claves del encabezado:
 *
 * | Clave | Qué es |
 * | --- | --- |
 * | `peso_conocido` | El peso que se puso en la plataforma, en kilos (`352.4`). Opcional. |
 * | `velocidad` | La velocidad del puerto con la que se grabó, en baudios. Opcional; **no se puede deducir de los bytes**. |
 * | `nota` | Texto libre para David. Opcional y no se usa para detectar. |
 *
 * Un archivo sin `---` y sin encabezado se toma entero como bytes.
 */

import { textoAConBytes } from './perfil'

export type CapturaDeArchivo = {
  /** Kilos como texto, tal como venían en `peso_conocido`. `null` si no había. */
  readonly pesoConocidoKilos: string | null
  /** Baudios con los que se grabó. `null` si no se anotó. */
  readonly velocidad: number | null
  readonly nota: string | null
  readonly bytes: Uint8Array
}

export class CapturaInvalidaError extends Error {
  readonly linea: number | null

  constructor(mensaje: string, linea: number | null = null) {
    super(linea === null ? mensaje : `Línea ${linea}: ${mensaje}`)
    this.name = 'CapturaInvalidaError'
    this.linea = linea
  }
}

const MARCA_DE_BYTES = '---'
const CLAVES_CONOCIDAS = ['peso_conocido', 'velocidad', 'nota'] as const
type ClaveConocida = (typeof CLAVES_CONOCIDAS)[number]

function esClaveConocida(clave: string): clave is ClaveConocida {
  return (CLAVES_CONOCIDAS as readonly string[]).includes(clave)
}

/** Si la línea parece un encabezado: `clave:` con una clave del formato. */
function pareceEncabezado(linea: string): boolean {
  const dosPuntos = linea.indexOf(':')
  if (dosPuntos <= 0) {
    return false
  }
  return esClaveConocida(linea.slice(0, dosPuntos).trim().toLowerCase())
}

function partirEnLineas(texto: string): string[] {
  return texto.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
}

function leerVelocidad(valor: string, linea: number): number {
  const limpio = valor.trim()
  if (!/^\d+$/.test(limpio)) {
    throw new CapturaInvalidaError(
      `«velocidad» tiene que ser un número entero de baudios; recibí «${limpio}».`,
      linea,
    )
  }
  const numero = Number(limpio)
  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new CapturaInvalidaError(`«velocidad» tiene que ser mayor que cero; recibí «${limpio}».`, linea)
  }
  return numero
}

/**
 * Lee el archivo de captura.
 *
 * Un error se lanza con la línea y un mensaje en español: un archivo de
 * captura mal hecho es un error de quien lo mandó, no un perfil que no
 * coincide, y merece decir en qué línea está el problema.
 */
export function leerCapturaDeArchivo(texto: string): CapturaDeArchivo {
  const lineas = partirEnLineas(texto)
  const indiceDeMarca = lineas.findIndex((linea) => linea.trim() === MARCA_DE_BYTES)

  let pesoConocidoKilos: string | null = null
  let velocidad: number | null = null
  let nota: string | null = null

  if (indiceDeMarca < 0) {
    const encabezadoSinMarca = lineas.findIndex((linea) => pareceEncabezado(linea.trim()))
    if (encabezadoSinMarca >= 0) {
      throw new CapturaInvalidaError(
        `el encabezado no cierra: falta la línea «${MARCA_DE_BYTES}» antes de los bytes.`,
        encabezadoSinMarca + 1,
      )
    }

    return { pesoConocidoKilos: null, velocidad: null, nota: null, bytes: codificar(lineas, 1) }
  }

  for (let indice = 0; indice < indiceDeMarca; indice += 1) {
    const linea = lineas[indice] ?? ''
    const limpia = linea.trim()

    if (limpia === '' || limpia.startsWith('#')) {
      continue
    }

    const dosPuntos = limpia.indexOf(':')
    if (dosPuntos <= 0) {
      throw new CapturaInvalidaError(
        `no entiendo «${limpia}». El encabezado va como «clave: valor», por ejemplo «peso_conocido: 352.4».`,
        indice + 1,
      )
    }

    const clave = limpia.slice(0, dosPuntos).trim().toLowerCase()
    const valor = limpia.slice(dosPuntos + 1).trim()

    if (!esClaveConocida(clave)) {
      throw new CapturaInvalidaError(
        `«${clave}» no es una clave del encabezado; son ${CLAVES_CONOCIDAS.join(', ')}.`,
        indice + 1,
      )
    }

    switch (clave) {
      case 'peso_conocido':
        if (valor === '') {
          throw new CapturaInvalidaError('«peso_conocido» quedó vacío.', indice + 1)
        }
        pesoConocidoKilos = valor
        break
      case 'velocidad':
        velocidad = leerVelocidad(valor, indice + 1)
        break
      case 'nota':
        nota = valor === '' ? null : valor
        break
    }
  }

  const cuerpo = lineas.slice(indiceDeMarca + 1)
  return {
    pesoConocidoKilos,
    velocidad,
    nota,
    bytes: codificar(cuerpo, indiceDeMarca + 2),
  }
}

/**
 * Los bytes del cuerpo. Los saltos de línea del archivo son de acomodo: se
 * quitan, y lo que vale son los escapes.
 */
function codificar(lineas: readonly string[], primeraLinea: number): Uint8Array {
  const piezas: number[] = []

  for (let indice = 0; indice < lineas.length; indice += 1) {
    const linea = lineas[indice] ?? ''
    if (linea.trim() === '') {
      continue
    }

    try {
      const bytes = textoAConBytes(linea)
      for (const byte of bytes) {
        piezas.push(byte)
      }
    } catch (error) {
      throw new CapturaInvalidaError(
        error instanceof Error ? error.message : 'no se pudo leer la línea',
        primeraLinea + indice,
      )
    }
  }

  return new Uint8Array(piezas)
}

/** Un byte como texto de escape: lo que se escribe en el archivo. */
export function escaparByte(byte: number): string {
  if (byte === 0x5c) {
    return '\\\\'
  }
  if (byte === 0x0d) {
    return '\\r'
  }
  if (byte === 0x0a) {
    return '\\n'
  }
  if (byte === 0x09) {
    return '\\t'
  }
  if (byte >= 0x20 && byte <= 0x7e) {
    return String.fromCharCode(byte)
  }
  return `\\x${byte.toString(16).padStart(2, '0')}`
}

/**
 * Los bytes en el texto de escape del formato. Sirve para armar una captura
 * con lo que un emulador mandó y para imprimir lo que no se reconoció.
 */
export function escaparBytes(bytes: Uint8Array): string {
  const piezas: string[] = []
  for (const byte of bytes) {
    piezas.push(escaparByte(byte))
  }
  return piezas.join('')
}

/**
 * Escribe una captura con el mismo formato que se lee. La usan las pruebas y
 * cualquier herramienta que grabe bytes: lo que se escribe se puede volver a
 * leer y da exactamente los mismos bytes.
 */
export function escribirCapturaDeArchivo(
  captura: CapturaDeArchivo & { readonly comentario?: string | undefined },
): string {
  const lineas: string[] = []

  if (captura.comentario !== undefined) {
    for (const linea of captura.comentario.split('\n')) {
      lineas.push(`# ${linea}`)
    }
  }
  if (captura.pesoConocidoKilos !== null) {
    lineas.push(`peso_conocido: ${captura.pesoConocidoKilos}`)
  }
  if (captura.velocidad !== null) {
    lineas.push(`velocidad: ${String(captura.velocidad)}`)
  }
  if (captura.nota !== null) {
    lineas.push(`nota: ${captura.nota.replace(/[\r\n]+/g, ' ')}`)
  }

  lineas.push(MARCA_DE_BYTES)

  /**
   * Los bytes van en un renglón por mensaje cuando el aparato corta con un
   * final de línea: así se lee qué mandó, trama por trama. El contenido es el
   * mismo: cada renglón del archivo lleva sus propios `\r` y `\n` escapados.
   */
  let desde = 0
  let indice = 0
  while (indice < captura.bytes.length) {
    const byte = captura.bytes[indice]

    if (byte === 0x0a) {
      lineas.push(escaparBytes(captura.bytes.subarray(desde, indice + 1)))
      desde = indice + 1
    } else if (byte === 0x0d && captura.bytes[indice + 1] === 0x0a) {
      indice += 1
      lineas.push(escaparBytes(captura.bytes.subarray(desde, indice + 1)))
      desde = indice + 1
    }

    indice += 1
  }

  if (desde < captura.bytes.length) {
    lineas.push(escaparBytes(captura.bytes.subarray(desde)))
  }

  return `${lineas.join('\n')}\n`
}
