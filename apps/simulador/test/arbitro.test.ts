import { describe, expect, it } from 'vitest'

import { arbitrar } from '../src/arbitro/arbitro'
import { AYUDA, leerArgumentos, ArgumentosDeLineaBaseInvalidosError } from '../src/arbitro/cli'
import { leerCsv, columna, CsvInvalidoError } from '../src/arbitro/csv'
import { reporteEnJson, reporteEnMarkdown } from '../src/arbitro/reporte'
import type {
  AnimalEnRancho,
  RegistrosDeRancho,
} from '../src/arbitro/tipos'
import type { TrazaDeCaptura } from '../src/captura/manual'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import type { AnimalEnVerdad, Evento } from '../src/motor/tipos'

/**
 * El árbitro (R-50), con verdad y registros armados a mano.
 *
 * Nada de esto corre el motor ni la base: se arma un caso chico, se sabe de
 * antemano qué debe salir y se comprueba cada métrica. Así un cambio en el
 * motor o en la app no puede mover el resultado esperado sin que alguien lo
 * note.
 */

const ESCENARIO: Escenario = validarEscenario({
  id: 'arbitro-prueba',
  descripcion: 'Escenario sintético para el árbitro.',
  tipoRancho: 'engorda-pastoreo',
  cabezas: 2,
  hectareas: 50,
  potreros: 1,
  conectividad: 'sin-internet',
  equipos: [],
  dias: 1,
  semilla: 3,
})

const A_VEJO = 'id-viejo'
const A = 'id-a'
const B = 'id-b'

function animalDeVerdad(id: string, sexo: 'macho' | 'hembra', arete: string): AnimalEnVerdad {
  return {
    id,
    arete,
    chip: false,
    sexo,
    categoria: 'becerro',
    fechaNacimiento: null,
    kilos: '200.000',
    potrero: 'P1',
    madreId: null,
    raza: 'cruzas',
  }
}

/**
 * Verdad de juguete:
 *
 * - Dos altas (A y B), cada una con su arete el mismo día.
 * - Dos pesajes medidos: A y B.
 * - Una venta de A.
 *
 * RANCHO guarda el SINIIGA en su propia tabla, así que un alta con arete son
 * dos hechos: el animal y su marca. Total: 2 altas + 2 marcas + 2 pesajes +
 * 1 venta = 7 expectativas.
 */
function verdad(): readonly Evento[] {
  return [
    { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(A, 'hembra', 'MX-A') },
    { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(B, 'macho', 'MX-B') },
    { tipo: 'pesaje', dia: '2026-01-02', animalId: A, arete: 'MX-A', kilos: '210.000', calidad: 'measured', potrero: 'P1' },
    { tipo: 'pesaje', dia: '2026-01-02', animalId: B, arete: 'MX-B', kilos: '205.000', calidad: 'measured', potrero: 'P1' },
    { tipo: 'venta', dia: '2026-01-03', animalId: A, kilos: '212.000', precioPorKilo: '50.00', importe: '10600.00' },
  ]
}

const IDENTIDAD: Readonly<Record<string, string>> = {
  [A]: 'uuid-a',
  [B]: 'uuid-b',
  [A_VEJO]: 'uuid-viejo',
}

function animalEnRancho(datos: {
  readonly id: string
  readonly sexo?: string
  readonly categoria?: string
  readonly salida?: { readonly motivo: string; readonly fecha: string } | null
  readonly marcas?: readonly { readonly valor: string; readonly desde: string }[]
}): AnimalEnRancho {
  return {
    id: datos.id,
    sexo: datos.sexo ?? 'female',
    categoria: datos.categoria ?? 'calf',
    activo: datos.salida === undefined || datos.salida === null,
    salida: datos.salida ?? null,
    marcas: (datos.marcas ?? []).map((marca) => ({
      tipo: 'siniiga',
      valor: marca.valor,
      desde: marca.desde,
      estado: 'active',
    })),
  }
}

