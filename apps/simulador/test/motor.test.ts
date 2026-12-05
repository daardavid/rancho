import { describe, expect, it } from 'vitest'

import { validarEscenario, type Escenario, type TipoRancho } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import type {
  EventoCompra,
  EventoParto,
  EventoPesaje,
  EventoVenta,
} from '../src/motor/tipos'
import { FECHA_INICIO_POR_OMISION, sumarDias } from '../src/tiempo'

type DatosEscenario = {
  readonly tipoRancho: TipoRancho
  readonly cabezas: number
  readonly dias: number
  readonly semilla: number
  readonly potreros?: number
  readonly parametros?: Record<string, number>
}

function crearEscenario(datos: DatosEscenario): Escenario {
  return validarEscenario({
    id: `prueba-${datos.semilla}`,
    descripcion: 'Escenario sintético de prueba.',
    tipoRancho: datos.tipoRancho,
    cabezas: datos.cabezas,
    hectareas: 100,
    potreros: datos.potreros ?? 4,
    conectividad: 'sin-internet',
    equipos: [],
    dias: datos.dias,
    semilla: datos.semilla,
    ...(datos.parametros !== undefined ? { parametros: datos.parametros } : {}),
  })
}

describe('motor de vida', () => {
  it('con el mismo escenario y semilla produce la misma verdad byte por byte', () => {
    const escenario = crearEscenario({
      tipoRancho: 'engorda-pastoreo',
      cabezas: 12,
      dias: 90,
      semilla: 42,
    })

    const primera = simular(escenario)
    const segunda = simular(escenario)

    expect(primera.verdad).toBe(segunda.verdad)
    expect(primera.eventos).toEqual(segunda.eventos)
    expect(primera.verdad.endsWith('\n')).toBe(true)
    expect(primera.verdad.trimEnd().split('\n')).toHaveLength(primera.eventos.length)

    const otraSemilla = simular(
      crearEscenario({
        tipoRancho: 'engorda-pastoreo',
        cabezas: 12,
        dias: 90,
        semilla: 43,
      }),
    )
    expect(otraSemilla.verdad).not.toBe(primera.verdad)
  })

  it('en engorda-pastoreo pesa cada 15 días a cada animal presente', () => {
    const escenario = crearEscenario({
      tipoRancho: 'engorda-pastoreo',
      cabezas: 6,
      dias: 60,
      semilla: 3,
      parametros: {
        probabilidadCompraPorDia: 0,
        probabilidadMuerteBecerroPorDia: 0,
        pesoObjetivoVentaGramos: 9_999_999,
        diasEntrePesajes: 15,
        gananciaBecerroGramosPorDia: 800,
        ruidoGananciaBecerroGramos: 100,
      },
    })

    const { eventos } = simular(escenario)
    const pesajes = eventos.filter((evento): evento is EventoPesaje => evento.tipo === 'pesaje')
    expect(pesajes).toHaveLength(6 * 4)

    const porAnimal = new Map<string, EventoPesaje[]>()
    for (const pesaje of pesajes) {
      const lista = porAnimal.get(pesaje.animalId) ?? []
      lista.push(pesaje)
      porAnimal.set(pesaje.animalId, lista)
    }

    const inicio = escenario.fechaInicio ?? FECHA_INICIO_POR_OMISION
    const diasEsperados = [15, 30, 45, 60].map((dia) => sumarDias(inicio, dia))

    expect(porAnimal.size).toBe(6)
    for (const lista of porAnimal.values()) {
      expect(lista.map((pesaje) => pesaje.dia)).toEqual(diasEsperados)
      for (const pesaje of lista) {
        expect(pesaje.calidad).toBe('measured')
        expect(pesaje.kilos).toMatch(/^\d+\.\d{3}$/)
      }

      const kilos = lista.map((pesaje) => Number(pesaje.kilos))
      for (let i = 1; i < kilos.length; i += 1) {
        const anterior = kilos[i - 1] ?? Number.NaN
        const actual = kilos[i] ?? Number.NaN
        const gananciaDiaria = ((actual - anterior) * 1000) / 15
        expect(gananciaDiaria).toBeGreaterThanOrEqual(700)
        expect(gananciaDiaria).toBeLessThanOrEqual(900)
      }
    }
  })

  it('en engorda-pastoreo compra y vende por kilo', () => {
    const escenario = crearEscenario({
      tipoRancho: 'engorda-pastoreo',
      cabezas: 5,
      dias: 180,
      semilla: 7,
      parametros: {
        pesoInicialBecerroMinimoGramos: 200_000,
        pesoInicialBecerroMaximoGramos: 200_000,
        pesoObjetivoVentaGramos: 160_000,
        probabilidadCompraPorDia: 1,
        compraMinimaCabezas: 1,
        compraMaximaCabezas: 1,
        probabilidadMuerteBecerroPorDia: 0,
      },
    })

    const { eventos } = simular(escenario)
    const compras = eventos.filter(
      (evento): evento is EventoCompra => evento.tipo === 'compra',
    )
    const ventas = eventos.filter(
      (evento): evento is EventoVenta => evento.tipo === 'venta',
    )

    expect(compras.length).toBeGreaterThan(0)
    expect(ventas.length).toBeGreaterThan(0)
    for (const compra of compras) {
      expect(compra.precioPorKilo).toBe('52.00')
      for (const animal of compra.animales) {
        expect(animal.fechaNacimiento).toBeNull()
        expect(animal.kilos).toMatch(/^\d+\.\d{3}$/)
      }
    }
    for (const venta of ventas) {
      expect(venta.kilos).toMatch(/^\d+\.\d{3}$/)
      expect(venta.precioPorKilo).toBe('56.00')
      expect(venta.importe).toMatch(/^\d+\.\d{2}$/)
    }
  })

  it('en cria-extensiva cada parto crea un animal nuevo con su madre', () => {
    const escenario = crearEscenario({
      tipoRancho: 'cria-extensiva',
      cabezas: 30,
      dias: 365,
      semilla: 5,
      parametros: {
        probabilidadPrenezInicial: 1,
        probabilidadMuerteVacaPorDia: 0,
        probabilidadMuerteBecerroPorDia: 0,
      },
    })

    const resultado = simular(escenario)
    const partos = resultado.eventos.filter(
      (evento): evento is EventoParto => evento.tipo === 'parto',
    )
    expect(partos.length).toBeGreaterThan(0)

    const animales = new Map(resultado.animales.map((animal) => [animal.id, animal]))
    for (const parto of partos) {
      const cria = animales.get(parto.cria.id)
      expect(cria).toBeDefined()
      expect(cria?.madreId).toBe(parto.madreId)
      expect(cria?.fechaNacimiento).toBe(parto.dia)
      expect(cria?.motivoAlta).toBe('nacimiento')
      expect(parto.cria.madreId).toBe(parto.madreId)
      expect(animales.get(parto.madreId)?.categoria).toBe('vaca')
    }

    expect(
      resultado.animales.filter((animal) => animal.motivoAlta === 'nacimiento'),
    ).toHaveLength(partos.length)
  })

  it('declara las categorías del paquete y las usa en los animales', () => {
    const engorda = simular(
      crearEscenario({ tipoRancho: 'engorda-pastoreo', cabezas: 3, dias: 5, semilla: 2 }),
    )
    expect(engorda.categorias).toEqual(['becerro'])
    expect(engorda.animales.every((animal) => animal.categoria === 'becerro')).toBe(true)

    const cria = simular(
      crearEscenario({ tipoRancho: 'cria-extensiva', cabezas: 3, dias: 5, semilla: 2 }),
    )
    expect(cria.categorias).toEqual(['vaca', 'toro', 'becerro'])
  })

  it('rechaza un parámetro que el paquete no conoce', () => {
    const escenario = crearEscenario({
      tipoRancho: 'engorda-pastoreo',
      cabezas: 3,
      dias: 5,
      semilla: 1,
      parametros: { noExiste: 1 },
    })
    expect(() => simular(escenario)).toThrow(/Parámetro desconocido/)
  })

  it('corre 5,000 cabezas por 30 días en menos de 30 segundos', { timeout: 30_000 }, () => {
    const escenario = crearEscenario({
      tipoRancho: 'engorda-pastoreo',
      cabezas: 5_000,
      dias: 30,
      semilla: 11,
    })

    const inicio = performance.now()
    const resultado = simular(escenario)
    const segundos = (performance.now() - inicio) / 1000

    expect(resultado.eventos.length).toBeGreaterThan(5_000)
    expect(segundos).toBeLessThan(30)
  })
})
