import { describe, expect, it } from 'vitest'

import {
  construirCorrida,
  diaDeFecha,
  estadoEnDia,
  leerEventos,
  ultimoPesajeHasta,
  type Corrida,
} from '../src/vista/corrida'
import { construirMundo } from '../src/vista/mundo'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { sumarDias } from '../src/tiempo'
import { construirEscena, geometriaVaca } from '../src/vista/escena3d'
import {
  crearCacheCuadro,
  lugaresEnPotrero,
  vacasDelCuadro,
  vacasEnDia,
  textoBascula,
} from '../src/vista/escena-plan'
import { Reproduccion, VELOCIDADES, fechaEnPalabras } from '../src/vista/reproduccion'
import { simular } from '../src/motor/motor'

/**
 * Pruebas de la vista 3D (R-51).
 *
 * Todo corre sin navegador y sin red: la escena se arma con un escenario y una
 * verdad sintética chiquita, escrita a mano, para poder afirmar exactamente qué
 * día pasa qué.
 */

/** Un escenario mínimo, sin archivos ni red. */
function escenarioDePrueba(datos: Partial<Escenario> = {}): Escenario {
  return validarEscenario({
    id: 'vista-prueba',
    descripcion: 'Rancho sintético de prueba para la vista.',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 4,
    hectareas: 120,
    potreros: 4,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 30,
    semilla: 5,
    fechaInicio: '2026-03-01',
    ...datos,
  })
}

/**
 * Una verdad chiquita con todo lo que la vista tiene que respetar:
 * altas, un movimiento, un pesaje, una venta y una muerte.
 */
const VERDAD_TEXTO = [
  JSON.stringify({
    tipo: 'alta',
    dia: '2026-03-01',
    motivo: 'inicial',
    animal: {
      id: 'animal-000001',
      arete: 'SINIIGA-vista-000000001',
      chip: true,
      sexo: 'hembra',
      categoria: 'becerro',
      fechaNacimiento: '2025-08-01',
      kilos: '200.000',
      potrero: 'P1',
      madreId: null,
      raza: 'cruzas',
    },
  }),
  JSON.stringify({
    tipo: 'alta',
    dia: '2026-03-01',
    motivo: 'inicial',
    animal: {
      id: 'animal-000002',
      arete: 'SINIIGA-vista-000000002',
      chip: false,
      sexo: 'macho',
      categoria: 'becerro',
      fechaNacimiento: '2025-07-15',
      kilos: '190.500',
      potrero: 'P2',
      madreId: null,
      raza: 'cruzas',
    },
  }),
  JSON.stringify({
    tipo: 'alta',
    dia: '2026-03-01',
    motivo: 'inicial',
    animal: {
      id: 'animal-000003',
      arete: null,
      chip: false,
      sexo: 'hembra',
      categoria: 'becerro',
      fechaNacimiento: '2025-09-01',
      kilos: '180.000',
      potrero: 'P1',
      madreId: null,
      raza: 'cruzas',
    },
  }),
  JSON.stringify({
    tipo: 'movimiento',
    dia: '2026-03-05',
    animalId: 'animal-000001',
    de: 'P1',
    a: 'P3',
  }),
  JSON.stringify({
    tipo: 'pesaje',
    dia: '2026-03-10',
    animalId: 'animal-000001',
    arete: 'SINIIGA-vista-000000001',
    kilos: '212.400',
    calidad: 'measured',
    potrero: 'P3',
  }),
  JSON.stringify({
    tipo: 'venta',
    dia: '2026-03-20',
    animalId: 'animal-000002',
    kilos: '280.000',
    precioPorKilo: '56.00',
    importe: '15680.00',
  }),
  JSON.stringify({
    tipo: 'muerte',
    dia: '2026-03-25',
    animalId: 'animal-000003',
    causa: null,
  }),
  '',
].join('\n')

function corridaDePrueba(escenario = escenarioDePrueba()): Corrida {
  return construirCorrida(escenario, leerEventos(VERDAD_TEXTO))
}