/**
 * Un RANCHO impecable: todo lo de la verdad, nada de más, cada peso en su
 * animal. Es el punto de partida de las pruebas; cada caso le rompe una cosa.
 */
function ranchoImpecable(): RegistrosDeRancho {
  return {
    animales: [
      animalEnRancho({
        id: 'uuid-a',
        marcas: [{ valor: 'MX-A', desde: '2026-01-01' }],
        salida: { motivo: 'sale', fecha: '2026-01-03' },
      }),
      animalEnRancho({
        id: 'uuid-b',
        sexo: 'male',
        marcas: [{ valor: 'MX-B', desde: '2026-01-01' }],
      }),
    ],
    pesos: [
      { animalId: 'uuid-a', dia: '2026-01-02', kilos: '210.000', calidad: 'measured' },
      { animalId: 'uuid-b', dia: '2026-01-02', kilos: '205.000', calidad: 'measured' },
    ],
    nacimientos: [],
  }
}

function trazaImpecable(): TrazaDeCaptura {
  return {
    // 2 altas + 2 marcas + 1 sesión de pesaje + 2 renglones + 1 venta = 8.
    toquesHumanos: 8,
    identidad: IDENTIDAD,
    hechos: [
      { tipo: 'alta', animalId: A, diaDelHecho: '2026-01-01', diaDelTecleo: '2026-01-01' },
      { tipo: 'marca', animalId: A, diaDelHecho: '2026-01-01', diaDelTecleo: '2026-01-01' },
      { tipo: 'alta', animalId: B, diaDelHecho: '2026-01-01', diaDelTecleo: '2026-01-01' },
      { tipo: 'marca', animalId: B, diaDelHecho: '2026-01-01', diaDelTecleo: '2026-01-01' },
      { tipo: 'salida', animalId: A, diaDelHecho: '2026-01-03', diaDelTecleo: '2026-01-03' },
    ],
    pesos: [
      { animalId: A, diaDeLaVerdad: '2026-01-02', diaDelTecleo: '2026-01-02', canal: 'bascula', kilos: '210.000' },
      { animalId: B, diaDeLaVerdad: '2026-01-02', diaDelTecleo: '2026-01-02', canal: 'bascula', kilos: '205.000' },
    ],
    huecos: [],
  }
}

describe('árbitro: un RANCHO impecable', () => {
  it('cubre todo, todo es exacto y no hay duplicados', () => {
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.eventosEnLaVerdad).toBe(7)
    expect(reporte.metricas.cobertura).toEqual({
      eventos: 7,
      cubiertos: 7,
      noEnviados: 0,
      sinDestino: 0,
      faltantes: 0,
      exactos: 7,
    })
    expect(reporte.metricas.exactitud).toBe(1)
    expect(reporte.metricas.coberturaSobreIntentados).toBe(1)
    expect(reporte.metricas.duplicados).toBe(0)
    expect(reporte.metricas.toquesHumanos).toBe(8)
    // 8 toques sobre 7 eventos = 114.29 por cada 100.
    expect(reporte.metricas.toquesHumanosPorCien).toBe(114.29)
    expect(reporte.metricas.latencia).toEqual({
      horasPromedio: 0,
      horasMediana: 0,
      horasMaxima: 0,
      medidos: 7,
      sinMedir: 0,
    })
    expect(reporte.peores).toEqual([])
  })

  it('los dos pesos que salieron de la báscula cuentan como medidos honestos', () => {
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.calidad).toEqual({
      pesadosEnRancho: 2,
      medidosEnRancho: 2,
      medidosHonestos: 2,
      medidosDeshonestos: 0,
      medidosSinClasificar: 0,
      basculaSinMedir: 0,
      medidosSobrePesados: 1,
    })
  })
})

