import { describe, expect, it } from 'vitest'

import {
  mesDeRegion,
  nombreDeRegion,
  parametrosDeRegion,
} from '../src/datos/regiones'
import {
  PARAMETROS_RAZA,
  RAZA_REFERENCIA,
  mediaKg,
  nombreDeRaza,
  parametrosDeRaza,
} from '../src/datos/razas'
import { cargarEscenario } from '../src/escenario/cargador'
import {
  RAZAS,
  REGIONES,
  validarEscenario,
  type Escenario,
  type Raza,
  type Region,
  type TipoRancho,
} from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import { factoresDeRaza } from '../src/motor/razas'
import type { Animal, Evento } from '../src/motor/tipos'

/**
 * Pruebas de regiones y razas en el motor (R-83, INC-016, ADR-024).
 *
 * Aquí no se comprueba ningún dato de un rancho real: las razas, los pesos y
 * las temporadas son supuestos del laboratorio. Lo que se mide es que el
 * escenario declare su región y su mezcla, que el motor reparta las razas de
 * forma determinista y en la proporción declarada, y que la verdad lleve la
 * raza de cada animal.
 */

type DatosEscenario = {
  readonly cabezas: number
  readonly dias: number
  readonly semilla: number
  readonly tipoRancho?: TipoRancho
  readonly region?: Region
  readonly razas?: readonly { readonly raza: Raza; readonly proporcion: number }[]
  readonly parametros?: Record<string, number>
}

function escenario(datos: DatosEscenario): Escenario {
  return validarEscenario({
    id: `razas-${datos.semilla}`,
    descripcion: 'Escenario sintético de prueba de razas.',
    tipoRancho: datos.tipoRancho ?? 'engorda-pastoreo',
    cabezas: datos.cabezas,
    hectareas: 200,
    potreros: 4,
    conectividad: 'sin-internet',
    equipos: [],
    dias: datos.dias,
    semilla: datos.semilla,
    ...(datos.region !== undefined ? { region: datos.region } : {}),
    ...(datos.razas !== undefined ? { razas: datos.razas } : {}),
    ...(datos.parametros !== undefined ? { parametros: datos.parametros } : {}),
  })
}

/** Todos los animales que la verdad dio de alta, con su raza. */
function altasDe(eventos: readonly Evento[]): { id: string; raza: Raza }[] {
  const altas: { id: string; raza: Raza }[] = []
  for (const evento of eventos) {
    if (evento.tipo === 'alta') {
      altas.push({ id: evento.animal.id, raza: evento.animal.raza })
    }
    if (evento.tipo === 'parto') {
      altas.push({ id: evento.cria.id, raza: evento.cria.raza })
    }
    if (evento.tipo === 'compra') {
      for (const animal of evento.animales) {
        altas.push({ id: animal.id, raza: animal.raza })
      }
    }
  }
  return altas
}

