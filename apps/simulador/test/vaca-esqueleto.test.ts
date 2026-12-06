import { describe, expect, it } from 'vitest'

import {
  ALTO_DE_REFERENCIA_M,
  ESQUELETO_BASE,
  HUESOS_DE_COLA,
  HUESOS_DE_COLUMNA,
  HUESOS_DE_PEZUNA,
  NOMBRES_HUESO,
  PATAS,
  hijosDe,
  huesoPorNombre,
  posicionesDeReposo,
  revisarEsqueleto,
} from '../src/vista/vaca/esqueleto'
import type { HuesoBase, NombreHueso } from '../src/vista/vaca/esqueleto'

/**
 * Pruebas del esqueleto base de la vaca (R-74).
 *
 * El criterio de terminado pide dos cosas y aquí están las dos:
 * 1. El esqueleto tiene todos los huesos que nombra el archivo de datos.
 * 2. La jerarquía es válida: un solo tronco, padres que existen y sin ciclos.
 *
 * Todo corre sin navegador, sin red y sin GPU: el esqueleto es un dato.
 */

describe('el esqueleto base está completo', () => {
  it('tiene exactamente un hueso por cada nombre de la lista', () => {
    expect(ESQUELETO_BASE).toHaveLength(NOMBRES_HUESO.length)
    const nombres = ESQUELETO_BASE.map((hueso) => hueso.nombre)
    expect(new Set(nombres).size).toBe(NOMBRES_HUESO.length)
    for (const nombre of NOMBRES_HUESO) {
      expect(nombres).toContain(nombre)
    }
  })

  it('nombra columna, cuello, cabeza, mandíbula, cola y las cuatro patas', () => {
    const nombres = new Set(ESQUELETO_BASE.map((hueso) => hueso.nombre))
    for (const hueso of HUESOS_DE_COLUMNA) {
      expect(nombres.has(hueso)).toBe(true)
    }
    for (const hueso of HUESOS_DE_COLA) {
      expect(nombres.has(hueso)).toBe(true)
    }
    expect(nombres.has('cuello')).toBe(true)
    expect(nombres.has('cabeza')).toBe(true)
    expect(nombres.has('mandibula')).toBe(true)
    for (const pata of PATAS) {
      /** Cada pata trae sus cuatro huesos: hombro o cadera, codo o rodilla, caña y pezuña. */
      expect(nombres.has(pata.pata)).toBe(true)
      expect(nombres.has(pata.segunda)).toBe(true)
      expect(nombres.has(pata.cana)).toBe(true)
      expect(nombres.has(pata.pezuna)).toBe(true)
    }
  })

  it('cada pata tiene su hombro o cadera colgando de la columna', () => {
    const delanteras = PATAS.filter((pata) => pata.nombre.startsWith('delantera'))
    const traseras = PATAS.filter((pata) => pata.nombre.startsWith('trasera'))
    expect(delanteras).toHaveLength(2)
    expect(traseras).toHaveLength(2)
    for (const pata of delanteras) {
      expect(huesoPorNombre(pata.pata).padre).toBe('columna-toracica')
    }
    for (const pata of traseras) {
      expect(huesoPorNombre(pata.pata).padre).toBe('pelvis')
    }
  })

  it('las cuatro pezuñas son los huesos que pisan el suelo', () => {
    expect(HUESOS_DE_PEZUNA).toHaveLength(4)
    const posiciones = posicionesDeReposo()
    for (const pezuna of HUESOS_DE_PEZUNA) {
      const punto = posiciones.get(pezuna)
      expect(punto).toBeDefined()
      if (punto === undefined) {
        continue
      }
      /** La pezuña llega al piso: su punta está en y = 0. */
      expect(punto[1]).toBeCloseTo(0, 6)
    }
  })

  it('la cruz queda a la altura de referencia, no en el piso ni en el cielo', () => {
    const cruz = posicionesDeReposo().get('columna-toracica')
    expect(cruz).toBeDefined()
    if (cruz === undefined) {
      return
    }
    expect(cruz[1]).toBeGreaterThan(ALTO_DE_REFERENCIA_M * 0.9)
    expect(cruz[1]).toBeCloseTo(ALTO_DE_REFERENCIA_M, 3)
  })
})