describe('árbitro: un peso tecleado de un mensaje', () => {
  it('no se cuenta como measured honesto aunque RANCHO lo haya guardado así', () => {
    const traza = trazaImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      // El peso de B se tecleó de un mensaje, pero quedó como `measured`.
      traza: {
        ...traza,
        pesos: traza.pesos.map((peso) =>
          peso.animalId === B ? { ...peso, canal: 'mensaje' as const } : peso,
        ),
      },
      identidad: IDENTIDAD,
    })

    expect(reporte.metricas.calidad.medidosHonestos).toBe(1)
    expect(reporte.metricas.calidad.medidosDeshonestos).toBe(1)
    expect(reporte.metricas.calidad.medidosEnRancho).toBe(2)

    // El evento sigue cubierto, pero ya no es exacto: la calidad es falsa.
    expect(reporte.metricas.cobertura.cubiertos).toBe(7)
    expect(reporte.metricas.cobertura.exactos).toBe(6)
    expect(reporte.peores.some((peor) => peor.problema.includes('tecleó de un mensaje'))).toBe(true)
  })

  it('sin traza no hay canal: el measured queda sin clasificar y no se da por bueno', () => {
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
    })

    // Sin traza, un hecho no es «no enviado»: se empareja como cualquier otro.
    expect(reporte.metricas.cobertura).toEqual({
      eventos: 7,
      cubiertos: 7,
      noEnviados: 0,
      sinDestino: 0,
      faltantes: 0,
      exactos: 7,
    })
    expect(reporte.metricas.duplicados).toBe(0)

    expect(reporte.metricas.calidad.medidosEnRancho).toBe(2)
    expect(reporte.metricas.calidad.medidosHonestos).toBe(0)
    expect(reporte.metricas.calidad.medidosSinClasificar).toBe(2)
    expect(reporte.metricas.latencia.medidos).toBe(0)
    expect(reporte.metricas.toquesHumanosPorCien).toBeNull()
    expect(reporte.supuestos.some((supuesto) => supuesto.includes('sin traza'))).toBe(true)
  })
})

describe('árbitro: un duplicado', () => {
  it('cuenta el hecho que ninguna verdad explica y lo deja fuera de la cobertura', () => {
    const registros = ranchoImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...registros,
        // Tercer peso de A: RANCHO ya tenía el del 2 de enero.
        pesos: [
          ...registros.pesos,
          { animalId: 'uuid-a', dia: '2026-01-04', kilos: '215.000', calidad: 'measured' },
        ],
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.duplicados).toBe(1)
    // La cobertura no cambia: el duplicado es de más, no de menos.
    expect(reporte.metricas.cobertura.cubiertos).toBe(7)
    expect(reporte.metricas.cobertura.faltantes).toBe(0)
  })
})

describe('árbitro: un arete equivocado', () => {
  it('deja un peso bajo otro animal y lo cuenta como duplicado, no como cubierto', () => {
    const registros = ranchoImpecable()
    /**
     * La persona pesó a A y a B en la misma sesión, pero tecleó el arete de B
     * y el segundo renglón se guardó otra vez sobre A. RANCHO tiene dos pesos
     * de A el 2 de enero y ninguno de B.
     */
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...registros,
        pesos: [
          { animalId: 'uuid-a', dia: '2026-01-02', kilos: '210.000', calidad: 'measured' },
          { animalId: 'uuid-a', dia: '2026-01-02', kilos: '205.000', calidad: 'measured' },
        ],
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    // El pesaje de A se cubre; el de B no.
    expect(reporte.metricas.cobertura.cubiertos).toBe(6)
    expect(reporte.metricas.cobertura.faltantes).toBe(1)
    // Y el peso de más queda como hecho que la verdad no explica.
    expect(reporte.metricas.duplicados).toBe(1)

    // Las faltantes van primero; entre ellas, el pesaje de B.
    const perdido = reporte.peores[0]
    expect(perdido?.tipo).toBe('pesaje')
    expect(perdido?.faltante).toBe(true)
    expect(perdido?.evento).toContain(B)

    // Y el arete equivocado se ve como un peso de A que ninguna verdad explica.
    expect(perdido).toBeDefined()
  })
})

