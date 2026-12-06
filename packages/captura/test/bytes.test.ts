import { describe, expect, it } from 'vitest'

import { codificarTexto, decodificarBytes } from '../src/bytes'

describe('bytes a texto', () => {
  it('mapea un byte a un carácter sin interpretar juego de 8 bits', () => {
    expect(decodificarBytes(new Uint8Array([0x53, 0x54, 0x2c]))).toBe('ST,')
    expect(decodificarBytes(new Uint8Array([0x00, 0x7f, 0xa0]))).toBe('\u0000\u007f\u00a0')
  })

  it('lee un texto largo en bloques sin romper el resultado', () => {
    const largo = 'ST,351.5,kg\r\n'.repeat(1000)
    expect(decodificarBytes(codificarTexto(largo))).toBe(largo)
  })

  it('ida y vuelta de bytes', () => {
    const bytes = new Uint8Array([0x0d, 0x0a, 0x50, 0x45, 0x53, 0x4f])
    expect([...codificarTexto(decodificarBytes(bytes))]).toEqual([...bytes])
  })

  it('un carácter que no cabe en un byte es un error y no un byte cortado', () => {
    expect(() => codificarTexto('€')).toThrow(/no cabe en un byte/)
  })
})