describe('la jerarquía del esqueleto es válida', () => {
  it('un solo tronco y todo lo demás cuelga de él', () => {
    const revision = revisarEsqueleto()
    expect(revision.problemas).toEqual([])
    expect(revision.valido).toBe(true)

    const raices = ESQUELETO_BASE.filter((hueso) => hueso.padre === null)
    expect(raices).toHaveLength(1)
    expect(raices[0]?.nombre).toBe('raiz')
  })

  it('cada padre existe en el esqueleto', () => {
    const nombres = new Set(ESQUELETO_BASE.map((hueso) => hueso.nombre))
    for (const hueso of ESQUELETO_BASE) {
      if (hueso.padre === null) {
        continue
      }
      expect(nombres.has(hueso.padre)).toBe(true)
    }
  })

  it('todo hueso llega a la raíz subiendo por sus padres', () => {
    const porNombre = new Map(ESQUELETO_BASE.map((hueso) => [hueso.nombre, hueso]))
    for (const hueso of ESQUELETO_BASE) {
      let actual = hueso
      let pasos = 0
      while (actual.padre !== null && pasos <= ESQUELETO_BASE.length) {
        const padre = porNombre.get(actual.padre)
        expect(padre).toBeDefined()
        if (padre === undefined) {
          break
        }
        actual = padre
        pasos += 1
      }
      expect(actual.nombre).toBe('raiz')
      expect(pasos).toBeLessThanOrEqual(ESQUELETO_BASE.length)
    }
  })

  it('el orden de la lista va del padre al hijo, para poder sumar posiciones', () => {
    const vistas = new Set<string>()
    for (const hueso of ESQUELETO_BASE) {
      if (hueso.padre !== null) {
        expect(vistas.has(hueso.padre)).toBe(true)
      }
      vistas.add(hueso.nombre)
    }
    expect(() => posicionesDeReposo()).not.toThrow()
  })

  it('la cabeza cuelga del cuello y la mandíbula de la cabeza', () => {
    expect(huesoPorNombre('cuello').padre).toBe('columna-toracica')
    expect(huesoPorNombre('cabeza').padre).toBe('cuello')
    expect(huesoPorNombre('mandibula').padre).toBe('cabeza')
  })

  it('la cola es una cadena de tres huesos que sale de la grupa', () => {
    expect(huesoPorNombre('cola-1').padre).toBe('pelvis')
    expect(huesoPorNombre('cola-2').padre).toBe('cola-1')
    expect(huesoPorNombre('cola-3').padre).toBe('cola-2')
  })

  it('los hijos de la cruz son el cuello y las dos patas delanteras', () => {
    const hijos = hijosDe('columna-toracica').map((hueso) => hueso.nombre)
    expect(hijos).toContain('cuello')
    expect(hijos).toContain('pata-delantera-izq')
    expect(hijos).toContain('pata-delantera-der')
  })

  it('detecta un esqueleto al que le falta un hueso', () => {
    const incompleto = ESQUELETO_BASE.filter((hueso) => hueso.nombre !== 'mandibula')
    const revision = revisarEsqueleto(incompleto)
    expect(revision.valido).toBe(false)
    expect(revision.problemas.join(' ')).toContain('mandibula')
  })

  it('detecta un padre que no existe y no truena', () => {
    const roto: readonly HuesoBase[] = ESQUELETO_BASE.map((hueso) =>
      hueso.nombre === 'codo-delantera-izq' ? { ...hueso, padre: 'hombro-fantasma' as NombreHueso } : hueso,
    )
    const revision = revisarEsqueleto(roto)
    expect(revision.valido).toBe(false)
    expect(revision.problemas.join(' ')).toContain('hombro-fantasma')
  })
})
