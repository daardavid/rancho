import { describe, expect, it } from 'vitest'

import { crearAzar } from '../src/azar'

function secuencia(semilla: number, cuantos: number): number[] {
  const azar = crearAzar(semilla)
  return Array.from({ length: cuantos }, () => azar.siguiente())
}

describe('generador con semilla', () => {
  it('con la misma semilla da la misma secuencia', () => {
    expect(secuencia(7, 25)).toEqual(secuencia(7, 25))
  })

  it('con semillas distintas da secuencias distintas', () => {
    expect(secuencia(7, 25)).not.toEqual(secuencia(8, 25))
  })

  it('es reproducible aunque las llamadas se intercalen', () => {
    const primera = crearAzar(2026)
    const segunda = crearAzar(2026)
    for (let i = 0; i < 10; i += 1) {
      expect(primera.siguiente()).toBe(segunda.siguiente())
    }
  })

  it('entrega números en [0, 1) y no repite siempre el mismo', () => {
    const valores = secuencia(1, 200)
    for (const valor of valores) {
      expect(valor).toBeGreaterThanOrEqual(0)
      expect(valor).toBeLessThan(1)
    }
    expect(new Set(valores).size).toBeGreaterThan(150)
  })

  it('el entero cae dentro del rango y es reproducible', () => {
    const uno = crearAzar(42)
    const otro = crearAzar(42)
    for (let i = 0; i < 100; i += 1) {
      const valor = uno.entero(3, 9)
      expect(Number.isInteger(valor)).toBe(true)
      expect(valor).toBeGreaterThanOrEqual(3)
      expect(valor).toBeLessThanOrEqual(9)
      expect(valor).toBe(otro.entero(3, 9))
    }
  })

  it('elegir de una lista es reproducible', () => {
    const lista = ['a', 'b', 'c'] as const
    const uno = crearAzar(5)
    const otro = crearAzar(5)
    const primeros = Array.from({ length: 20 }, () => uno.elegir(lista))
    const segundos = Array.from({ length: 20 }, () => otro.elegir(lista))
    expect(primeros).toEqual(segundos)
    for (const elegido of primeros) {
      expect(lista).toContain(elegido)
    }
  })

  it('rechaza una semilla que no es entero de 0 a 4294967295', () => {
    expect(() => crearAzar(1.5)).toThrow(/semilla/)
    expect(() => crearAzar(-1)).toThrow(/semilla/)
    expect(() => crearAzar(0x1_0000_0000)).toThrow(/semilla/)
  })

  it('rechaza un rango inválido y una lista vacía', () => {
    const azar = crearAzar(0)
    expect(() => azar.entero(9, 3)).toThrow(/Rango inválido/)
    expect(() => azar.elegir([])).toThrow(/lista vacía/)
  })
})
