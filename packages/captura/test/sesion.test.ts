import { describe, expect, it } from 'vitest'

import { normalizarAKilos } from '../src/kilos'
import { crearLecturaDePeso } from '../src/lectura'
import {
  DETECTOR_DE_SESION_POR_OMISION,
  detectarPesosEstables,
  type CuadroDePantalla,
} from '../src/sesion/index'

/**
 * El detector de pesos estables de una sesión (R-59).
 *
 * Aquí los cuadros se arman a mano, sin imágenes: lo que se prueba es la regla
 * de la sesión, no el lector. La prueba con la sesión emulada de verdad está en
 * `apps/simulador`.
 */

const BASE = Date.parse('2026-05-01T16:00:00.000Z')

/** Un cuadro con su instante, en segundos desde la base. */
function cuadro(segundos: number, kilos: string, confianza = 1): CuadroDePantalla {
  const ocurridoEn = new Date(BASE + segundos * 1000).toISOString()

  if (kilos === '0') {
    return { ocurridoEn, texto: '0.0', lectura: null, confianza }
  }

  const normalizado = normalizarAKilos(kilos, 'kg')
  if (!normalizado.ok) {
    throw new Error(normalizado.detalle)
  }

  return {
    ocurridoEn,
    texto: kilos,
    lectura: crearLecturaDePeso({
      kilos: normalizado.kilos,
      unidadOriginal: 'kg',
      magnitudOriginal: kilos,
      ocurridoEn,
      estable: false,
      tipoDePeso: null,
      referenciaInstrumento: 'pantalla',
      origen: 'pantalla',
    }),
    confianza,
  }
}

/** Un cuadro dudoso: el lector no se atrevió. */
function dudoso(segundos: number): CuadroDePantalla {
  return {
    ocurridoEn: new Date(BASE + segundos * 1000).toISOString(),
    texto: '',
    lectura: null,
    confianza: 0,
  }
}

/** Un episodio limpio: cero, subida, quieto y bajada, en pasos de medio segundo. */
function animal(
  inicio: number,
  kilos: string,
  duracionQuieto = 3,
): readonly CuadroDePantalla[] {
  const cuadros: CuadroDePantalla[] = []
  let t = inicio

  cuadros.push(cuadro(t, '0'))
  t += 0.5
  cuadros.push(cuadro(t, '0'))
  t += 0.5

  for (const valor of ['120.0', '250.0', kilos]) {
    cuadros.push(cuadro(t, valor))
    t += 0.5
  }

  for (let i = 0; i < Math.round(duracionQuieto * 2); i += 1) {
    cuadros.push(cuadro(t, kilos))
    t += 0.5
  }

  cuadros.push(cuadro(t, '180.0'))
  t += 0.5
  cuadros.push(cuadro(t, '60.0'))
  t += 0.5
  cuadros.push(cuadro(t, '0'))
  t += 0.5
  cuadros.push(cuadro(t, '0'))

  return cuadros
}