describe('árbitro: un evento sin destino', () => {
  it('un faltante se cuenta aparte y no ensucia la cobertura', () => {
    const eventos = [
      ...verdad(),
      { tipo: 'faltante', dia: '2026-01-05', animalId: B },
    ] as const

    const reporte = arbitrar(ESCENARIO, {
      eventos,
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.cobertura.sinDestino).toBe(1)
    expect(reporte.metricas.cobertura.cubiertos).toBe(7)
    expect(reporte.metricas.cobertura.faltantes).toBe(0)
    expect(reporte.metricas.sinDestino).toEqual([
      { tipo: 'faltante', eventos: 1, motivo: expect.stringContaining('no es una baja') },
    ])
    // La cobertura sobre lo intentado no se castiga por algo que RANCHO no guarda.
    expect(reporte.metricas.coberturaSobreIntentados).toBe(1)
  })
})

describe('árbitro: un hueco de pesaje', () => {
  it('un «no se pesó» no cubre el pesaje y no da de baja al animal', () => {
    const traza = trazaImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...ranchoImpecable(),
        // B quedó en hueco: su peso no está.
        pesos: [{ animalId: 'uuid-a', dia: '2026-01-02', kilos: '210.000', calidad: 'measured' }],
      },
      identidad: IDENTIDAD,
      traza: {
        ...traza,
        pesos: traza.pesos.filter((peso) => peso.animalId === A),
        huecos: [{ animalId: B, diaDeLaVerdad: '2026-01-02' }],
      },
    })

    expect(reporte.metricas.cobertura.faltantes).toBe(1)
    expect(reporte.peores[0]?.problema).toContain('no se pesó')
    expect(reporte.metricas.calidad.pesadosEnRancho).toBe(1)
  })
})

describe('árbitro: no enviado y fecha corrida', () => {
  it('un hecho que el emulador no mandó se separa de uno que se perdió', () => {
    const traza = trazaImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: {
        ...traza,
        hechos: traza.hechos.filter(
          (hecho) => !(hecho.tipo === 'marca' && hecho.animalId === B),
        ),
      },
    })

    expect(reporte.metricas.cobertura.noEnviados).toBe(1)
    // La marca de B sí está en RANCHO aunque el emulador diga que no la mandó:
    // el árbitro no la inventa como faltante, la cuenta como duplicado.
    expect(reporte.metricas.duplicados).toBe(1)
  })

  it('un retraso de tecleo se ve en la latencia y no en la exactitud', () => {
    const traza = trazaImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: {
        ...traza,
        hechos: traza.hechos.map((hecho) =>
          hecho.tipo === 'alta'
            ? { ...hecho, diaDelTecleo: '2026-01-03' }
            : hecho,
        ),
      },
    })

    expect(reporte.metricas.cobertura.exactos).toBe(7)
    expect(reporte.metricas.latencia.horasMaxima).toBe(48)
  })
})

describe('árbitro: fechas y valores', () => {
  it('una fecha corrida en la sesión deja el pesaje sin cubrir', () => {
    const registros = ranchoImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...registros,
        pesos: registros.pesos.map((peso) =>
          peso.animalId === 'uuid-a' ? { ...peso, dia: '2026-01-03' } : peso,
        ),
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.cobertura.faltantes).toBe(1)
  })

  it('un peso dentro de la tolerancia es exacto; uno fuera no', () => {
    const conMedio = ranchoImpecable()
    const dentro = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...conMedio,
        pesos: conMedio.pesos.map((peso) =>
          peso.animalId === 'uuid-a' ? { ...peso, kilos: '210.400' } : peso,
        ),
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })
    expect(dentro.metricas.cobertura.exactos).toBe(7)

    const fuera = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...conMedio,
        pesos: conMedio.pesos.map((peso) =>
          peso.animalId === 'uuid-a' ? { ...peso, kilos: '210.600' } : peso,
        ),
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })
    expect(fuera.metricas.cobertura.exactos).toBe(6)
    expect(fuera.metricas.cobertura.cubiertos).toBe(7)
  })

  it('un sexo equivocado en el alta es inexacto pero sigue cubierto', () => {
    const registros = ranchoImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        ...registros,
        animales: registros.animales.map((animal) =>
          animal.id === 'uuid-b' ? { ...animal, sexo: 'female' } : animal,
        ),
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.cobertura.cubiertos).toBe(7)
    expect(reporte.metricas.cobertura.exactos).toBe(6)
  })
})