describe('datos de razas y regiones', () => {
  it('cada raza del esquema tiene sus parámetros y cada región los suyos', () => {
    for (const raza of RAZAS) {
      const parametros = parametrosDeRaza(raza)
      expect(parametros.raza).toBe(raza)
      expect(parametros.pesoNacimientoKg.minimo).toBeGreaterThan(0)
      expect(parametros.pesoNacimientoKg.maximo).toBeGreaterThanOrEqual(
        parametros.pesoNacimientoKg.minimo,
      )
      expect(parametros.pesoAdultoKg.hembra.maximo).toBeGreaterThan(
        parametros.pesoNacimientoKg.maximo,
      )
      expect(parametros.gananciaGramosPorDia.becerro).toBeGreaterThan(0)
      // Todo parámetro es supuesto: o tiene fuente, o lo dice.
      expect(parametros.fuente !== null || parametros.supuesto.length > 0).toBe(true)
    }

    for (const region of REGIONES) {
      const parametros = parametrosDeRegion(region)
      expect(parametros.region).toBe(region)
      expect(parametros.meses).toHaveLength(12)
      expect(parametros.meses.map((mes) => mes.mes)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
      ])
      for (const mes of parametros.meses) {
        expect(mes.calidadPasto).toBeGreaterThan(0)
        expect(mes.calidadPasto).toBeLessThanOrEqual(1)
      }
      expect(parametros.fuente !== null || parametros.supuesto.length > 0).toBe(true)
    }
  })

  it('cada región tiene temporada de lluvias y de secas y las del trópico son más largas', () => {
    for (const region of REGIONES) {
      const parametros = parametrosDeRegion(region)
      const temporadas = new Set(parametros.meses.map((mes) => mes.temporada))
      expect(temporadas.has('lluvias')).toBe(true)
      expect(temporadas.has('secas')).toBe(true)
    }

    const lluviasDe = (region: Region): number =>
      parametrosDeRegion(region).meses.filter((mes) => mes.temporada === 'lluvias').length

    // Supuesto del laboratorio, no un dato medido: el trópico húmedo tiene más
    // meses de lluvias que el norte árido.
    expect(lluviasDe('tropico-humedo')).toBeGreaterThan(lluviasDe('norte-arido'))
  })

  it('el mes 1 es enero y el 12 es diciembre; un mes fuera de rango falla', () => {
    expect(mesDeRegion('tropico-humedo', 1).mes).toBe(1)
    expect(mesDeRegion('tropico-humedo', 12).mes).toBe(12)
    expect(() => mesDeRegion('tropico-humedo', 13)).toThrow(/Mes inválido/)
  })

  it('la raza de referencia tiene factor 1 en todo', () => {
    const factores = factoresDeRaza(RAZA_REFERENCIA)
    expect(factores.nacimiento).toBeCloseTo(1, 10)
    expect(factores.adulto.hembra).toBeCloseTo(1, 10)
    expect(factores.adulto.macho).toBeCloseTo(1, 10)
    for (const valor of Object.values(factores.ganancia)) {
      expect(valor).toBeCloseTo(1, 10)
    }
  })

  it('una raza más pesada tiene factores mayores y una lechera flaca, menores', () => {
    const charolais = factoresDeRaza('charolais')
    const jersey = factoresDeRaza('jersey')
    expect(charolais.nacimiento).toBeGreaterThan(1)
    expect(charolais.ganancia.becerro).toBeGreaterThan(1)
    expect(jersey.nacimiento).toBeLessThan(1)
    expect(jersey.ganancia.becerro).toBeLessThan(1)
  })

  it('los parámetros declaran su nombre para la ficha y no truenan con una raza vieja', () => {
    expect(nombreDeRaza('brahman')).toBe(PARAMETROS_RAZA.brahman.nombre)
    expect(nombreDeRaza('raza-que-no-existe')).toBe('raza-que-no-existe')
    expect(nombreDeRaza(null)).toBe('Sin raza declarada')
    expect(mediaKg({ minimo: 10, maximo: 20 })).toBe(15)

    expect(nombreDeRegion('tropico-humedo')).toBe(parametrosDeRegion('tropico-humedo').nombre)
    expect(nombreDeRegion('region-que-no-existe')).toBe('region-que-no-existe')
    expect(nombreDeRegion(undefined)).toBe('Sin región declarada')
  })
})

describe('esquema del escenario: región y mezcla de razas', () => {
  const base = {
    id: 'con-region',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 5,
    hectareas: 10,
    potreros: 2,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 30,
    semilla: 1,
  }

  it('sin región ni razas el escenario es del trópico húmedo con cruzas', () => {
    const escenarioSinNada = validarEscenario(base)
    expect(escenarioSinNada.region).toBe('tropico-humedo')
    expect(escenarioSinNada.razas).toEqual([{ raza: 'cruzas', proporcion: 1 }])
  })

  it('acepta una región y una mezcla que suma 1', () => {
    const escenarioConMezcla = validarEscenario({
      ...base,
      region: 'norte-arido',
      razas: [
        { raza: 'brangus', proporcion: 0.6 },
        { raza: 'criollo', proporcion: 0.4 },
      ],
    })
    expect(escenarioConMezcla.region).toBe('norte-arido')
    expect(escenarioConMezcla.razas).toHaveLength(2)
  })

  it('rechaza una región que no existe', () => {
    expect(() => validarEscenario({ ...base, region: 'patagonia' })).toThrow(/region/)
  })

  it('rechaza una mezcla que no suma 1', () => {
    expect(() =>
      validarEscenario({
        ...base,
        razas: [
          { raza: 'brangus', proporcion: 0.6 },
          { raza: 'criollo', proporcion: 0.2 },
        ],
      }),
    ).toThrow(/sumar 1/)
  })

  it('rechaza una raza repetida y una proporción fuera de rango', () => {
    expect(() =>
      validarEscenario({
        ...base,
        razas: [
          { raza: 'brangus', proporcion: 0.5 },
          { raza: 'brangus', proporcion: 0.5 },
        ],
      }),
    ).toThrow(/dos veces/)

    expect(() =>
      validarEscenario({ ...base, razas: [{ raza: 'brangus', proporcion: 1.5 }] }),
    ).toThrow(/0 a 1/)

    expect(() =>
      validarEscenario({ ...base, razas: [{ raza: 'brangus', proporcion: 0 }] }),
    ).toThrow(/mayor que 0/)
  })

  it('rechaza una raza que no conoce', () => {
    expect(() =>
      validarEscenario({ ...base, razas: [{ raza: 'limousin', proporcion: 1 }] }),
    ).toThrow(/Raza desconocida/)
  })
})