describe('lectura de la corrida', () => {
  it('lee la verdad línea por línea e ignora las líneas en blanco', () => {
    const eventos = leerEventos(VERDAD_TEXTO)
    expect(eventos).toHaveLength(7)
    expect(eventos[0]?.tipo).toBe('alta')
    expect(eventos.at(-1)?.tipo).toBe('muerte')
  })

  it('rompe con un mensaje claro si una línea no es JSON', () => {
    expect(() => leerEventos('{"tipo":"alta","dia":"2026-03-01"}\nno es json\n')).toThrow(
      /no es JSON/,
    )
  })

  it('cuenta los días desde la fecha del escenario', () => {
    const corrida = corridaDePrueba()
    expect(corrida.fechaInicio).toBe('2026-03-01')
    expect(corrida.dias).toBe(30)
    expect(corrida.fechaFin).toBe(sumarDias('2026-03-01', 30))
  })

  it('ordena los animales por orden de aparición en la verdad', () => {
    const corrida = corridaDePrueba()
    expect(corrida.orden).toEqual(['animal-000001', 'animal-000002', 'animal-000003'])
  })

  it('el arete que se puso después se ve en la ficha', () => {
    const corrida = construirCorrida(escenarioDePrueba(), [
      {
        tipo: 'alta',
        dia: '2026-03-01',
        motivo: 'inicial',
        animal: {
          id: 'animal-000009',
          arete: null,
          chip: false,
          sexo: 'hembra',
          categoria: 'becerro',
          fechaNacimiento: null,
          kilos: '120.000',
          potrero: 'P1',
          madreId: null,
          raza: 'cruzas',
        },
      },
      {
        tipo: 'arete',
        dia: '2026-03-04',
        animalId: 'animal-000009',
        arete: 'SINIIGA-vista-000000009',
        chip: false,
      },
    ])
    expect(corrida.animales.get('animal-000009')?.arete).toBe('SINIIGA-vista-000000009')
  })
})

describe('estado de un animal en un día', () => {
  it('antes de su alta no está presente', () => {
    const corrida = construirCorrida(escenarioDePrueba(), [
      {
        tipo: 'alta',
        dia: '2026-03-04',
        motivo: 'inicial',
        animal: {
          id: 'animal-000010',
          arete: 'SINIIGA-vista-000000010',
          chip: false,
          sexo: 'macho',
          categoria: 'becerro',
          fechaNacimiento: null,
          kilos: '210.000',
          potrero: 'P2',
          madreId: null,
          raza: 'cruzas',
        },
      },
    ])
    const resumen = corrida.animales.get('animal-000010')
    expect(resumen).toBeDefined()
    if (resumen === undefined) {
      return
    }
    expect(estadoEnDia(resumen, 0).presente).toBe(false)
    expect(estadoEnDia(resumen, 3).presente).toBe(true)
  })

  it('el potrero sale de la verdad: primero P1, luego P3 desde el movimiento', () => {
    const corrida = corridaDePrueba()
    const resumen = corrida.animales.get('animal-000001')
    expect(resumen).toBeDefined()
    if (resumen === undefined) {
      return
    }
    expect(estadoEnDia(resumen, 0).potrero).toBe('P1')
    expect(estadoEnDia(resumen, 3).potrero).toBe('P1')
    expect(estadoEnDia(resumen, 4).potrero).toBe('P3')
    expect(estadoEnDia(resumen, 20).potrero).toBe('P3')
  })

  it('el peso de un día es el del último pesaje, sin inventar los intermedios', () => {
    const corrida = corridaDePrueba()
    const resumen = corrida.animales.get('animal-000001')
    expect(resumen).toBeDefined()
    if (resumen === undefined) {
      return
    }
    // Día 8: todavía no se pesó; se conserva el peso del alta.
    expect(estadoEnDia(resumen, 8).kilos).toBe('200.000')
    expect(estadoEnDia(resumen, 8).diaUltimoPesaje).toBeNull()
    // Día 9: el pesaje de la verdad (2026-03-10).
    expect(estadoEnDia(resumen, 9).kilos).toBe('212.400')
    expect(estadoEnDia(resumen, 9).diaUltimoPesaje).toBe(9)
    // Día 20: sigue ese peso; la vista no lo interpola.
    expect(estadoEnDia(resumen, 20).kilos).toBe('212.400')
  })

  it('una venta saca al animal de la escena y deja ver el motivo', () => {
    const corrida = corridaDePrueba()
    const resumen = corrida.animales.get('animal-000002')
    expect(resumen).toBeDefined()
    if (resumen === undefined) {
      return
    }
    expect(estadoEnDia(resumen, 18).presente).toBe(true)
    expect(estadoEnDia(resumen, 19).presente).toBe(false)
    expect(estadoEnDia(resumen, 19).salida).toBe('venta')
  })

  it('una muerte con causa desconocida no inventa la causa', () => {
    const corrida = corridaDePrueba()
    const resumen = corrida.animales.get('animal-000003')
    expect(resumen).toBeDefined()
    if (resumen === undefined) {
      return
    }
    const estado = estadoEnDia(resumen, 25)
    expect(estado.presente).toBe(false)
    expect(estado.salida).toBe('muerte')
  })

  it('un faltante no da de baja al animal: la ficha lo dice', () => {
    const corrida = construirCorrida(escenarioDePrueba(), [
      {
        tipo: 'alta',
        dia: '2026-03-01',
        motivo: 'inicial',
        animal: {
          id: 'animal-000011',
          arete: 'SINIIGA-vista-000000011',
          chip: false,
          sexo: 'hembra',
          categoria: 'becerro',
          fechaNacimiento: null,
          kilos: '150.000',
          potrero: 'P1',
          madreId: null,
          raza: 'cruzas',
        },
      },
      { tipo: 'faltante', dia: '2026-03-08', animalId: 'animal-000011' },
    ])
    const resumen = corrida.animales.get('animal-000011')
    expect(resumen).toBeDefined()
    if (resumen === undefined) {
      return
    }
    expect(estadoEnDia(resumen, 8).salida).toBe('faltante')
  })
})

