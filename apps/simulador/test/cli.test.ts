import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ejecutarCli } from '../src/cli'
import { NOMBRE_ESCENARIO_RESUELTO } from '../src/corrida'
import type { Escenario } from '../src/escenario/esquema'

const temporales: string[] = []

function carpetaTemporal(): string {
  const dir = mkdtempSync(join(tmpdir(), 'rancho-simulador-cli-'))
  temporales.push(dir)
  return dir
}

type OpcionesDePrueba = {
  directorioEscenarios?: string
  raizSalida?: string
}

function correr(args: readonly string[], opciones: OpcionesDePrueba = {}) {
  const anuncios: string[] = []
  const avisos: string[] = []
  const codigo = ejecutarCli(args, {
    ...opciones,
    anunciar: (linea) => anuncios.push(linea),
    avisar: (linea) => avisos.push(linea),
  })
  return { codigo, anuncios, avisos, texto: avisos.join('\n') }
}

function leerResuelto(raizSalida: string, carpeta: string): Escenario {
  const archivo = join(raizSalida, carpeta, NOMBRE_ESCENARIO_RESUELTO)
  return JSON.parse(readFileSync(archivo, 'utf8')) as Escenario
}

afterEach(() => {
  for (const dir of temporales.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

describe('CLI del simulador', () => {
  it('escribe .datos/simulador/<escenario>-<semilla>/ con el escenario resuelto', () => {
    const raizSalida = carpetaTemporal()
    const resultado = correr(
      ['--escenario', 'balancan-hoy', '--dias', '10', '--semilla', '7'],
      { raizSalida },
    )

    expect(resultado.codigo).toBe(0)
    const directorio = join(raizSalida, 'balancan-hoy-7')
    expect(existsSync(directorio)).toBe(true)

    const escenario = leerResuelto(raizSalida, 'balancan-hoy-7')
    expect(escenario.id).toBe('balancan-hoy')
    expect(escenario.dias).toBe(10)
    expect(escenario.semilla).toBe(7)
    expect(escenario.cabezas).toBe(21)
    expect(resultado.anuncios.join('\n')).toContain(directorio)
  })

  it('usa los días y la semilla del archivo cuando no se pasan', () => {
    const raizSalida = carpetaTemporal()
    const resultado = correr(['--escenario', 'tradicional-100'], { raizSalida })

    expect(resultado.codigo).toBe(0)
    const escenario = leerResuelto(raizSalida, 'tradicional-100-21')
    expect(escenario.dias).toBe(365)
    expect(escenario.semilla).toBe(21)
  })

  it('la semilla manda en el nombre de la carpeta', () => {
    const raizSalida = carpetaTemporal()
    const resultado = correr(
      ['--escenario', 'balancan-hoy', '--semilla', '99'],
      { raizSalida },
    )

    expect(resultado.codigo).toBe(0)
    expect(existsSync(join(raizSalida, 'balancan-hoy-99'))).toBe(true)
    expect(existsSync(join(raizSalida, 'balancan-hoy-7'))).toBe(false)
    expect(leerResuelto(raizSalida, 'balancan-hoy-99').semilla).toBe(99)
  })

  it('rechaza un escenario inexistente con mensaje claro y código 1', () => {
    const raizSalida = carpetaTemporal()
    const resultado = correr(['--escenario', 'no-existe'], { raizSalida })

    expect(resultado.codigo).toBe(1)
    expect(resultado.texto).toMatch(/No existe el escenario «no-existe»/)
    expect(existsSync(join(raizSalida, 'no-existe-0'))).toBe(false)
  })

  it('rechaza un escenario inválido nombrando el campo que falla', () => {
    const directorioEscenarios = carpetaTemporal()
    const raizSalida = carpetaTemporal()
    writeFileSync(
      join(directorioEscenarios, 'cabezas-malas.json'),
      JSON.stringify({
        id: 'cabezas-malas',
        tipoRancho: 'engorda-pastoreo',
        cabezas: 0,
        hectareas: 100,
        potreros: 4,
        conectividad: 'sin-internet',
        equipos: [],
        dias: 30,
        semilla: 1,
      }),
      'utf8',
    )

    const resultado = correr(['--escenario', 'cabezas-malas'], {
      directorioEscenarios,
      raizSalida,
    })

    expect(resultado.codigo).toBe(1)
    expect(resultado.texto).toMatch(/cabezas/)
    expect(existsSync(join(raizSalida, 'cabezas-malas-1'))).toBe(false)
  })

  it('rechaza argumentos inválidos con mensaje claro y código 1', () => {
    expect(correr(['--dias', '10']).texto).toMatch(/Falta --escenario/)
    expect(correr(['--escenario']).texto).toMatch(/Falta el valor de --escenario/)
    expect(correr(['--escenario', 'balancan-hoy', '--dias', 'abc']).texto).toMatch(/--dias/)
    expect(
      correr(['--escenario', 'balancan-hoy', '--semilla', '-3']).texto,
    ).toMatch(/--semilla/)
    expect(
      correr(['--escenario', 'balancan-hoy', '--desconocida']).texto,
    ).toMatch(/Argumento desconocido/)

    for (const args of [
      ['--dias', '10'],
      ['--escenario'],
      ['--escenario', 'balancan-hoy', '--dias', 'abc'],
      ['--escenario', 'balancan-hoy', '--desconocida'],
    ]) {
      expect(correr(args).codigo).toBe(1)
    }
  })

  it('rechaza un id fuera del patrón antes de leer el disco', () => {
    const resultado = correr(['--escenario', '../fuera'])
    expect(resultado.codigo).toBe(1)
    expect(resultado.texto).toMatch(/Id de escenario inválido/)
  })

  it('muestra la ayuda', () => {
    const resultado = correr(['--ayuda'])
    expect(resultado.codigo).toBe(0)
    expect(resultado.anuncios.join('\n')).toContain('Uso')
  })
})