describe('árbitro: animales de otra corrida', () => {  it('lo que dejó otra corrida en el mismo RANCHO no es duplicado', () => {
    const registros = ranchoImpecable()
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: {
        animales: [
          ...registros.animales,
          animalEnRancho({ id: 'uuid-de-otra-corrida' }),
        ],
        pesos: [
          ...registros.pesos,
          { animalId: 'uuid-de-otra-corrida', dia: '2026-01-02', kilos: '199.000', calidad: 'measured' },
        ],
        nacimientos: [],
      },
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })

    expect(reporte.metricas.duplicados).toBe(0)
    expect(reporte.metricas.calidad.pesadosEnRancho).toBe(2)
  })
})

describe('árbitro: nacimientos', () => {
  it('empareja el parto con el id de RANCHO, no con el id de la verdad', () => {
    const crias = 'cria-1'
    const eventos: Evento[] = [
      {
        tipo: 'parto',
        dia: '2026-02-01',
        madreId: 'madre-1',
        cria: animalDeVerdad(crias, 'hembra', 'MX-C'),
      },
    ]
    const reporte = arbitrar(ESCENARIO, {
      eventos,
      registros: {
        // El parto con arete deja dos hechos en RANCHO: el animal y su marca.
        animales: [
          animalEnRancho({ id: 'uuid-cria', marcas: [{ valor: 'MX-C', desde: '2026-02-01' }] }),
        ],
        pesos: [],
        nacimientos: [{ animalId: 'uuid-cria', dia: '2026-02-01' }],
      },
      identidad: { [crias]: 'uuid-cria' },
      traza: {
        toquesHumanos: 1,
        identidad: { [crias]: 'uuid-cria' },
        hechos: [
          { tipo: 'nacimiento', animalId: crias, diaDelHecho: '2026-02-01', diaDelTecleo: '2026-02-01' },
        ],
        pesos: [],
        huecos: [],
      },
    })

    expect(reporte.metricas.cobertura.cubiertos).toBe(2)
    expect(reporte.metricas.cobertura.faltantes).toBe(0)
    expect(reporte.metricas.duplicados).toBe(0)
    expect(reporte.metricas.cobertura.exactos).toBe(2)
  })

  it('la marca que viaja con el parto no cuenta como duplicado', () => {
    const crias = 'cria-arete'
    const reporte = arbitrar(ESCENARIO, {
      eventos: [
        {
          tipo: 'parto',
          dia: '2026-02-01',
          madreId: 'madre-1',
          cria: animalDeVerdad(crias, 'hembra', 'MX-E'),
        },
      ],
      registros: {
        animales: [
          animalEnRancho({ id: 'uuid-cria', marcas: [{ valor: 'MX-E', desde: '2026-02-01' }] }),
        ],
        pesos: [],
        nacimientos: [{ animalId: 'uuid-cria', dia: '2026-02-01' }],
      },
      identidad: { [crias]: 'uuid-cria' },
      traza: {
        toquesHumanos: 1,
        identidad: { [crias]: 'uuid-cria' },
        hechos: [
          { tipo: 'nacimiento', animalId: crias, diaDelHecho: '2026-02-01', diaDelTecleo: '2026-02-01' },
        ],
        pesos: [],
        huecos: [],
      },
    })

    expect(reporte.metricas.duplicados).toBe(0)
    expect(reporte.metricas.cobertura.cubiertos).toBe(2)
    expect(reporte.metricas.cobertura.exactos).toBe(2)
  })

  it('un parto sin fecha anotada queda cubierto pero inexacto', () => {
    const crias = 'cria-2'
    const reporte = arbitrar(ESCENARIO, {
      eventos: [
        {
          tipo: 'parto',
          dia: '2026-02-01',
          madreId: 'madre-1',
          cria: animalDeVerdad(crias, 'hembra', 'MX-D'),
        },
      ],
      registros: {
        animales: [
          animalEnRancho({ id: 'uuid-cria', marcas: [{ valor: 'MX-D', desde: '2026-02-01' }] }),
        ],
        pesos: [],
        nacimientos: [{ animalId: 'uuid-cria', dia: null }],
      },
      identidad: { [crias]: 'uuid-cria' },
      traza: {
        toquesHumanos: 1,
        identidad: { [crias]: 'uuid-cria' },
        hechos: [
          { tipo: 'nacimiento', animalId: crias, diaDelHecho: '2026-02-01', diaDelTecleo: '2026-02-01' },
        ],
        pesos: [],
        huecos: [],
      },
    })

    expect(reporte.metricas.cobertura.cubiertos).toBe(2)
    expect(reporte.metricas.cobertura.exactos).toBe(1)
    expect(reporte.peores[0]?.problema).toContain('no se anotó')
  })
})