describe('posición de una vaca en la escena', () => {
  it('la vaca está en el potrero que dice la verdad, no en otro', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const potreroDe = (potreroId: string) => {
      const potrero = mundo.potreros.find((otro) => otro.id === potreroId)
      expect(potrero).toBeDefined()
      return potrero
    }

    const dia3 = vacasEnDia(corrida, mundo, 3)
    const vacaDia3 = dia3.find((vaca) => vaca.id === 'animal-000001')
    expect(vacaDia3?.potrero).toBe('P1')
    const p1 = potreroDe('P1')
    if (p1 === undefined || vacaDia3 === undefined) {
      return
    }
    const dentroDeP1 =
      Math.abs(vacaDia3.x - p1.rect.x) <= p1.rect.ancho / 2 &&
      Math.abs(vacaDia3.z - p1.rect.z) <= p1.rect.largo / 2
    expect(dentroDeP1).toBe(true)

    const dia5 = vacasEnDia(corrida, mundo, 5)
    const vacaDia5 = dia5.find((vaca) => vaca.id === 'animal-000001')
    expect(vacaDia5?.potrero).toBe('P3')
    const p3 = potreroDe('P3')
    if (p3 === undefined || vacaDia5 === undefined) {
      return
    }
    const dentroDeP3 =
      Math.abs(vacaDia5.x - p3.rect.x) <= p3.rect.ancho / 2 &&
      Math.abs(vacaDia5.z - p3.rect.z) <= p3.rect.largo / 2
    expect(dentroDeP3).toBe(true)
  })

  it('la misma fecha da la misma posición; no hay azar', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const primera = vacasEnDia(corrida, mundo, 6)
    const segunda = vacasEnDia(corrida, mundo, 6)
    expect(segunda).toEqual(primera)
  })

  it('mil vacas se reparten por todo el potrero, no en un montón', () => {
    const escenario = escenarioDePrueba({
      cabezas: 1_000,
      potreros: 1,
      hectareas: 1_000,
      dias: 1,
    })
    const mundo = construirMundo(escenario)
    const potrero = mundo.potreros[0]
    expect(potrero).toBeDefined()
    if (potrero === undefined) {
      return
    }

    const ids = Array.from({ length: 1_000 }, (_, indice) => `animal-${indice}`)
    const lugares = lugaresEnPotrero(mundo, potrero.id, ids)
    expect(lugares.size).toBe(1_000)

    const puntos = [...lugares.values()]
    const xs = puntos.map((punto) => punto.x)
    const zs = puntos.map((punto) => punto.z)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(potrero.rect.ancho * 0.7)
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(potrero.rect.largo * 0.7)
    expect(new Set(puntos.map((punto) => `${punto.x}:${punto.z}`)).size).toBe(1_000)

    for (const punto of puntos) {
      expect(Math.abs(punto.x - potrero.rect.x)).toBeLessThanOrEqual(potrero.rect.ancho / 2)
      expect(Math.abs(punto.z - potrero.rect.z)).toBeLessThanOrEqual(potrero.rect.largo / 2)
    }
  })

  it('una vaca vendida ya no se dibuja', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    expect(vacasEnDia(corrida, mundo, 18).map((vaca) => vaca.id)).toContain('animal-000002')
    expect(vacasEnDia(corrida, mundo, 19).map((vaca) => vaca.id)).not.toContain(
      'animal-000002',
    )
  })

  it('el día que se pesó, la vaca aparece en la manga', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const dia10 = vacasEnDia(corrida, mundo, 9)
    const vaca = dia10.find((otra) => otra.id === 'animal-000001')
    expect(vaca?.enManga).toBe(true)
    if (vaca === undefined) {
      return
    }
    const dentroDeManga =
      Math.abs(vaca.x - mundo.manga.x) <= mundo.manga.ancho / 2 &&
      Math.abs(vaca.z - mundo.manga.z) <= mundo.manga.largo / 2
    expect(dentroDeManga).toBe(true)

    const dia11 = vacasEnDia(corrida, mundo, 10)
    expect(dia11.find((otra) => otra.id === 'animal-000001')?.enManga).toBe(false)
  })

  it('la báscula muestra el último pesaje hasta el día', () => {
    const corrida = corridaDePrueba()
    expect(ultimoPesajeHasta(corrida, 0)).toBeNull()
    expect(ultimoPesajeHasta(corrida, 8)).toBeNull()
    expect(ultimoPesajeHasta(corrida, 9)?.kilos).toBe('212.400')
    expect(ultimoPesajeHasta(corrida, 29)?.kilos).toBe('212.400')
    expect(textoBascula(ultimoPesajeHasta(corrida, 9))).toBe('212.4 kg')
    expect(textoBascula(null)).toBe('—')
  })
})