describe('razas en el motor', () => {
  it('misma semilla, mismas razas', () => {
    const uno = escenario({
      cabezas: 200,
      dias: 20,
      semilla: 12,
      razas: [
        { raza: 'brahman', proporcion: 0.5 },
        { raza: 'angus', proporcion: 0.5 },
      ],
    })
    const primera = altasDe(simular(uno).eventos)
    const segunda = altasDe(simular(uno).eventos)
    expect(primera).toEqual(segunda)
    expect(primera.length).toBe(200)
  })

  it('otra semilla reparte otras razas', () => {
    const razas = [
      { raza: 'brahman' as const, proporcion: 0.5 },
      { raza: 'angus' as const, proporcion: 0.5 },
    ]
    const uno = altasDe(
      simular(escenario({ cabezas: 200, dias: 1, semilla: 12, razas })).eventos,
    )
    const otro = altasDe(
      simular(escenario({ cabezas: 200, dias: 1, semilla: 13, razas })).eventos,
    )
    expect(uno.map((alta) => alta.raza)).not.toEqual(otro.map((alta) => alta.raza))
  })

  it('la proporción de razas de 1,000 animales se acerca a la del escenario', () => {
    const mezcla = [
      { raza: 'brahman' as const, proporcion: 0.4 },
      { raza: 'suizo' as const, proporcion: 0.35 },
      { raza: 'criollo' as const, proporcion: 0.25 },
    ]
    const resultado = simular(
      escenario({ cabezas: 1_000, dias: 1, semilla: 5, razas: mezcla }),
    )
    expect(resultado.animales).toHaveLength(1_000)

    for (const { raza, proporcion } of mezcla) {
      const cuantas = resultado.animales.filter((animal) => animal.raza === raza).length
      // Con 1,000 animales, cada raza queda a menos de 4 puntos de su
      // proporción. Un reparto roto (0 %, 100 %) no pasa esta prueba.
      expect(cuantas / 1_000).toBeCloseTo(proporcion, 1)
      expect(Math.abs(cuantas / 1_000 - proporcion)).toBeLessThan(0.04)
    }
  })

  it('la raza de cada animal queda en la verdad, en el alta, la compra y el parto', () => {
    const resultado = simular(
      escenario({
        tipoRancho: 'cria-extensiva',
        cabezas: 40,
        dias: 365,
        semilla: 21,
        razas: [
          { raza: 'brahman', proporcion: 0.7 },
          { raza: 'gyr', proporcion: 0.3 },
        ],
        parametros: { probabilidadPrenezInicial: 1, probabilidadMuerteVacaPorDia: 0 },
      }),
    )

    const permitidas = new Set<Raza>(['brahman', 'gyr'])
    for (const evento of resultado.eventos) {
      if (evento.tipo === 'alta') {
        expect(permitidas.has(evento.animal.raza)).toBe(true)
      }
      if (evento.tipo === 'parto') {
        expect(permitidas.has(evento.cria.raza)).toBe(true)
      }
    }

    // Los animales del resultado (el estado final del motor) también la traen.
    for (const animal of resultado.animales) {
      expect(permitidas.has(animal.raza)).toBe(true)
    }
  })

  it('una cría hereda la raza de su madre', () => {
    const resultado = simular(
      escenario({
        tipoRancho: 'cria-extensiva',
        cabezas: 20,
        dias: 365,
        semilla: 21,
        razas: [
          { raza: 'brahman', proporcion: 0.5 },
          { raza: 'holstein', proporcion: 0.5 },
        ],
        parametros: {
          probabilidadPrenezInicial: 1,
          probabilidadMuerteVacaPorDia: 0,
          probabilidadMuerteBecerroPorDia: 0,
        },
      }),
    )
    const madres = new Map<string, Animal>(
      resultado.animales.map((animal) => [animal.id, animal]),
    )
    const partos = resultado.eventos.filter((evento) => evento.tipo === 'parto')
    expect(partos.length).toBeGreaterThan(0)
    for (const parto of partos) {
      if (parto.tipo !== 'parto') {
        continue
      }
      expect(parto.cria.raza).toBe(madres.get(parto.madreId)?.raza)
    }
  })

  it('un escenario sin mezcla se comporta igual que la raza de referencia', () => {
    // La verdad de un escenario sin `razas` y la de uno con solo `cruzas` es
    // la misma, campo por campo, incluida la raza de cada animal.
    const sinMezcla = simular(escenario({ cabezas: 30, dias: 60, semilla: 9 }))
    const conCruzas = simular(
      escenario({
        cabezas: 30,
        dias: 60,
        semilla: 9,
        razas: [{ raza: 'cruzas', proporcion: 1 }],
      }),
    )
    expect(sinMezcla.verdad).toBe(conCruzas.verdad)
  })

  it('una raza de más ganancia engorda más que una de menos, con el mismo manejo', () => {
    const parametros = {
      probabilidadCompraPorDia: 0,
      probabilidadMuerteBecerroPorDia: 0,
      pesoObjetivoVentaGramos: 9_999_999,
      pesoInicialBecerroMinimoGramos: 200_000,
      pesoInicialBecerroMaximoGramos: 200_000,
    }
    const pesadoDe = (raza: Raza): number => {
      const resultado = simular(
        escenario({
          cabezas: 1,
          dias: 120,
          semilla: 3,
          razas: [{ raza, proporcion: 1 }],
          parametros,
        }),
      )
      const animal = resultado.animales[0]
      expect(animal).toBeDefined()
      return animal?.pesoGramos ?? 0
    }

    // Supuesto del laboratorio: charolais gana más por día que jersey. Con el
    // mismo peso de entrada y los mismos 120 días, tiene que terminar más
    // pesado. No se comprueba cuánto: eso sería inventar un dato de campo.
    expect(pesadoDe('charolais')).toBeGreaterThan(pesadoDe('jersey'))
    expect(pesadoDe('jersey')).toBeLessThan(pesadoDe(RAZA_REFERENCIA))
  })

  it('repartir razas no mueve el manejo del paquete', () => {
    // La misma semilla con dos mezclas distintas da los mismos días de pesaje:
    // las razas tienen su propio flujo de azar. Solo cambian los kilos.
    const conUnaRaza = simular(
      escenario({
        cabezas: 40,
        dias: 90,
        semilla: 31,
        razas: [{ raza: 'cruzas', proporcion: 1 }],
      }),
    )
    const conDosRazas = simular(
      escenario({
        cabezas: 40,
        dias: 90,
        semilla: 31,
        razas: [
          { raza: 'brahman', proporcion: 0.5 },
          { raza: 'charolais', proporcion: 0.5 },
        ],
      }),
    )
    const diasDePesaje = (eventos: readonly Evento[]): string[] =>
      eventos
        .filter((evento) => evento.tipo === 'pesaje')
        .map((evento) => (evento.tipo === 'pesaje' ? `${evento.dia}:${evento.animalId}` : ''))
    expect(diasDePesaje(conUnaRaza.eventos)).toEqual(diasDePesaje(conDosRazas.eventos))
  })
})

