import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { NOMBRE_VERDAD, prepararCorrida } from '../src/corrida'
import { validarEscenario } from '../src/escenario/esquema'

const temporales: string[] = []

function carpetaTemporal(): string {
  const dir = mkdtempSync(join(tmpdir(), 'rancho-simulador-verdad-'))
  temporales.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of temporales.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

describe('verdad de la corrida', () => {
  it('escribe verdad.jsonl idéntico byte por byte para el mismo escenario y semilla', () => {
    const escenario = validarEscenario({
      id: 'verdad-repetible',
      tipoRancho: 'engorda-pastoreo',
      cabezas: 21,
      hectareas: 100,
      potreros: 4,
      conectividad: 'sin-internet',
      equipos: [],
      dias: 60,
      semilla: 9,
    })

    const primera = prepararCorrida(escenario, { raizSalida: carpetaTemporal() })
    const segunda = prepararCorrida(escenario, { raizSalida: carpetaTemporal() })

    const bytesPrimera = readFileSync(primera.archivoVerdad)
    const bytesSegunda = readFileSync(segunda.archivoVerdad)

    expect(primera.archivoVerdad.endsWith(NOMBRE_VERDAD)).toBe(true)
    expect(bytesPrimera.length).toBeGreaterThan(0)
    expect(bytesPrimera.equals(bytesSegunda)).toBe(true)
    expect(bytesPrimera.toString('utf8').trimEnd().split('\n')).toHaveLength(
      primera.eventos.length,
    )
  })
})
