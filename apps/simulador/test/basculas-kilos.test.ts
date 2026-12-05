import { describe, expect, it } from 'vitest'

import {
  decimalesDeGraduacion,
  esGraduacionMostrable,
  GRADUACIONES_VALIDAS,
  gramosDeKilosTexto,
  redondearAGraduacion,
  textoDeGramos,
} from '../src/basculas/kilos'

describe('gramos y graduación', () => {
  it('lee los kilos que escribe una persona', () => {
    expect(gramosDeKilosTexto('352.4')).toBe(352_400n)
    expect(gramosDeKilosTexto('352.400')).toBe(352_400n)
    expect(gramosDeKilosTexto('352')).toBe(352_000n)
    expect(gramosDeKilosTexto(' 18.05 ')).toBe(18_050n)
  })

  it('rechaza lo que no es un peso', () => {
    for (const texto of ['352,4', '3.5e2', '351.', '.5', '-12.5', '']) {
      expect(() => gramosDeKilosTexto(texto)).toThrow()
    }
  })

  it('redondea a la graduación hacia arriba en la mitad', () => {
    expect(redondearAGraduacion(352_449n, 100)).toBe(352_400n)
    expect(redondearAGraduacion(352_450n, 100)).toBe(352_500n)
    expect(redondearAGraduacion(352_549n, 100)).toBe(352_500n)
    expect(redondearAGraduacion(352_400n, 1000)).toBe(352_000n)
    expect(redondearAGraduacion(352_500n, 1000)).toBe(353_000n)
  })

  it('redondea los negativos sin perder el signo', () => {
    expect(redondearAGraduacion(-352_450n, 100)).toBe(-352_500n)
  })

  it('escribe tantos decimales como admite la graduación', () => {
    expect(textoDeGramos(352_500n, 0)).toBe('352')
    expect(textoDeGramos(352_500n, 1)).toBe('352.5')
    expect(textoDeGramos(352_400n, 1)).toBe('352.4')
    expect(textoDeGramos(352_400n, 2)).toBe('352.40')
    expect(textoDeGramos(352_480n, 3)).toBe('352.480')
  })

  it('una graduación con más precisión que la milésima no tiene texto', () => {
    expect(esGraduacionMostrable(1000)).toBe(true)
    expect(esGraduacionMostrable(500)).toBe(true)
    expect(esGraduacionMostrable(200)).toBe(true)
    expect(esGraduacionMostrable(1)).toBe(true)
    expect(esGraduacionMostrable(3)).toBe(false)
    expect(esGraduacionMostrable(7)).toBe(false)
    expect(esGraduacionMostrable(0)).toBe(false)
  })

  it('los decimales salen de la graduación, y las válidas caben en tres', () => {
    for (const graduacion of GRADUACIONES_VALIDAS) {
      const decimales = decimalesDeGraduacion(graduacion)
      expect(decimales).toBeGreaterThanOrEqual(0)
      expect(decimales).toBeLessThanOrEqual(3)
      expect(esGraduacionMostrable(graduacion)).toBe(true)
    }
    expect(decimalesDeGraduacion(1000)).toBe(0)
    expect(decimalesDeGraduacion(500)).toBe(1)
    expect(decimalesDeGraduacion(200)).toBe(1)
    expect(decimalesDeGraduacion(100)).toBe(1)
    expect(decimalesDeGraduacion(50)).toBe(2)
    expect(decimalesDeGraduacion(5)).toBe(3)
    expect(decimalesDeGraduacion(1)).toBe(3)
  })

  it('un texto negativo no es un peso anotable y se rechaza al escribirlo', () => {
    expect(() => textoDeGramos(-1n, 1)).toThrow(/negativos/)
  })
})
