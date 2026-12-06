import { describe, expect, it } from 'vitest'

import { ejecutarCliRfid, NIVELES_DE_FALLA_DE_RFID } from '../src/rfid/index'

/** La CLI del bastón RFID emulado (R-62). */
describe('CLI del bastón RFID', () => {
  it('imprime una línea por animal y el total de lecturas', () => {
    const lineas: string[] = []
    const codigo = ejecutarCliRfid(['--animales', '4', '--semilla', '7', '--con-chip', '1'], {
      anunciar: (linea) => lineas.push(linea),
    })

    expect(codigo).toBe(0)
    expect(lineas[0]).toContain('4 animales')
    expect(lineas.some((linea) => linea.includes('animal-001'))).toBe(true)
    expect(lineas.at(-1)).toContain('líneas del bastón')
  })

  it('la misma semilla imprime lo mismo', () => {
    const primera: string[] = []
    const segunda: string[] = []
    ejecutarCliRfid(['--animales', '5', '--semilla', '11'], { anunciar: (l) => primera.push(l) })
    ejecutarCliRfid(['--animales', '5', '--semilla', '11'], { anunciar: (l) => segunda.push(l) })

    expect(segunda).toEqual(primera)
  })

  it('--con-chip 0 deja a todos sin chip y --con-chip 1 se los pone a todos', () => {
    const sinChip: string[] = []
    const conChip: string[] = []
    ejecutarCliRfid(['--animales', '3', '--semilla', '3', '--con-chip', '0'], {
      anunciar: (l) => sinChip.push(l),
    })
    ejecutarCliRfid(['--animales', '3', '--semilla', '3', '--con-chip', '1'], {
      anunciar: (l) => conChip.push(l),
    })

    expect(sinChip[0]).toContain('0 con chip')
    expect(sinChip.some((linea) => linea.includes('[sin-chip]'))).toBe(true)
    expect(conChip[0]).toContain('3 con chip')
  })

  it('el nivel difícil mete fallas y el nivel ninguna no', () => {
    const dificil: string[] = []
    const ninguna: string[] = []
    ejecutarCliRfid(['--animales', '40', '--semilla', '5', '--fallas', 'dificil', '--con-chip', '1'], {
      anunciar: (l) => dificil.push(l),
    })
    ejecutarCliRfid(['--animales', '40', '--semilla', '5', '--fallas', 'ninguna', '--con-chip', '1'], {
      anunciar: (l) => ninguna.push(l),
    })

    expect(dificil.some((linea) => linea.includes('['))).toBe(true)
    expect(ninguna.some((linea) => linea.includes('['))).toBe(false)
  })

  it('--ayuda explica el uso', () => {
    const lineas: string[] = []
    expect(ejecutarCliRfid(['--ayuda'], { anunciar: (l) => lineas.push(l) })).toBe(0)
    expect(lineas[0]).toContain('Bastón RFID')
  })

  it('un argumento desconocido o un nivel que no existe fallan', () => {
    expect(() => ejecutarCliRfid(['--loquesea'], { anunciar: () => {} })).toThrow()
    expect(() => ejecutarCliRfid(['--fallas', 'imposible'], { anunciar: () => {} })).toThrow()
    expect(() => ejecutarCliRfid(['--animales', '9999'], { anunciar: () => {} })).toThrow()
    expect(() => ejecutarCliRfid(['--con-chip', '2'], { anunciar: () => {} })).toThrow()
  })

  it('los tres niveles existen', () => {
    expect(Object.keys(NIVELES_DE_FALLA_DE_RFID)).toEqual(['ninguna', 'normal', 'dificil'])
  })
})