describe('escenarios nuevos de cada región', () => {
  const nuevos = ['norte-arido-300', 'altiplano-lechero-200', 'occidente-engorda-500']

  for (const id of nuevos) {
    it(`${id} corre 180 días en menos de 30 segundos`, { timeout: 30_000 }, () => {
      const cargado = cargarEscenario(id)
      expect(cargado.dias).toBe(180)

      const inicio = performance.now()
      const resultado = simular(cargado)
      const segundos = (performance.now() - inicio) / 1000

      expect(segundos).toBeLessThan(30)
      expect(resultado.eventos.length).toBeGreaterThan(0)
      expect(resultado.animales.length).toBeGreaterThan(0)
    })

    it(`${id} usa su región y sus razas en la verdad`, () => {
      const cargado = cargarEscenario(id)
      const resultado = simular(cargado)
      const permitidas = new Set(cargado.razas.map((entrada) => entrada.raza))
      for (const animal of resultado.animales) {
        expect(permitidas.has(animal.raza)).toBe(true)
      }
      expect(resultado.escenario.region).toBe(cargado.region)
    })

    it(`${id} es reproducible byte por byte`, () => {
      const cargado = cargarEscenario(id)
      expect(simular(cargado).verdad).toBe(simular(cargado).verdad)
    })
  }
})