describe('árbitro: los aretes de dos escenarios', () => {
  it('no chocan en el mismo RANCHO: el SINIIGA es único en todo el rancho', () => {
    const balancan = validarEscenario({
      id: 'balancan-hoy',
      tipoRancho: 'engorda-pastoreo',
      cabezas: 3,
      hectareas: 50,
      potreros: 1,
      conectividad: 'sin-internet',
      equipos: [],
      dias: 15,
      semilla: 7,
    })
    const tradicional = validarEscenario({
      id: 'tradicional-100',
      tipoRancho: 'cria-extensiva',
      cabezas: 3,
      hectareas: 50,
      potreros: 1,
      conectividad: 'sin-internet',
      equipos: [],
      dias: 15,
      semilla: 21,
    })

    const aretesDe = (escenario: Escenario): Set<string> => {
      const aretes = new Set<string>()
      for (const evento of simular(escenario).eventos) {
        if (evento.tipo === 'alta' && evento.animal.arete !== null) {
          aretes.add(evento.animal.arete)
        }
        if (evento.tipo === 'arete') {
          aretes.add(evento.arete)
        }
      }
      return aretes
    }

    const unos = aretesDe(balancan)
    const otros = aretesDe(tradicional)
    expect(unos.size).toBeGreaterThan(0)
    expect(otros.size).toBeGreaterThan(0)

    const choques = [...unos].filter((arete) => otros.has(arete))
    expect(choques).toEqual([])
  })
})

describe('árbitro: la línea de base', () => {
  it('cada opción que anuncia la ayuda se puede usar de verdad', () => {
    /**
     * La ayuda no puede ofrecer una bandera que el lector de argumentos
     * rechaza: quien la use se lleva un error por una opción documentada. Las
     * banderas que la ayuda escribe con `<valor>` reciben uno; las demás no,
     * porque son de encendido y apagado.
     */
    const anunciadas = [...AYUDA.matchAll(/^\s{2}(--[a-z-]+)(\s+<[^>]+>)?/gm)].map(
      (coincidencia) => ({
        bandera: coincidencia[1] ?? '',
        llevaValor: coincidencia[2] !== undefined,
      }),
    )
    expect(anunciadas.length).toBeGreaterThan(0)

    /**
     * `--ayuda` no la lee `leerArgumentos`: la atiende la entrada de la CLI
     * antes de resolver nada, y ahí se queda.
     */
    const deLaEntrada = new Set(['--ayuda'])

    for (const { bandera, llevaValor } of anunciadas) {
      if (deLaEntrada.has(bandera)) {
        continue
      }
      const args = ['--escenario', 'balancan-hoy', bandera]
      if (llevaValor) {
        args.push('1')
      }
      expect(
        () => leerArgumentos(args),
        `${bandera} se anuncia en la ayuda y no se acepta`,
      ).not.toThrow(ArgumentosDeLineaBaseInvalidosError)
    }
  })

  it('una bandera que no está en la ayuda se rechaza con una frase clara', () => {
    expect(() => leerArgumentos(['--escenario', 'balancan-hoy', '--nivel-sesion', 'normal'])).toThrow(
      /Argumento desconocido: «--nivel-sesion»/,
    )
  })
})

