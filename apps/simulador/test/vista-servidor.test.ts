import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  describirRecursos,
  listarArchivosRecurso,
  listarCorridas,
  listarEscenariosDeVista,
} from '../src/vista/servidor'
import { NOMBRE_MANIFIESTO } from '../src/recursos/manifiesto'
import { NOMBRE_ESCENARIO_RESUELTO, NOMBRE_VERDAD } from '../src/corrida'

/**
 * Pruebas del servidor de datos de la vista (R-51).
 *
 * El plugin corre dentro de Vite, así que aquí se prueban sus funciones puras:
 * qué corridas ve, qué archivos de recursos enumera y que no se sale de las
 * carpetas permitidas. Se usa una carpeta temporal: nunca `.datos/` real.
 */

const temporales: string[] = []

function carpetaTemporal(): string {
  const dir = mkdtempSync(join(tmpdir(), 'rancho-simulador-vista-'))
  temporales.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of temporales.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function escribirCorrida(
  raiz: string,
  nombre: string,
  escenario: unknown,
  conVerdad: boolean,
): void {
  const directorio = join(raiz, nombre)
  mkdirSync(directorio, { recursive: true })
  writeFileSync(join(directorio, NOMBRE_ESCENARIO_RESUELTO), JSON.stringify(escenario), 'utf8')
  if (conVerdad) {
    writeFileSync(join(directorio, NOMBRE_VERDAD), '', 'utf8')
  }
}

describe('lista de corridas', () => {
  it('sin carpeta de corridas devuelve una lista vacía', () => {
    expect(listarCorridas(join(carpetaTemporal(), 'no-existe'))).toEqual([])
  })

  it('lista las corridas que tienen escenario y marca cuáles tienen verdad', () => {
    const raiz = carpetaTemporal()
    escribirCorrida(raiz, 'balancan-hoy-7', { id: 'balancan-hoy' }, true)
    escribirCorrida(raiz, 'tradicional-100-21', { id: 'tradicional-100' }, false)
    // Carpeta sin escenario: no es una corrida y no debe aparecer.
    mkdirSync(join(raiz, 'basura'), { recursive: true })

    const corridas = listarCorridas(raiz)
    expect(corridas).toEqual([
      { id: 'balancan-hoy-7', escenario: 'balancan-hoy', completa: true },
      { id: 'tradicional-100-21', escenario: 'tradicional-100', completa: false },
    ])
  })

  it('ignora un escenario que no es JSON en lugar de romper', () => {
    const raiz = carpetaTemporal()
    const directorio = join(raiz, 'rota-1')
    mkdirSync(directorio, { recursive: true })
    writeFileSync(join(directorio, NOMBRE_ESCENARIO_RESUELTO), 'no json', 'utf8')
    expect(listarCorridas(raiz)).toEqual([])
  })

  it('lista los escenarios versionados sin leer su contenido', () => {
    const directorio = carpetaTemporal()
    writeFileSync(join(directorio, 'balancan-hoy.json'), '{}', 'utf8')
    writeFileSync(join(directorio, 'tradicional-100.json'), '{}', 'utf8')
    writeFileSync(join(directorio, 'LEEME.md'), 'x', 'utf8')
    expect(listarEscenariosDeVista(directorio)).toEqual([
      'balancan-hoy',
      'tradicional-100',
    ])
  })
})

describe('recursos para la vista', () => {
  it('sin manifiesto no hay recursos y no truena', () => {
    const raiz = carpetaTemporal()
    expect(describirRecursos(raiz)).toEqual({ raiz: '', recursos: [] })
  })

  it('describe los recursos que el manifiesto registra y que sí están en disco', () => {
    const raiz = carpetaTemporal()
    const directorio = join(raiz, '3d', 'farm-animals-1.0.0')
    mkdirSync(join(directorio, 'Cow'), { recursive: true })
    writeFileSync(join(directorio, 'Cow', 'cow.glb'), 'glb', 'utf8')
    writeFileSync(join(directorio, 'LICENCIA.txt'), 'CC0', 'utf8')
    writeFileSync(
      join(raiz, NOMBRE_MANIFIESTO),
      JSON.stringify({
        version: 1,
        recursos: [
          {
            id: 'farm-animals',
            tipo: '3d',
            version: '1.0.0',
            licencia: 'CC0-1.0',
            url: 'https://ejemplo.mx/vaca.zip',
            archivo: '3d/farm-animals-1.0.0/Cow/cow.glb',
            bytes: 3,
            huella: 'abc',
            descargadoEn: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'fantasma',
            tipo: '3d',
            version: '9.9.9',
            licencia: 'MIT',
          },
        ],
      }),
      'utf8',
    )

    const descritos = describirRecursos(raiz)
    expect(descritos.recursos).toHaveLength(1)
    const primero = descritos.recursos[0]
    expect(primero?.id).toBe('farm-animals')
    expect(primero?.licencia).toBe('CC0-1.0')
    expect(primero?.archivos).toEqual(['Cow/cow.glb', 'LICENCIA.txt'])
    // Nunca se filtra la ruta absoluta del disco al navegador.
    expect(descritos.raiz).toBe('')
  })

  it('enumera los archivos de una carpeta con / y en orden', () => {
    const raiz = carpetaTemporal()
    mkdirSync(join(raiz, 'sub'), { recursive: true })
    writeFileSync(join(raiz, 'b.glb'), 'x', 'utf8')
    writeFileSync(join(raiz, 'sub', 'a.glb'), 'x', 'utf8')
    expect(listarArchivosRecurso(raiz)).toEqual(['b.glb', 'sub/a.glb'])
  })
})
