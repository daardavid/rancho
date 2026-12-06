import { BoxGeometry, Group, Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { archivoDeModelo, cargarModeloDeVaca, fusionarModelo } from '../src/vista/modelos'
import type { RecursoVista } from '../src/vista/carga'

/**
 * Pruebas de los modelos 3D de los recursos (R-51).
 *
 * Lo importante aquí no es que se vea bonito: es que **nada de esto pueda
 * romper la vista**. Si el recurso no está, si la descarga falla o si el
 * archivo no es un glTF, se devuelve `null` y la escena sigue con figuras
 * simples.
 */

function recurso(datos: Partial<RecursoVista> = {}): RecursoVista {
  return {
    id: 'farm-animals',
    tipo: '3d',
    version: '1.0.0',
    licencia: 'CC0-1.0',
    archivos: [],
    ...datos,
  }
}

describe('qué archivo se intenta cargar', () => {
  it('prefiere glb, luego gltf, luego fbx y luego obj', () => {
    const todos = [
      'LICENCIA.txt',
      'Cow/cow.obj',
      'Cow/cow.fbx',
      'Cow/cow.gltf',
      'Cow/cow.glb',
    ]
    expect(archivoDeModelo(recurso({ archivos: todos }))).toBe('Cow/cow.glb')
    expect(
      archivoDeModelo(recurso({ archivos: todos.filter((a) => !a.endsWith('.glb')) })),
    ).toBe('Cow/cow.gltf')
    expect(
      archivoDeModelo(
        recurso({
          archivos: todos.filter((a) => !a.endsWith('.glb') && !a.endsWith('.gltf')),
        }),
      ),
    ).toBe('Cow/cow.fbx')
    expect(
      archivoDeModelo(
        recurso({
          archivos: ['LICENCIA.txt', 'Cow/cow.obj', 'Cow/cow.mtl'],
        }),
      ),
    ).toBe('Cow/cow.obj')
  })

  it('dentro de una extensión prefiere el archivo con nombre de vaca', () => {
    expect(
      archivoDeModelo(recurso({ archivos: ['Animals/Alpaca.fbx', 'Animals/Cow.fbx'] })),
    ).toBe('Animals/Cow.fbx')
  })

  it('un recurso sin modelo devuelve null', () => {
    expect(archivoDeModelo(recurso({ archivos: ['LICENCIA.txt'] }))).toBeNull()
    expect(archivoDeModelo(recurso())).toBeNull()
  })
})

describe('fusión de la malla del recurso', () => {
  it('fusiona varias mallas en una geometría normalizada a una unidad de alto', () => {
    const grupo = new Group()
    const cuerpo = new Mesh(new BoxGeometry(2, 4, 1))
    cuerpo.position.y = 2
    const cabeza = new Mesh(new BoxGeometry(1, 1, 1))
    cabeza.position.y = 4.5
    grupo.add(cuerpo, cabeza)

    const geometria = fusionarModelo(grupo)
    expect(geometria).not.toBeNull()
    if (geometria === null) {
      return
    }
    geometria.computeBoundingBox()
    const caja = geometria.boundingBox
    expect(caja).not.toBeNull()
    if (caja === null) {
      return
    }
    // De 0 a 1 de alto y centrada en X y Z.
    expect(caja.max.y - caja.min.y).toBeCloseTo(1, 5)
    expect(caja.min.y).toBeCloseTo(0, 5)
    expect((caja.min.x + caja.max.x) / 2).toBeCloseTo(0, 5)
    expect((caja.min.z + caja.max.z) / 2).toBeCloseTo(0, 5)
    geometria.dispose()
  })

  it('un grupo sin mallas devuelve null en lugar de romper', () => {
    expect(fusionarModelo(new Group())).toBeNull()
  })
})

describe('carga de la vaca del recurso', () => {
  it('sin recursos no intenta nada y devuelve null', async () => {
    await expect(cargarModeloDeVaca([])).resolves.toBeNull()
  })

  it('un recurso que no es 3d se ignora', async () => {
    const cargado = await cargarModeloDeVaca([
      recurso({ id: 'fotos', tipo: 'fotos', archivos: ['vaca.jpg'] }),
    ])
    expect(cargado).toBeNull()
  })

  it('si la descarga falla, devuelve null y la vista sigue con figuras simples', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn(async () => new Response('no', { status: 500 }))
    try {
      const cargado = await cargarModeloDeVaca([
        recurso({ archivos: ['Cow/cow.glb'] }),
      ])
      expect(cargado).toBeNull()
    } finally {
      globalThis.fetch = original
    }
  })
})
