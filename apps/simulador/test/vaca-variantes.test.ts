import { describe, expect, it } from 'vitest'

import {
  FAMILIAS,
  RASGOS_POR_FAMILIA,
  aspectoDeVaca,
  condicionCorporal,
  elegirPelaje,
  familiaDeRaza,
  pesoAdultoDeFamilia,
  pesoMedioDeCategoria,
} from '../src/vista/vaca/variantes'

/**
 * Pruebas de las variantes de vaca (R-74).
 *
 * El criterio de terminado pide dos cosas y aquí están las dos:
 * 1. La variante y el pelaje dependen **solo** del id y de la raza.
 * 2. La condición corporal crece con el peso dentro de un rango acotado.
 *
 * Todo es presentación del laboratorio: ninguna de estas pruebas toca verdad
 * del rancho.
 */

const PESO_MEDIO = 450

describe('la variante depende solo del id y la raza', () => {
  it('el mismo id y la misma raza dan siempre el mismo aspecto', () => {
    const datos = { id: 'animal-000123', raza: 'brahman', categoria: 'vaca', kilos: 500 }
    const primero = aspectoDeVaca(datos)
    const segundo = aspectoDeVaca(datos)
    expect(segundo).toEqual(primero)
    expect(segundo.pelaje).toEqual(primero.pelaje)
  })

  it('no importa el orden en que se dibujen las vacas', () => {
    const ids = ['animal-000001', 'animal-000002', 'animal-000003', 'animal-000004']
    const datos = ids.map((id) => ({ id, raza: 'holstein', categoria: 'vaca', kilos: 600 }))
    const enOrden = datos.map((uno) => aspectoDeVaca(uno))
    const alReves = [...datos].reverse().map((uno) => aspectoDeVaca(uno)).reverse()
    expect(alReves).toEqual(enOrden)
  })

  it('el día y el clima no cambian el pelaje: mismo id, mismo pelaje', () => {
    const base = { raza: 'suizo', categoria: 'vaca', kilos: 500 }
    const lunes = aspectoDeVaca({ ...base, id: 'animal-000777' })
    const martes = aspectoDeVaca({ ...base, id: 'animal-000777' })
    expect(martes.pelaje.nombre).toBe(lunes.pelaje.nombre)
    expect(martes.pelaje.cuerpo).toBe(lunes.pelaje.cuerpo)
  })

  it('la raza elige la familia: cebú, suizo, Holstein y cruza', () => {
    expect(familiaDeRaza('brahman')).toBe('cebu')
    expect(familiaDeRaza('gyr')).toBe('cebu')
    expect(familiaDeRaza('suizo')).toBe('suizo')
    expect(familiaDeRaza('holstein')).toBe('holstein')
    expect(familiaDeRaza('cruzas')).toBe('cruza')
    /** Una raza que el laboratorio no conoce cae en la bolsa honesta. */
    expect(familiaDeRaza('raza-de-otro-taller')).toBe('cruza')
    expect(familiaDeRaza(null)).toBe('cruza')
  })

  it('dos ids distintos del mismo hato no salen idénticos', () => {
    const base = { raza: 'cruzas', categoria: 'vaca', kilos: 420 }
    const colores = new Set(
      Array.from({ length: 40 }, (_, i) => {
        const aspecto = aspectoDeVaca({ ...base, id: `animal-${String(i).padStart(6, '0')}` })
        return `${aspecto.pelaje.nombre}:${aspecto.talla.toFixed(4)}`
      }),
    )
    /** Con el mismo id, el pelaje es uno solo: la variedad viene de los ids. */
    expect(colores.size).toBeGreaterThan(1)
  })

  it('elegirPelaje es estable para el mismo id dentro de su familia', () => {
    for (const familia of FAMILIAS) {
      const primero = elegirPelaje(familia, 'animal-000042')
      const segundo = elegirPelaje(familia, 'animal-000042')
      expect(segundo).toEqual(primero)
      expect(RASGOS_POR_FAMILIA[familia].pelajes).toContainEqual(primero)
    }
  })

  it('cada familia trae sus rasgos: giba el cebú, cuernos el suizo', () => {
    expect(RASGOS_POR_FAMILIA.cebu.giba).toBeGreaterThan(RASGOS_POR_FAMILIA.cruza.giba)
    expect(RASGOS_POR_FAMILIA.cebu.orejas).toBeGreaterThan(RASGOS_POR_FAMILIA.holstein.orejas)
    expect(RASGOS_POR_FAMILIA.holstein.giba).toBe(0)
    expect(RASGOS_POR_FAMILIA.suizo.cuernos).toBe(true)
  })
})

describe('la condición corporal crece con el peso y va acotada', () => {
  it('más peso da más condición, sin salirse de 0 a 1', () => {
    const pesos = [100, 200, 300, 400, 450, 500, 600, 700, 900, 1_400]
    const condiciones = pesos.map((kilos) => condicionCorporal(kilos, PESO_MEDIO))
    for (let i = 1; i < condiciones.length; i += 1) {
      const antes = condiciones[i - 1] ?? 0
      const ahora = condiciones[i] ?? 0
      expect(ahora).toBeGreaterThanOrEqual(antes)
    }
    for (const condicion of condiciones) {
      expect(condicion).toBeGreaterThanOrEqual(0)
      expect(condicion).toBeLessThanOrEqual(1)
    }
  })

  it('la vaca de peso medio queda en condición media', () => {
    expect(condicionCorporal(PESO_MEDIO, PESO_MEDIO)).toBeCloseTo(0.5, 6)
  })

  it('una vaca muy liviana se ve flaca y una muy pesada se ve gorda, pero acotadas', () => {
    expect(condicionCorporal(1, PESO_MEDIO)).toBe(0)
    expect(condicionCorporal(10_000, PESO_MEDIO)).toBe(1)
  })

  it('sin peso conocido se queda en media: no se inventa un estado', () => {
    expect(condicionCorporal(null, PESO_MEDIO)).toBe(0.5)
    expect(condicionCorporal(Number.NaN, PESO_MEDIO)).toBe(0.5)
  })

  it('el peso esperado sale de la raza y la categoría, no de un número fijo', () => {
    const brahmanVaca = pesoMedioDeCategoria('cebu', 'vaca', 'brahman')
    const holsteinVaca = pesoMedioDeCategoria('holstein', 'vaca', 'holstein')
    const becerro = pesoMedioDeCategoria('cebu', 'becerro', 'brahman')
    expect(brahmanVaca).toBeGreaterThan(becerro)
    expect(holsteinVaca).not.toBe(brahmanVaca)
    /** Sin raza declarada se usa la referencia del laboratorio. */
    expect(pesoAdultoDeFamilia('cruza', null)).toBeGreaterThan(0)
  })

  it('el aspecto de un animal que engorda en la verdad sube de condición', () => {
    const flaca = aspectoDeVaca({
      id: 'animal-000321',
      raza: 'brahman',
      categoria: 'vaca',
      kilos: 320,
    })
    const gorda = aspectoDeVaca({
      id: 'animal-000321',
      raza: 'brahman',
      categoria: 'vaca',
      kilos: 560,
    })
    expect(gorda.condicion).toBeGreaterThan(flaca.condicion)
    /** El pelaje no cambia porque engordó: solo el cuerpo. */
    expect(gorda.pelaje.nombre).toBe(flaca.pelaje.nombre)
  })
})
