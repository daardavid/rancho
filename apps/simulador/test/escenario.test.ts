import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { cargarEscenario, listarEscenarios } from '../src/escenario/cargador'
import {
  EscenarioInvalidoError,
  EscenarioNoEncontradoError,
} from '../src/escenario/errores'
import { validarEscenario } from '../src/escenario/esquema'

const temporales: string[] = []

function carpetaTemporal(): string {
  const dir = mkdtempSync(join(tmpdir(), 'rancho-simulador-'))
  temporales.push(dir)
  return dir
}

function escribirEscenario(dir: string, id: string, contenido: unknown): void {
  const texto = typeof contenido === 'string' ? contenido : JSON.stringify(contenido)
  writeFileSync(join(dir, `${id}.json`), texto, 'utf8')
}

afterEach(() => {
  for (const dir of temporales.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

describe('escenarios de ejemplo', () => {
  it('balancan-hoy se carga y valida', () => {
    const escenario = cargarEscenario('balancan-hoy')
    expect(escenario.id).toBe('balancan-hoy')
    expect(escenario.tipoRancho).toBe('engorda-pastoreo')
    expect(escenario.cabezas).toBe(21)
    expect(escenario.hectareas).toBe(530)
    expect(escenario.potreros).toBe(8)
    expect(escenario.conectividad).toBe('sin-internet')
    expect(escenario.equipos).toEqual([])
    expect(escenario.dias).toBe(180)
    expect(escenario.semilla).toBe(7)
    // R-83: los escenarios que ya existían quedan en el trópico húmedo y con
    // una raza de referencia, sin cambiar su verdad más allá de la raza.
    expect(escenario.region).toBe('tropico-humedo')
    expect(escenario.razas).toEqual([{ raza: 'cruzas', proporcion: 1 }])
  })

  it('cada escenario nuevo está en su región y con su mezcla de razas', () => {
    const norte = cargarEscenario('norte-arido-300')
    expect(norte.region).toBe('norte-arido')
    expect(norte.cabezas).toBe(300)

    const altiplano = cargarEscenario('altiplano-lechero-200')
    expect(altiplano.region).toBe('altiplano-centro')
    expect(altiplano.cabezas).toBe(200)

    const occidente = cargarEscenario('occidente-engorda-500')
    expect(occidente.region).toBe('occidente')
    expect(occidente.cabezas).toBe(500)

    for (const id of ['norte-arido-300', 'altiplano-lechero-200', 'occidente-engorda-500']) {
      const escenario = cargarEscenario(id)
      expect(escenario.razas.length).toBeGreaterThan(1)
      const suma = escenario.razas.reduce((total, raza) => total + raza.proporcion, 0)
      expect(suma).toBeCloseTo(1, 6)
    }
  })

  it('tradicional-100 se carga y valida', () => {
    const escenario = cargarEscenario('tradicional-100')
    expect(escenario.id).toBe('tradicional-100')
    expect(escenario.tipoRancho).toBe('cria-extensiva')
    expect(escenario.cabezas).toBe(100)
    expect(escenario.hectareas).toBe(150)
    expect(escenario.conectividad).toBe('celular-intermitente')
    expect(escenario.equipos).toEqual(['bascula'])
    expect(escenario.dias).toBe(365)
    expect(escenario.semilla).toBe(21)
  })

  it('lista los escenarios disponibles en orden', () => {
    expect(listarEscenarios()).toEqual([
      'altiplano-lechero-200',
      'balancan-hoy',
      'engorda-corral-1000',
      'norte-arido-300',
      'occidente-engorda-500',
      'tradicional-100',
    ])
  })
})

describe('cargador de escenarios', () => {
  it('rechaza un campo inválido con un mensaje que lo nombra', () => {
    const dir = carpetaTemporal()
    escribirEscenario(dir, 'cabezas-malas', {
      id: 'cabezas-malas',
      tipoRancho: 'engorda-pastoreo',
      cabezas: 0,
      hectareas: 100,
      potreros: 4,
      conectividad: 'sin-internet',
      equipos: [],
      dias: 30,
      semilla: 1,
    })

    expect(() => cargarEscenario('cabezas-malas', { directorioEscenarios: dir })).toThrow(
      EscenarioInvalidoError,
    )
    expect(() => cargarEscenario('cabezas-malas', { directorioEscenarios: dir })).toThrow(
      /cabezas/,
    )
  })

  it('rechaza un valor desconocido nombrando el campo', () => {
    const dir = carpetaTemporal()
    escribirEscenario(dir, 'sin-senal', {
      id: 'sin-senal',
      tipoRancho: 'engorda-pastoreo',
      cabezas: 10,
      hectareas: 100,
      potreros: 4,
      conectividad: 'satelital',
      equipos: [],
      dias: 30,
      semilla: 1,
    })

    expect(() => cargarEscenario('sin-senal', { directorioEscenarios: dir })).toThrow(
      /conectividad/,
    )
  })

  it('rechaza un JSON roto con un mensaje claro', () => {
    const dir = carpetaTemporal()
    escribirEscenario(dir, 'roto', '{ esto no es JSON')
    expect(() => cargarEscenario('roto', { directorioEscenarios: dir })).toThrow(
      EscenarioInvalidoError,
    )
    expect(() => cargarEscenario('roto', { directorioEscenarios: dir })).toThrow(/JSON válido/)
  })

  it('avisa cuando el escenario no existe y lista los disponibles', () => {
    const dir = carpetaTemporal()
    escribirEscenario(dir, 'unico', {
      id: 'unico',
      tipoRancho: 'cria-extensiva',
      cabezas: 5,
      hectareas: 20,
      potreros: 2,
      conectividad: 'fijo-en-casco',
      equipos: ['bascula'],
      dias: 10,
      semilla: 3,
    })

    expect(() => cargarEscenario('no-existe', { directorioEscenarios: dir })).toThrow(
      EscenarioNoEncontradoError,
    )
    expect(() => cargarEscenario('no-existe', { directorioEscenarios: dir })).toThrow(
      /No existe el escenario «no-existe»/,
    )
    expect(() => cargarEscenario('no-existe', { directorioEscenarios: dir })).toThrow(/unico/)
  })

  it('rechaza un id que no cumple el patrón antes de tocar el disco', () => {
    expect(() => cargarEscenario('../fuera')).toThrow(EscenarioInvalidoError)
    expect(() => cargarEscenario('../fuera')).toThrow(/Id de escenario inválido/)
    expect(() => cargarEscenario('Mayusculas')).toThrow(/Id de escenario inválido/)
  })

  it('rechaza un archivo cuyo id no coincide con su nombre', () => {
    const dir = carpetaTemporal()
    escribirEscenario(dir, 'archivo', {
      id: 'otro-id',
      tipoRancho: 'cria-extensiva',
      cabezas: 5,
      hectareas: 20,
      potreros: 2,
      conectividad: 'fijo-en-casco',
      equipos: [],
      dias: 10,
      semilla: 3,
    })

    expect(() => cargarEscenario('archivo', { directorioEscenarios: dir })).toThrow(
      /declara otro id/,
    )
  })

  it('aplica los ajustes de días y semilla sin modificar el archivo', () => {
    const escenario = cargarEscenario('balancan-hoy', { dias: 10, semilla: 99 })
    expect(escenario.dias).toBe(10)
    expect(escenario.semilla).toBe(99)

    const original = cargarEscenario('balancan-hoy')
    expect(original.dias).toBe(180)
    expect(original.semilla).toBe(7)
  })

  it('valida también los ajustes', () => {
    expect(() => cargarEscenario('balancan-hoy', { dias: 0 })).toThrow(/dias/)
    expect(() => cargarEscenario('balancan-hoy', { semilla: -1 })).toThrow(/semilla/)
  })
})

describe('fecha de inicio y parámetros del escenario', () => {
  const base = {
    id: 'opciones',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 5,
    hectareas: 10,
    potreros: 2,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 30,
    semilla: 1,
  }

  it('acepta una fecha de inicio y parámetros numéricos del paquete', () => {
    const escenario = validarEscenario({
      ...base,
      fechaInicio: '2026-03-01',
      parametros: { diasEntrePesajes: 10 },
    })
    expect(escenario.fechaInicio).toBe('2026-03-01')
    expect(escenario.parametros).toEqual({ diasEntrePesajes: 10 })
  })

  it('rechaza una fecha que no existe en el calendario', () => {
    expect(() =>
      validarEscenario({ ...base, fechaInicio: '2026-02-31' }),
    ).toThrow(/fechaInicio/)
  })

  it('rechaza un parámetro que no es un número', () => {
    expect(() =>
      validarEscenario({ ...base, parametros: { diasEntrePesajes: 'quince' } }),
    ).toThrow(/parametros/)
  })
})