describe('reloj de la reproducción', () => {
  it('arranca en el día pedido y respeta la fecha del escenario', () => {
    const corrida = corridaDePrueba()
    const reloj = new Reproduccion(corrida, { diaInicial: 5 })
    expect(reloj.dia).toBe(5)
    expect(reloj.fecha).toBe(sumarDias('2026-03-01', 5))
  })

  it('pausada no avanza aunque pase el tiempo', () => {
    const reloj = new Reproduccion(corridaDePrueba(), { reproduciendo: false })
    reloj.avanzar(10_000)
    expect(reloj.dia).toBe(0)
  })

  it('a la velocidad elegida avanza los días que tocan', () => {
    const reloj = new Reproduccion(corridaDePrueba(), { reproduciendo: true, velocidad: 1 })
    expect(reloj.velocidad.diasPorSegundo).toBe(VELOCIDADES[1]?.diasPorSegundo)
    reloj.avanzar(1_000)
    expect(reloj.dia).toBe(1)
    reloj.avanzar(2_500)
    expect(reloj.dia).toBe(3)
    expect(reloj.fecha).toBe(sumarDias('2026-03-01', 3))
  })

  it('el avance fraccionario no cambia el día hasta completarlo', () => {
    const reloj = new Reproduccion(corridaDePrueba(), { reproduciendo: true, velocidad: 0 })
    reloj.avanzar(1_000)
    expect(reloj.dia).toBe(0)
    expect(reloj.paso).toBeCloseTo(0.25, 5)
  })

  it('se detiene en el último día y no se sale de la corrida', () => {
    const corrida = corridaDePrueba()
    const reloj = new Reproduccion(corrida, { reproduciendo: true, velocidad: 5 })
    reloj.avanzar(10_000_000)
    expect(reloj.dia).toBe(corrida.dias)
    expect(reloj.reproduciendo).toBe(false)
    expect(reloj.alFinal).toBe(true)
  })

  it('saltar a una fecha deja el reloj pausado en ese día', () => {
    const corrida = corridaDePrueba()
    const reloj = new Reproduccion(corrida, { reproduciendo: true })
    reloj.saltarAFecha('2026-03-12')
    expect(reloj.dia).toBe(11)
    expect(reloj.reproduciendo).toBe(false)
    expect(diaDeFecha(corrida, '2026-03-12')).toBe(11)
  })

  it('una fecha fuera de la corrida se recorta al primer o último día', () => {
    const corrida = corridaDePrueba()
    const reloj = new Reproduccion(corrida)
    reloj.saltarAFecha('2025-01-01')
    expect(reloj.dia).toBe(0)
    reloj.saltarAFecha('2030-01-01')
    expect(reloj.dia).toBe(corrida.dias)
  })

  it('reproducir desde el final vuelve al principio', () => {
    const reloj = new Reproduccion(corridaDePrueba())
    reloj.irAlFinal()
    expect(reloj.alFinal).toBe(true)
    reloj.reproducir()
    expect(reloj.dia).toBe(0)
    expect(reloj.reproduciendo).toBe(true)
  })

  it('la fecha se escribe en el lenguaje del rancho', () => {
    expect(fechaEnPalabras('2026-03-05')).toBe('5 de marzo de 2026')
    expect(fechaEnPalabras('mal escrita')).toBe('mal escrita')
  })
})

