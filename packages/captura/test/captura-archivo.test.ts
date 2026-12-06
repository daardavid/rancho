import { describe, expect, it } from 'vitest'

import {
  CapturaInvalidaError,
  escaparBytes,
  escribirCapturaDeArchivo,
  leerCapturaDeArchivo,
} from '../src/captura-archivo'

/**
 * El formato de captura (R-55).
 *
 * Lo que se afirma: lo que se escribe se puede volver a leer y da los mismos
 * bytes, los escapes son los de `textoAConBytes`, y un archivo mal hecho dice
 * en qué línea está el problema en vez de leerse como basura.
 */

function bytesDe(texto: string): Uint8Array {
  return new TextEncoder().encode(texto)
}

function textoDe(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes)
}

describe('el archivo de captura se lee y se escribe sin perder bytes', () => {
  it('lee encabezado y bytes con escapes', () => {
    const archivo = [
      '# prueba',
      'peso_conocido: 352.4',
      'velocidad: 9600',
      'nota: animal de prueba',
      '---',
      'ST,351.500,kg\\r\\n',
      'ST,351.500,kg\\r\\n',
    ].join('\n')

    const captura = leerCapturaDeArchivo(archivo)

    expect(captura.pesoConocidoKilos).toBe('352.4')
    expect(captura.velocidad).toBe(9600)
    expect(captura.nota).toBe('animal de prueba')
    expect(textoDe(captura.bytes)).toBe('ST,351.500,kg\r\nST,351.500,kg\r\n')
  })

  it('los saltos de línea del archivo no son bytes del aparato', () => {
    const captura = leerCapturaDeArchivo('---\nA\\r\nB\\r\n')

    expect(textoDe(captura.bytes)).toBe('A\rB\r')
  })

  it('un archivo sin encabezado se toma entero como bytes', () => {
    const captura = leerCapturaDeArchivo('Q,1.000,kg\\r\\n')

    expect(captura.pesoConocidoKilos).toBeNull()
    expect(textoDe(captura.bytes)).toBe('Q,1.000,kg\r\n')
  })

  it('lo escrito se vuelve a leer con los mismos bytes y el mismo encabezado', () => {
    const original = bytesDe('Q,352.500,kg\r\nM,349.100,kg\r\n\x03\x07')

    const texto = escribirCapturaDeArchivo({
      pesoConocidoKilos: '352.4',
      velocidad: 4800,
      nota: 'con bytes raros',
      bytes: original,
    })

    const releida = leerCapturaDeArchivo(texto)

    expect(releida.pesoConocidoKilos).toBe('352.4')
    expect(releida.velocidad).toBe(4800)
    expect(releida.nota).toBe('con bytes raros')
    expect([...releida.bytes]).toEqual([...original])
  })

  it('los escapes cubren los bytes que no son letra', () => {
    expect(escaparBytes(new Uint8Array([0x0d, 0x0a, 0x09, 0x5c, 0x03, 0x41]))).toBe(
      '\\r\\n\\t\\\\\\x03A',
    )
  })

  it('una captura con un escape que no existe dice la línea', () => {
    expect(() => leerCapturaDeArchivo('---\nA\\qB\n')).toThrow(CapturaInvalidaError)
    expect(() => leerCapturaDeArchivo('---\nA\\qB\n')).toThrow(/Línea 2/)
  })

  it('un encabezado sin la marca de bytes se rechaza', () => {
    expect(() => leerCapturaDeArchivo('peso_conocido: 352.4\nST,1.000,kg\\r\\n')).toThrow(
      /falta la línea «---»/,
    )
  })

  it('una clave que no existe se rechaza nombrando las que sí', () => {
    expect(() => leerCapturaDeArchivo('marca: X\n---\nA\\r\n')).toThrow(/peso_conocido, velocidad, nota/)
  })

  it('una velocidad que no es un número se rechaza', () => {
    expect(() => leerCapturaDeArchivo('velocidad: rápido\n---\nA\\r\n')).toThrow(/velocidad/)
  })

  it('un peso conocido vacío se rechaza', () => {
    expect(() => leerCapturaDeArchivo('peso_conocido:\n---\nA\\r\n')).toThrow(/quedó vacío/)
  })
})
