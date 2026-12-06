import { describe, expect, it } from 'vitest'

import { ejecutarCliVoz, NIVELES_DE_FALLA } from '../src/voz/index'

/** La CLI de la transcripción emulada (R-60). */
describe('CLI de transcripción', () => {
  it('imprime una línea por animal y el total de transcripciones', () => {
    const lineas: string[] = []
    const codigo = ejecutarCliVoz(['--animales', '4', '--semilla', '7'], {
      anunciar: (linea) => lineas.push(linea),
    })

    expect(codigo).toBe(0)
    expect(lineas[0]).toContain('4 animales')
    expect(lineas.some((linea) => linea.includes('animal-001'))).toBe(true)
    expect(lineas.at(-1)).toContain('líneas de transcripción')
  })

  it('la misma semilla imprime lo mismo', () => {
    const primera: string[] = []
    const segunda: string[] = []
    ejecutarCliVoz(['--animales', '5', '--semilla', '11'], { anunciar: (l) => primera.push(l) })
    ejecutarCliVoz(['--animales', '5', '--semilla', '11'], { anunciar: (l) => segunda.push(l) })

    expect(segunda).toEqual(primera)
  })

  it('el nivel difícil mete fallas y el nivel ninguna no', () => {
    const dificil: string[] = []
    const ninguna: string[] = []
    ejecutarCliVoz(['--animales', '30', '--semilla', '3', '--fallas', 'dificil'], {
      anunciar: (l) => dificil.push(l),
    })
    ejecutarCliVoz(['--animales', '30', '--semilla', '3', '--fallas', 'ninguna'], {
      anunciar: (l) => ninguna.push(l),
    })

    expect(dificil.some((linea) => linea.includes('['))).toBe(true)
    expect(ninguna.some((linea) => linea.includes('['))).toBe(false)
  })

  it('--ayuda explica el uso', () => {
    const lineas: string[] = []
    expect(ejecutarCliVoz(['--ayuda'], { anunciar: (l) => lineas.push(l) })).toBe(0)
    expect(lineas[0]).toContain('Transcripción emulada')
  })

  it('un argumento desconocido o un nivel que no existe fallan', () => {
    expect(() => ejecutarCliVoz(['--loquesea'], { anunciar: () => {} })).toThrow()
    expect(() => ejecutarCliVoz(['--fallas', 'imposible'], { anunciar: () => {} })).toThrow()
    expect(() => ejecutarCliVoz(['--animales', '9999'], { anunciar: () => {} })).toThrow()
  })

  it('los tres niveles existen', () => {
    expect(Object.keys(NIVELES_DE_FALLA)).toEqual(['ninguna', 'normal', 'dificil'])
  })
})