describe('la escena se arma sin red ni recursos', () => {
  it('construye terreno, potreros, cercas, casco, manga, báscula y bebederos', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const escena = construirEscena(mundo, corrida)

    const nombres = new Set<string>()
    escena.escena.traverse((objeto) => {
      nombres.add(objeto.name)
    })

    expect(nombres.has('terreno')).toBe(true)
    expect(nombres.has('potreros')).toBe(true)
    expect(nombres.has('cercas')).toBe(true)
    expect(nombres.has('casco')).toBe(true)
    expect(nombres.has('trabajo')).toBe(true)
    expect(nombres.has('bascula')).toBe(true)
    expect(nombres.has('manga')).toBe(true)
    expect(nombres.has('bebederos')).toBe(true)
    expect(nombres.has('vacas')).toBe(true)
    expect(mundo.potreros).toHaveLength(4)
    expect(escena.maximoVacas).toBeGreaterThanOrEqual(1_000)
    /** El hato existe aunque todavía no tenga vacas dibujadas. */
    expect(escena.mallasVacas.length).toBeGreaterThan(0)
    expect(escena.dibujadas).toBe(0)
  })

  it('el mismo escenario arma siempre el mismo rancho', () => {
    const corrida = corridaDePrueba()
    const primero = construirMundo(corrida.escenario)
    const segundo = construirMundo(corrida.escenario)
    expect(segundo).toEqual(primero)
  })

  it('pone las vacas del día en la malla instanciada y las identifica', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const escena = construirEscena(mundo, corrida)
    const vacas = vacasDelCuadro(corrida, mundo, 0, 0)
    escena.actualizarVacas(vacas)
    expect(escena.dibujadas).toBe(vacas.length)
    expect(escena.idsDibujadas).toEqual(vacas.map((vaca) => vaca.id))
    expect(escena.animalEnInstancia(0)).toBe(vacas[0]?.id)
    expect(escena.animalEnInstancia(vacas.length + 5)).toBeNull()
  })

  it('la geometría de la vaca simple tiene posición y normales', () => {
    const geometria = geometriaVaca()
    expect(geometria.getAttribute('position').count).toBeGreaterThan(0)
    expect(geometria.getAttribute('normal').count).toBeGreaterThan(0)
    geometria.dispose()
  })

  it('mil vacas se dibujan sin crear una malla por animal', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const vacas = Array.from({ length: 1_000 }, (_, indice) => ({
      id: `animal-${String(indice).padStart(6, '0')}`,
      indice,
      potrero: `P${(indice % 4) + 1}`,
      x: (indice % 40) * 0.1,
      z: Math.floor(indice / 40) * 0.1,
      giro: 0,
      talla: 0.5,
      enManga: false,
      kilos: '200.000',
      opacidad: 1,
    }))
    const escena = construirEscena(mundo, corrida)
    const inicio = performance.now()
    escena.actualizarVacas(vacas)
    const milisegundos = performance.now() - inicio
    expect(escena.dibujadas).toBe(1_000)
    expect(escena.idsDibujadas[999]).toBe('animal-000999')
    expect(escena.animalEnInstancia(999)).toBe('animal-000999')
    /**
     * Cuatro regiones por familia más el toque: mil vacas no pueden costar mil
     * mallas. El tope son las familias del dibujo por las regiones del cuerpo.
     */
    expect(escena.mallasVacas.length).toBeLessThanOrEqual(4)
    expect(milisegundos).toBeLessThan(250)
  })
})

