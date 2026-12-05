/**
 * Bytes a texto, un byte por carácter.
 *
 * Un indicador manda ASCII: números, letras, signos y control. Mapear byte a
 * carácter sin interpretar juegos de 8 bits es lo correcto para separar
 * mensajes y leer números, y no depende de que el entorno traiga `TextDecoder`
 * (este paquete corre en Node, en el navegador y en pruebas sin él).
 */

export function decodificarBytes(bytes: Uint8Array): string {
  const pedazos: string[] = []
  /** El `apply` tiene un límite de argumentos; se corta en bloques. */
  const TAMANO_DEL_BLOQUE = 4096

  for (let inicio = 0; inicio < bytes.length; inicio += TAMANO_DEL_BLOQUE) {
    const bloque = bytes.subarray(inicio, inicio + TAMANO_DEL_BLOQUE)
    pedazos.push(String.fromCharCode(...bloque))
  }

  return pedazos.join('')
}

/** Texto a bytes con un byte por carácter. Falla si un carácter no cabe. */
export function codificarTexto(texto: string): Uint8Array {
  const bytes: number[] = []

  for (const caracter of texto) {
    const codigo = caracter.codePointAt(0)
    if (codigo === undefined || codigo > 0xff) {
      throw new RangeError(`«${caracter}» no cabe en un byte`)
    }
    bytes.push(codigo)
  }

  return new Uint8Array(bytes)
}
