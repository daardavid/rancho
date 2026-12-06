import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ejecutarCliPantalla } from '../src/pantalla/cli'
/**
 * La CLI de la pantalla emulada (R-57), en una carpeta temporal.
 *
 * Se prueba la función, no el proceso: `ejecutarCliPantalla` devuelve el código
 * de salida y escribe las fotos, así que la prueba mira los archivos. La carpeta
 * real (`.datos/pantalla/`) no se toca, para no dejar basura ni depender de si
 * ya existe.
 */

const carpetas: string[] = []

function carpetaTemporal(): string {
  const carpeta = mkdtempSync(join(tmpdir(), 'rancho-pantalla-'))
  carpetas.push(carpeta)
  return carpeta
}

afterEach(() => {
  for (const carpeta of carpetas.splice(0)) {
    rmSync(carpeta, { recursive: true, force: true })
  }
})

describe('la CLI de la pantalla', () => {
  /**
   * Estas pruebas dibujan fotos de verdad, y el corredor las comparte con las
   * corridas de sesión, que tardan minutos de CPU. El plazo por omisión de 5 s
   * se pasa por la carga, no por un fallo: por eso cada una declara el suyo.
   */
  const PLAZO_MS = 60_000

  it('guarda las fotos con su verdad al lado y termina en cero', () => {
    const carpeta = carpetaTemporal()
    const lineas: string[] = []
    const codigo = ejecutarCliPantalla([], {
      carpeta,
      anunciar: (linea) => lineas.push(linea),
    })

    expect(codigo).toBe(0)
    expect(lineas.some((linea) => linea.includes('fotos en'))).toBe(true)

    const pgm = join(carpeta, 'limpia-led.pgm')
    expect(existsSync(pgm)).toBe(true)
    expect(readFileSync(pgm).subarray(0, 3).toString('latin1')).toBe('P5\n')

    const verdad = JSON.parse(readFileSync(join(carpeta, 'limpia-led.json'), 'utf8')) as {
      texto: string
      estilo: string
      semilla: number
    }
    expect(verdad.texto).toBe('352.4')
    expect(verdad.estilo).toBe('led')
    expect(verdad.semilla).toBe(1)
  }, PLAZO_MS)

  it('con --png escribe PNG en vez de PGM', () => {
    const carpeta = carpetaTemporal()
    expect(ejecutarCliPantalla(['--png', '--estilo', 'lcd'], { carpeta, anunciar: () => {} })).toBe(0)

    expect(existsSync(join(carpeta, 'limpia-lcd.png'))).toBe(true)
    expect(existsSync(join(carpeta, 'limpia-lcd.pgm'))).toBe(false)
    expect(existsSync(join(carpeta, 'ruido.png'))).toBe(false)

    const png = readFileSync(join(carpeta, 'limpia-lcd.png'))
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  }, PLAZO_MS)

  it('--semilla y --texto cambian las fotos y quedan en la verdad', () => {
    const carpeta = carpetaTemporal()
    expect(
      ejecutarCliPantalla(['--semilla', '99', '--texto', '77.7', '--estilo', 'led'], {
        carpeta,
        anunciar: () => {},
      }),
    ).toBe(0)

    const verdad = JSON.parse(readFileSync(join(carpeta, 'limpia-led.json'), 'utf8')) as {
      texto: string
      semilla: number
    }
    expect(verdad.texto).toBe('77.7')
    expect(verdad.semilla).toBe(99)
  }, PLAZO_MS)

  it('--ayuda imprime cómo se usa y no escribe nada', () => {
    const carpeta = carpetaTemporal()
    const lineas: string[] = []
    expect(ejecutarCliPantalla(['--ayuda'], { carpeta, anunciar: (linea) => lineas.push(linea) })).toBe(
      0,
    )
    expect(lineas.join('\n')).toContain('npm run sim:pantalla')
    expect(existsSync(join(carpeta, 'limpia-led.pgm'))).toBe(false)
  }, PLAZO_MS)

  it('un argumento que no conoce falla con un error que dice cuál', () => {
    expect(() => ejecutarCliPantalla(['--colores'], { carpeta: carpetaTemporal() })).toThrow(
      /No conozco el argumento/,
    )
  }, PLAZO_MS)
})
