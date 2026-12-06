import { describe, expect, it } from 'vitest'

import {
  cuadroDeResultado,
  detectarPesosEstables,
  leerPantalla,
  type CuadroDePantalla,
} from '@rancho/captura'

import { emularSesion, type CuadroEmulado, type PesajeDeLaVerdad } from '../src/sesion/index'

/**
 * La sesión emulada de R-59 contra el detector de R-59.
 *
 * Los cuadros salen del emulador de pantalla de R-57 y pasan por el lector de
 * R-58, que es la misma ruta de la corrida de campo. La verdad de la sesión
 * (quién subió y con qué kilos) se compara contra lo que detecta el detector.
 */

/** Lee un cuadro como lo haría la corrida: el lodo se salta, lo demás va al lector. */
function leerCuadro(cuadro: CuadroEmulado): CuadroDePantalla {
  if (cuadro.dudoso) {
    return {
      ocurridoEn: cuadro.ocurridoEn,
      texto: '',
      lectura: null,
      confianza: 0,
    }
  }

  const lectura = leerPantalla(
    cuadro.imagen,
    {
      esquinas: cuadro.verdad.region as unknown as Parameters<typeof leerPantalla>[1]['esquinas'],
      digitos: 6,
      estilo: cuadro.verdad.estilo,
      unidad: 'kg',
    },
    { ocurridoEn: cuadro.ocurridoEn },
  )

  return cuadroDeResultado(lectura, cuadro.ocurridoEn)
}

/** Una sesión sintética con pesos distintos y sin decimales repetidos. */
function pesajesDe(cantidad: number): readonly PesajeDeLaVerdad[] {
  return Array.from({ length: cantidad }, (_, indice) => {
    const entero = 180 + ((indice * 37) % 420)
    const decimales = String((indice * 131) % 1000).padStart(3, '0')
    return {
      animalId: `animal-${String(indice + 1).padStart(3, '0')}`,
      arete: String(1000 + indice),
      kilos: `${entero}.${decimales}`,
    }
  })
}

describe('detector de pesos estables contra la sesión emulada', () => {
  it('100 animales sin fallas: 100 pesos, cada uno una vez y con el kilo exacto', () => {
    const pesajes = pesajesDe(100)
    const sesion = emularSesion(pesajes, {
      semilla: 20261205,
      intervaloDeCuadroMs: 1000,
    })

    expect(sesion.cuadros.some((cuadro) => cuadro.dudoso)).toBe(false)

    const cuadros = sesion.cuadros.map(leerCuadro)
    const resultado = detectarPesosEstables(cuadros)

    expect(resultado.casos).toEqual([])
    expect(resultado.pesos).toHaveLength(100)
    expect(new Set(resultado.pesos.map((peso) => peso.seFijoEn)).size).toBe(100)
    expect(resultado.pesos.map((peso) => peso.kilos)).toEqual(
      pesajes.map((pesaje) => pesaje.kilos),
    )

    for (const peso of resultado.pesos) {
      expect(peso.lectura.origen).toBe('pantalla')
      expect(peso.lectura.estable).toBe(true)
      expect(peso.lectura.calidad).toBe('observed')
      expect(peso.cuadros).toBeGreaterThanOrEqual(3)
    }
  }, 600_000)

  it('con fallas: ningún peso duplicado y cada caso raro queda marcado', () => {
    const pesajes = pesajesDe(24)
    const sesion = emularSesion(pesajes, {
      semilla: 7,
      intervaloDeCuadroMs: 500,
      fallas: {
        lodo: 0.2,
        dosAnimales: 0.2,
        noRegresaACero: 0.2,
        sinAsentar: 0.2,
      },
    })

    expect(sesion.cuadros.some((cuadro) => cuadro.dudoso)).toBe(true)

    const cuadros = sesion.cuadros.map(leerCuadro)
    const resultado = detectarPesosEstables(cuadros)

    /** El mismo peso no puede salir dos veces. */
    expect(new Set(resultado.pesos.map((peso) => peso.seFijoEn)).size).toBe(
      resultado.pesos.length,
    )
    expect(new Set(resultado.pesos.map((peso) => peso.kilos)).size).toBe(
      resultado.pesos.length,
    )

    type TipoDeCasoRaro = 'dos-animales' | 'no-regreso-a-cero' | 'peso-sin-asentar'
    const contarCasos = (tipo: TipoDeCasoRaro): number =>
      resultado.casos.filter((caso) => caso.tipo === tipo).length

    /**
     * Cada caso raro inyectado en el guion tiene que salir marcado, ni más ni
     * menos: si se perdiera uno, el conteo exacto lo delata.
     */
    const dosAnimalesEnElGuion = sesion.guion.filter(
      (animal) => animal.consumidoPor !== null,
    ).length
    const sinAsentarEnElGuion = sesion.guion.filter((animal) =>
      animal.fallas.includes('sin-asentar'),
    ).length
    const noRegresoACeroEnElGuion = sesion.guion.filter(
      (animal) =>
        animal.fallas.includes('no-regresa-a-cero') && animal.seAsentoEn !== null,
    ).length

    expect(dosAnimalesEnElGuion).toBeGreaterThan(0)
    expect(sinAsentarEnElGuion).toBeGreaterThan(0)
    expect(noRegresoACeroEnElGuion).toBeGreaterThan(0)
    expect(contarCasos('dos-animales')).toBe(dosAnimalesEnElGuion)
    expect(contarCasos('peso-sin-asentar')).toBe(sinAsentarEnElGuion)
    expect(contarCasos('no-regreso-a-cero')).toBe(noRegresoACeroEnElGuion)

    /** Un animal que se fue con otro no recibe un peso propio. */
    expect(resultado.pesos.length).toBeLessThan(pesajes.length)

    for (const peso of resultado.pesos) {
      expect(peso.lectura.calidad).toBe('observed')
    }
  }, 600_000)

  it('el mismo número quieto por mucho tiempo no da dos pesos', () => {
    const pesajes: readonly PesajeDeLaVerdad[] = [
      { animalId: 'animal-1', arete: '1001', kilos: '352.400' },
    ]
    const sesion = emularSesion(pesajes, {
      semilla: 3,
      intervaloDeCuadroMs: 500,
      estableMs: 12_000,
    })

    const resultado = detectarPesosEstables(sesion.cuadros.map(leerCuadro))

    expect(resultado.pesos).toHaveLength(1)
    expect(resultado.pesos[0]?.kilos).toBe('352.400')
    expect(resultado.casos).toEqual([])
  }, 600_000)

  it('la misma semilla y las mismas opciones dan la misma sesión', () => {
    const pesajes = pesajesDe(4)
    const primera = emularSesion(pesajes, { semilla: 11, intervaloDeCuadroMs: 1000 })
    const segunda = emularSesion(pesajes, { semilla: 11, intervaloDeCuadroMs: 1000 })

    expect(segunda.cuadros.map((cuadro) => cuadro.ocurridoEn)).toEqual(
      primera.cuadros.map((cuadro) => cuadro.ocurridoEn),
    )
    expect(segunda.cuadros.map((cuadro) => cuadro.verdad.texto)).toEqual(
      primera.cuadros.map((cuadro) => cuadro.verdad.texto),
    )
    expect(segunda.guion).toEqual(primera.guion)
  }, 600_000)
})