describe('la condición corporal del calendario sigue al peso del día (R-74)', () => {
  /** La escala en Z del cuerpo de una vaca, leída de la matriz de su instancia. */
  function escalaZDelCuerpo(
    escena: ReturnType<typeof construirEscena>,
    animalId: string,
  ): number {
    const lugar = escena.lugarDe(animalId)
    expect(lugar).not.toBeNull()
    if (lugar === null) {
      return Number.NaN
    }
    const matriz = lugar.malla.instanceMatrix.array
    const base = lugar.indice * 16
    return Math.hypot(matriz[base + 8] ?? 0, matriz[base + 10] ?? 0)
  }

  it('al subir el peso de un día a otro, el cuerpo engorda', () => {
    const mundo = construirMundo(escenarioDePrueba())
    /**
     * Sin corrida no hay resumen: la raza y la categoría quedan desconocidas y
     * la vaca se mide contra la adulta de la cruza, así que 320 y 560 kg caen
     * dentro del rango acotado de la condición corporal.
     */
    const escena = construirEscena(mundo)
    const vaca = (kilos: string | null) => [
      {
        id: 'animal-000001',
        indice: 0,
        potrero: 'P1',
        x: 0,
        z: 0,
        giro: 0,
        talla: 0.5,
        enManga: false,
        kilos,
        opacidad: 1,
      },
    ]

    escena.actualizarVacas(vaca('320.000'))
    const flaca = escalaZDelCuerpo(escena, 'animal-000001')

    escena.actualizarVacas(vaca('560.000'))
    const gorda = escalaZDelCuerpo(escena, 'animal-000001')

    expect(gorda).toBeGreaterThan(flaca)
  })

  it('el mismo peso en cuadros del mismo día reutiliza el aspecto', () => {
    const mundo = construirMundo(escenarioDePrueba())
    const escena = construirEscena(mundo)
    const cuadro = (x: number) => [
      {
        id: 'animal-000001',
        indice: 0,
        potrero: 'P1',
        x,
        z: 0,
        giro: 0,
        talla: 0.5,
        enManga: false,
        kilos: '320.000',
        opacidad: 1,
      },
    ]

    escena.actualizarVacas(cuadro(0))
    const primero = escalaZDelCuerpo(escena, 'animal-000001')
    escena.actualizarVacas(cuadro(4))
    const segundo = escalaZDelCuerpo(escena, 'animal-000001')

    expect(segundo).toBe(primero)
  })
})

describe('la vista aguanta mil vacas del motor real', () => {
  it('arma la escena y recorre 40 días con mil animales en tiempo razonable', () => {
    const escenario = escenarioDePrueba({
      cabezas: 1_000,
      potreros: 12,
      dias: 40,
      hectareas: 2_400,
    })
    const resultado = simular(escenario)
    const corrida = construirCorrida(escenario, resultado.eventos)
    const mundo = construirMundo(escenario)
    const escena = construirEscena(mundo, corrida)
    const cache = crearCacheCuadro(corrida, mundo)

    expect(corrida.animales.size).toBeGreaterThanOrEqual(1_000)
    const inicio = performance.now()
    for (let dia = 0; dia <= 40; dia += 1) {
      for (let cuadro = 0; cuadro < 4; cuadro += 1) {
        const vacas = cache.cuadro(dia, cuadro / 4)
        escena.actualizarVacas(vacas)
      }
    }
    const milisegundos = performance.now() - inicio
    // 164 cuadros con mil vacas: el presupuesto es 16 ms por cuadro.
    expect(milisegundos).toBeLessThan(164 * 16)
    expect(escena.dibujadas).toBeGreaterThan(900)
  }, 60_000)

  it('el cache devuelve el mismo cuadro que el cálculo directo', () => {
    const corrida = corridaDePrueba()
    const mundo = construirMundo(corrida.escenario)
    const cache = crearCacheCuadro(corrida, mundo)
    for (const [dia, paso] of [
      [0, 0],
      [3, 0.4],
      [9, 0.75],
      [20, 0],
    ] as const) {
      expect(cache.cuadro(dia, paso)).toEqual(
        vacasDelCuadro(corrida, mundo, dia, paso),
      )
    }
  })
})