describe('árbitro: el reporte', () => {
  it('el mismo escenario y la misma semilla dan el mismo JSON, byte por byte', () => {    const entrada = {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    }
    const primera = reporteEnJson(arbitrar(ESCENARIO, entrada))
    const segunda = reporteEnJson(arbitrar(ESCENARIO, entrada))

    expect(segunda).toBe(primera)
    // Sin marcas de tiempo: un JSON de reporte no lleva la hora del reloj.
    expect(primera).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
  })

  it('el Markdown lleva el escenario, la semilla, las métricas y los supuestos', () => {
    const markdown = reporteEnMarkdown(
      arbitrar(ESCENARIO, {
        eventos: verdad(),
        registros: ranchoImpecable(),
        identidad: IDENTIDAD,
        traza: trazaImpecable(),
      }),
    )

    expect(markdown).toContain('arbitro-prueba')
    expect(markdown).toContain('Semilla: 3')
    expect(markdown).toContain('Cobertura')
    expect(markdown).toContain('Calidad honesta')
    expect(markdown).toContain('Supuestos')
    expect(markdown).toContain('Las 20 peores discrepancias')
  })

  it('la sección de sesión se imprime con sus números y sus supuestos', () => {
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })
    const markdown = reporteEnMarkdown({
      ...reporte,
      sesion: {
        titulo: 'Sesión de pesaje por video con voz (sesión simulada)',
        corridas: [
          {
            nivel: 'normal',
            fuente: 'voz',
            dias: 1,
            animalesDeLaVerdad: 20,
            pesosDetectados: 19,
            pesosPerdidos: 1,
            duplicados: 0,
            errorEnKilos: 0,
            peorErrorKilos: null,
            animalesEquivocados: 1,
            filas: 21,
            filasConDuda: 4,
            huecos: 2,
            toquesHumanos: 6,
          },
        ],
        supuestos: ['las tasas de falla de los tres niveles son supuestos del laboratorio'],
        niveles: [
          {
            nivel: 'normal (supuesto)',
            tasas: [{ nombre: 'báscula: cuadro con lodo', valor: '0.05' }],
          },
        ],
        porTemperamento: [
          {
            nivel: 'normal',
            fuente: 'voz',
            filas: [
              {
                temperamento: 4,
                animales: 3,
                subieron: 2,
                pesosPerdidos: 1,
                identidadesFaltantes: 1,
                tiempoExtraMs: 2400,
                perdidosPorAnimal: 0.5,
              },
            ],
          },
        ],
        equivocados: [
          {
            nivel: 'normal',
            fuente: 'voz',
            dia: '2026-01-16',
            animalDeLaVerdad: 'animal-000003',
            kilosDeLaVerdad: '230.476',
            aretePegado: '000000002',
            dudas: ['baja-confianza'],
          },
        ],
        equivocadosSinDuda: 0,
      },
    })

    expect(markdown).toContain('Sesión de pesaje por video con voz')
    expect(markdown).toContain('| normal | voz | 1 | 20 | 19 | 1 | 0 | 0 |')
    expect(markdown).toContain('animal-000003')
    expect(markdown).toContain('supuestos del laboratorio')
    /** Un número se lee junto a la tasa que lo produjo. */
    expect(markdown).toContain('Tasas de falla de cada nivel')
    expect(markdown).toContain('báscula: cuadro con lodo: 0.05')
    /** Un equivocado sin duda no se grita cuando no lo hay. */
    expect(markdown).not.toContain('**Alarma:**')
  })

  it('un peso con animal equivocado sin duda se marca como alarma', () => {
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: ranchoImpecable(),
      identidad: IDENTIDAD,
      traza: trazaImpecable(),
    })
    const markdown = reporteEnMarkdown({
      ...reporte,
      sesion: {
        titulo: 'Sesión',
        corridas: [],
        supuestos: [],
        niveles: [],
        porTemperamento: [],
        equivocados: [
          {
            nivel: 'normal',
            fuente: 'voz',
            dia: '2026-01-16',
            animalDeLaVerdad: 'animal-000003',
            kilosDeLaVerdad: '230.476',
            aretePegado: '000000002',
            dudas: [],
          },
        ],
        equivocadosSinDuda: 1,
      },
    })

    /** Una fila limpia con el animal equivocado es un error del producto. */
    expect(markdown).toContain('**ninguna**')
    expect(markdown).toContain('**Alarma:**')
  })

  it('una corrida que no habló con RANCHO no finge métricas de captura', () => {
    const reporte = arbitrar(ESCENARIO, {
      eventos: verdad(),
      registros: { animales: [], pesos: [], nacimientos: [] },
      identidad: {},
    })
    const markdown = reporteEnMarkdown({
      ...reporte,
      capturaEvaluada: false,
      sesion: {
        titulo: 'Sesión de prueba',
        corridas: [],
        niveles: [],
        supuestos: [],
        porTemperamento: [],
        equivocados: [],
        equivocadosSinDuda: 0,
      },
    })

    /** No decir «RANCHO está vacío» cuando la verdad es «no se preguntó». */
    expect(markdown).toContain('no evaluadas')
    expect(markdown).not.toContain('Las 20 peores discrepancias')
    expect(markdown).not.toContain('Calidad honesta')
    expect(markdown).toContain('Sesión de prueba')

    /** Y una corrida que sí habló con RANCHO conserva sus métricas. */
    const conCaptura = reporteEnMarkdown(reporte)
    expect(conCaptura).toContain('Las 20 peores discrepancias')
    expect(conCaptura).not.toContain('no evaluadas')
  })

  it('las peores discrepancias se cortan en 20', () => {
    const eventos: Evento[] = []
    const identidad: Record<string, string> = {}
    const hechos: TrazaDeCaptura['hechos'][number][] = []
    for (let i = 0; i < 30; i += 1) {
      const id = `animal-${String(i).padStart(3, '0')}`
      eventos.push({
        tipo: 'alta',
        dia: '2026-01-01',
        motivo: 'inicial',
        animal: animalDeVerdad(id, 'hembra', `MX-${id}`),
      })
      identidad[id] = `uuid-${id}`
      hechos.push({
        tipo: 'alta',
        animalId: id,
        diaDelHecho: '2026-01-01',
        diaDelTecleo: '2026-01-01',
      })
    }

    const reporte = arbitrar(ESCENARIO, {
      eventos,
      registros: { animales: [], pesos: [], nacimientos: [] },
      identidad,
      traza: { toquesHumanos: 30, identidad, hechos, pesos: [], huecos: [] },
    })

    expect(reporte.metricas.cobertura.faltantes).toBe(30)
    expect(reporte.peores).toHaveLength(20)
    // Los primeros son los más viejos y estables: el mismo orden en dos corridas.
    expect(reporte.peores[0]?.evento).toBe('alta de animal-000')
  })
})

describe('lector de CSV: las exportaciones de RANCHO', () => {
  it('lee el BOM, las comillas y los saltos de Windows', () => {
    const texto = '\uFEFFTipo,Día,Nota\r\n"Nacimiento","2026-01-02","dijo ""hola"", y siguió"\r\n'
    const leido = leerCsv(texto)

    expect(leido.columnas).toEqual(['Tipo', 'Día', 'Nota'])
    expect(leido.filas).toHaveLength(1)
    expect(columna(leido.filas[0] ?? {}, 'Nota')).toBe('dijo "hola", y siguió')
  })

  it('un CSV vacío o con una columna repetida rompe con un mensaje claro', () => {
    expect(() => leerCsv('')).toThrow(CsvInvalidoError)
    expect(() => leerCsv('A,A\r\n1,2\r\n')).toThrow(/repite la columna/)
    expect(() => leerCsv('A,B\r\n1\r\n')).toThrow(/trae 1 campos/)
  })
})