describe('detector de pesos estables de una sesión', () => {
  it('entrega un peso por animal, con los kilos exactos y la calidad observed', () => {
    const cuadros = [
      ...animal(0, '352.4'),
      ...animal(10, '410.2'),
      ...animal(20, '298.0'),
    ]

    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.pesos.map((peso) => peso.kilos)).toEqual([
      '352.400',
      '410.200',
      '298.000',
    ])
    expect(resultado.casos).toEqual([])

    for (const peso of resultado.pesos) {
      expect(peso.lectura.origen).toBe('pantalla')
      expect(peso.lectura.estable).toBe(true)
      expect(peso.lectura.calidad).toBe('observed')
      expect(peso.cuadros).toBeGreaterThanOrEqual(4)
      expect(peso.confianza).toBe(1)
    }
  })

  it('el mismo número quieto por mucho tiempo no da dos pesos', () => {
    const cuadros: CuadroDePantalla[] = [cuadro(0, '0'), cuadro(0.5, '0')]
    for (let i = 0; i < 120; i += 1) {
      cuadros.push(cuadro(1 + i * 0.5, '352.4'))
    }
    cuadros.push(cuadro(61, '0'))

    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.pesos).toHaveLength(1)
    expect(resultado.pesos[0]?.kilos).toBe('352.400')
    expect(resultado.casos).toEqual([])
  })

  it('salta los cuadros dudosos sin romper la detección', () => {
    const cuadros = [
      cuadro(0, '0'),
      cuadro(0.5, '0'),
      dudoso(1),
      cuadro(1.5, '150.0'),
      dudoso(2),
      cuadro(2.5, '300.0'),
      cuadro(3, '300.0'),
      dudoso(3.5),
      cuadro(4, '300.0'),
      cuadro(4.5, '300.0'),
      cuadro(5, '300.0'),
      cuadro(5.5, '0'),
    ]

    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.pesos).toHaveLength(1)
    expect(resultado.pesos[0]?.kilos).toBe('300.000')
    expect(resultado.casos).toEqual([])
  })

  it('marca la báscula que no regresó a cero', () => {
    const cuadros: CuadroDePantalla[] = [
      cuadro(0, '0'),
      cuadro(0.5, '0'),
      cuadro(1, '150.0'),
      cuadro(1.5, '300.0'),
      cuadro(2, '300.0'),
      cuadro(2.5, '300.0'),
      cuadro(3, '300.0'),
      cuadro(3.5, '300.0'),
      cuadro(4, '300.0'),
      /** Baja a 20 kg, no a cero. */
      cuadro(4.5, '20.0'),
      cuadro(5, '20.0'),
      cuadro(5.5, '120.0'),
      cuadro(6, '320.0'),
      cuadro(6.5, '320.0'),
      cuadro(7, '320.0'),
      cuadro(7.5, '320.0'),
      cuadro(8, '320.0'),
      cuadro(8.5, '320.0'),
      cuadro(9, '0'),
    ]

    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.pesos.map((peso) => peso.kilos)).toEqual(['300.000', '320.000'])
    expect(resultado.casos).toHaveLength(1)
    expect(resultado.casos[0]).toMatchObject({
      tipo: 'no-regreso-a-cero',
      kilos: '320.000',
      kilosDelValle: '20.000',
    })
  })

  it('marca dos animales a la vez y no entrega el peso sumado', () => {
    const cuadros: CuadroDePantalla[] = [
      cuadro(0, '0'),
      cuadro(0.5, '0'),
      cuadro(1, '150.0'),
      cuadro(1.5, '300.0'),
      cuadro(2, '300.0'),
      cuadro(2.5, '300.0'),
      cuadro(3, '300.0'),
      cuadro(3.5, '300.0'),
      cuadro(4, '300.0'),
      /** Otro animal sube sin que la báscula baje. */
      cuadro(4.5, '480.0'),
      cuadro(5, '480.0'),
      cuadro(5.5, '480.0'),
      cuadro(6, '480.0'),
      cuadro(6.5, '480.0'),
      cuadro(7, '480.0'),
      cuadro(7.5, '0'),
    ]

    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.pesos.map((peso) => peso.kilos)).toEqual(['300.000'])
    expect(resultado.casos).toHaveLength(1)
    expect(resultado.casos[0]).toMatchObject({
      tipo: 'dos-animales',
      kilosAnteriores: '300.000',
      kilosDelSalto: '480.000',
    })
  })

  it('marca el peso que nunca se asentó y no lo entrega', () => {
    const cuadros: CuadroDePantalla[] = [
      cuadro(0, '0'),
      cuadro(0.5, '0'),
      cuadro(1, '280.0'),
      cuadro(1.5, '320.0'),
      cuadro(2, '290.0'),
      cuadro(2.5, '330.0'),
      cuadro(3, '285.0'),
      cuadro(3.5, '325.0'),
      cuadro(4, '290.0'),
      cuadro(4.5, '330.0'),
      cuadro(5, '0'),
    ]

    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.pesos).toEqual([])
    expect(resultado.casos).toHaveLength(1)
    expect(resultado.casos[0]).toMatchObject({
      tipo: 'peso-sin-asentar',
      kilosMaximo: '330.000',
    })
  })

  it('los parámetros se pueden configurar y se validan', () => {
    const cuadros = [
      cuadro(0, '0'),
      cuadro(0.5, '0'),
      cuadro(1, '300.0'),
      cuadro(1.5, '300.0'),
      cuadro(2, '300.0'),
      cuadro(2.5, '300.0'),
      cuadro(3, '0'),
    ]

    /** Con medio segundo de quietud ya cuenta. */
    const rapido = detectarPesosEstables(cuadros, {
      tiempoMinimoEstableSegundos: 0.5,
      toleranciaKilos: 0.1,
    })
    expect(rapido.pesos).toHaveLength(1)

    /** Con diez segundos de quietud no alcanza. */
    const lento = detectarPesosEstables(cuadros, {
      tiempoMinimoEstableSegundos: 10,
    })
    expect(lento.pesos).toEqual([])
    expect(lento.casos[0]?.tipo).toBe('peso-sin-asentar')

    expect(() =>
      detectarPesosEstables([], { toleranciaKilos: -1 }),
    ).toThrow(RangeError)
    expect(() =>
      detectarPesosEstables([], { confianzaMinima: 2 }),
    ).toThrow(RangeError)
  })

  it('los valores por omisión son los documentados', () => {
    expect(DETECTOR_DE_SESION_POR_OMISION).toMatchObject({
      toleranciaKilos: 0.3,
      tiempoMinimoEstableSegundos: 2,
      cercaDeCeroKilos: 5,
      confianzaMinima: 0.6,
    })
  })
})
