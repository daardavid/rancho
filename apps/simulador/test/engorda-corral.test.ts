import { describe, expect, it } from 'vitest'

import { cargarEscenario } from '../src/escenario/cargador'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import type {
  EventoCompra,
  EventoMuerte,
  EventoPesaje,
  EventoVenta,
} from '../src/motor/tipos'
import { PARAMETROS_CORRAL } from '../src/paquetes/engorda-corral'
import { diasEntre } from '../src/tiempo'

/**
 * Pruebas del paquete `engorda-corral` (R-63).
 *
 * El escenario de 1,000 cabezas es el que pide la tarea, pero casi todas las
 * pruebas usan un corral chico para no alargar el CI. Aquí no se comprueba
 * ningún dato de un corral real: los parámetros son supuestos del laboratorio
 * y lo que se mide es que la verdad respete lo que el paquete declara.
 */

function corralChico(parametros: Record<string, number> = {}): Escenario {
  return validarEscenario({
    id: 'corral-de-prueba',
    descripcion: 'Corral sintético de prueba.',
    tipoRancho: 'engorda-corral',
    cabezas: 40,
    hectareas: 4,
    potreros: 4,
    conectividad: 'wifi-en-corral',
    equipos: ['bascula'],
    dias: 120,
    semilla: 63,
    parametros,
  })
}

const compras = (eventos: readonly { tipo: string }[]): EventoCompra[] =>
  eventos.filter((evento): evento is EventoCompra => evento.tipo === 'compra')

describe('paquete engorda-corral', () => {
  it('con el mismo escenario y semilla produce la misma verdad byte por byte', () => {
    const escenario = corralChico()
    const primera = simular(escenario)
    const segunda = simular(escenario)

    expect(primera.verdad).toBe(segunda.verdad)
    expect(primera.eventos).toEqual(segunda.eventos)
    expect(primera.verdad.trimEnd().split('\n')).toHaveLength(primera.eventos.length)

    const otraSemilla = simular(
      validarEscenario({ ...escenario, semilla: escenario.semilla + 1 }),
    )
    expect(otraSemilla.verdad).not.toBe(primera.verdad)
  })

  it('declara la categoría becerro y la usa en todos los animales', () => {
    const resultado = simular(corralChico({ diasEntreLotesMinimo: 2, diasEntreLotesMaximo: 2 }))
    expect(resultado.categorias).toEqual(['becerro'])
    expect(resultado.animales.every((animal) => animal.categoria === 'becerro')).toBe(true)
    expect(resultado.paquete).toBe('engorda-corral')
  })

  it('entra por lotes, cada lote en su corral y con pesaje de entrada', () => {
    const escenario = corralChico({
      cabezasPorLote: 10,
      diasEntreLotesMinimo: 5,
      diasEntreLotesMaximo: 5,
    })
    const { eventos } = simular(escenario)
    const lotes = compras(eventos)

    expect(lotes.length).toBeGreaterThan(1)
    for (const lote of lotes) {
      expect(lote.animales).toHaveLength(10)
      for (const animal of lote.animales) {
        // La fecha de nacimiento de una compra no se inventa.
        expect(animal.fechaNacimiento).toBeNull()
        const entrada = eventos.find(
          (evento): evento is EventoPesaje =>
            evento.tipo === 'pesaje' && evento.animalId === animal.id && evento.dia === lote.dia,
        )
        expect(entrada).toBeDefined()
        expect(entrada?.kilos).toBe(animal.kilos)
      }
    }

    // Un lote ocupa un corral distinto y no se mezcla con otro el mismo día.
    const corrales = new Set(lotes.map((lote) => lote.animales[0]?.potrero))
    const conLotesSimultaneos = lotes.filter(
      (lote) => lotes.filter((otro) => otro.dia === lote.dia).length > 1,
    )
    expect(conLotesSimultaneos).toHaveLength(0)
    expect(corrales.size).toBeGreaterThan(1)
  })

  it('los pesos por lote crecen dentro del rango de los parámetros', () => {
    const ganancia = 1_250
    const ruido = 180
    const escenario = corralChico({
      cabezasPorLote: 10,
      diasEntreLotesMinimo: 5,
      diasEntreLotesMaximo: 5,
      diasEntrePesajes: 10,
      pesoSalidaGramos: 900_000,
      probabilidadEnfermedadRespiratoria: 0,
      probabilidadMuertePorDia: 0,
      gananciaBecerroGramosPorDia: ganancia,
      ruidoGananciaBecerroGramos: ruido,
      pesoEntradaMinimoGramos: 250_000,
      pesoEntradaMaximoGramos: 250_000,
    })
    const { eventos } = simular(escenario)
    const lotes = compras(eventos)
    expect(lotes.length).toBeGreaterThan(1)

    const pesajesPorAnimal = new Map<string, EventoPesaje[]>()
    for (const evento of eventos) {
      if (evento.tipo !== 'pesaje') {
        continue
      }
      const lista = pesajesPorAnimal.get(evento.animalId) ?? []
      lista.push(evento)
      pesajesPorAnimal.set(evento.animalId, lista)
    }

    let comparados = 0
    for (const lote of lotes) {
      for (const animal of lote.animales) {
        const pesajes = pesajesPorAnimal.get(animal.id) ?? []
        expect(pesajes.length).toBeGreaterThan(1)
        for (const pesaje of pesajes) {
          const dias = diasEntre(lote.dia, pesaje.dia)
          const gramos = Math.round(Number(pesaje.kilos) * 1000)
          // Cada día suma la media más un ruido uniforme; acumulado en `dias`
          // días, el peso queda en esta banda y fuera de ella sería un error.
          expect(gramos).toBeGreaterThanOrEqual(250_000 + dias * (ganancia - ruido))
          expect(gramos).toBeLessThanOrEqual(250_000 + dias * (ganancia + ruido))
          comparados += 1
        }
      }
    }
    expect(comparados).toBeGreaterThan(20)

    // Y la serie de cada animal crece: el último pesaje pesa más que el primero.
    for (const animal of lotes.flatMap((lote) => lote.animales)) {
      const pesajes = pesajesPorAnimal.get(animal.id) ?? []
      const primero = Number(pesajes[0]?.kilos)
      const ultimo = Number(pesajes[pesajes.length - 1]?.kilos)
      expect(ultimo).toBeGreaterThan(primero)
    }
  })

  it('cada lote sale completo a rastro el día que llega al peso meta', () => {
    const escenario = corralChico({
      cabezasPorLote: 10,
      diasEntreLotesMinimo: 3,
      diasEntreLotesMaximo: 3,
      pesoSalidaGramos: 260_000,
      probabilidadEnfermedadRespiratoria: 0,
      probabilidadMuertePorDia: 0,
      pesoEntradaMinimoGramos: 250_000,
      pesoEntradaMaximoGramos: 250_000,
    })
    const { eventos, animales } = simular(escenario)
    const lotes = compras(eventos)
    const ventas = eventos.filter(
      (evento): evento is EventoVenta => evento.tipo === 'venta',
    )

    expect(ventas.length).toBeGreaterThan(0)
    const diasDeVenta = new Set(ventas.map((venta) => venta.dia))
    for (const lote of lotes) {
      // Los animales de un lote se van el mismo día y por kilo.
      const ventasDelLote = ventas.filter((venta) =>
        lote.animales.some((animal) => animal.id === venta.animalId),
      )
      if (ventasDelLote.length === 0) {
        // Un lote que llegó tarde sigue en el corral cuando termina la corrida.
        for (const animal of lote.animales) {
          expect(animales.find((uno) => uno.id === animal.id)?.estado).toBe('presente')
        }
        continue
      }
      const salidas = new Set(ventasDelLote.map((venta) => venta.dia))
      expect(salidas.size).toBe(1)
      for (const dia of salidas) {
        expect(diasDeVenta.has(dia)).toBe(true)
      }
      // La salida se decide por el promedio del lote, no por cada cabeza: una
      // cabeza puede quedar un poco abajo de la meta y sale con el lote.
      const promedio =
        ventasDelLote.reduce((suma, venta) => suma + Number(venta.kilos), 0) /
        ventasDelLote.length
      expect(promedio).toBeGreaterThanOrEqual(260)
      for (const venta of ventasDelLote) {
        expect(venta.precioPorKilo).toBe('55.00')
        const animal = animales.find((uno) => uno.id === venta.animalId)
        expect(animal?.estado).toBe('vendido')
      }
    }
  })

  it('la enfermedad respiratoria de llegada mata con su causa y lo demás muere sin causa', () => {
    const escenario = corralChico({
      cabezasPorLote: 50,
      probabilidadEnfermedadRespiratoria: 1,
      probabilidadMuertePorEnfermedadRespiratoria: 1,
      probabilidadMuertePorDia: 0.002,
      diasEntrePesajes: 90,
      pesoSalidaGramos: 9_000_000,
    })
    const { eventos } = simular(escenario)
    const muertes = eventos.filter(
      (evento): evento is EventoMuerte => evento.tipo === 'muerte',
    )

    expect(muertes.length).toBeGreaterThan(0)
    expect(muertes.some((muerte) => muerte.causa === 'enfermedad respiratoria')).toBe(true)
    // Una causa desconocida es un valor válido: no se inventa un diagnóstico.
    expect(muertes.some((muerte) => muerte.causa === null)).toBe(true)
  })

  it('un animal muerto no se pesa ni sale a rastro después de morir', () => {
    const escenario = corralChico({
      cabezasPorLote: 30,
      probabilidadEnfermedadRespiratoria: 1,
      probabilidadMuertePorEnfermedadRespiratoria: 1,
      diasEntrePesajes: 15,
      pesoSalidaGramos: 9_000_000,
    })
    const { eventos } = simular(escenario)
    const muertos = new Map<string, string>()
    for (const evento of eventos) {
      if (evento.tipo === 'muerte') {
        muertos.set(evento.animalId, evento.dia)
      }
    }
    expect(muertos.size).toBeGreaterThan(0)

    for (const evento of eventos) {
      if (evento.tipo !== 'pesaje' && evento.tipo !== 'venta') {
        continue
      }
      const diaMuerte = muertos.get(evento.animalId)
      if (diaMuerte !== undefined) {
        expect(evento.dia <= diaMuerte).toBe(true)
      }
    }
  })

  it('rechaza un parámetro que el paquete no conoce', () => {
    const escenario = corralChico({ noExiste: 1 })
    expect(() => simular(escenario)).toThrow(/Parámetro desconocido/)
  })
})

describe('escenario engorda-corral-1000', () => {
  it('se carga, valida y usa el paquete de corral', () => {
    const escenario = cargarEscenario('engorda-corral-1000')
    expect(escenario.id).toBe('engorda-corral-1000')
    expect(escenario.tipoRancho).toBe('engorda-corral')
    expect(escenario.cabezas).toBe(1000)
    expect(escenario.dias).toBe(180)
    expect(escenario.conectividad).toBe('wifi-en-corral')
    expect(escenario.equipos).toEqual(['bascula', 'lector-rfid', 'camara'])
  })

  it('corre 1,000 cabezas por 180 días en menos de 30 segundos', { timeout: 30_000 }, () => {
    const escenario = cargarEscenario('engorda-corral-1000')

    const inicio = performance.now()
    const resultado = simular(escenario)
    const segundos = (performance.now() - inicio) / 1000

    expect(segundos).toBeLessThan(30)
    expect(resultado.eventos.length).toBeGreaterThan(1_000)
    // Los corrales se llenan por lotes y también se vacían a rastro.
    expect(compras(resultado.eventos).length).toBeGreaterThan(1)
    expect(resultado.eventos.some((evento) => evento.tipo === 'venta')).toBe(true)
  })

  it('el escenario de 1,000 cabezas es reproducible byte por byte', () => {
    const escenario = cargarEscenario('engorda-corral-1000')
    expect(simular(escenario).verdad).toBe(simular(escenario).verdad)
  })
})

describe('parámetros por omisión del corral', () => {
  it('declara un peso de entrada, una ganancia y un peso de salida coherentes', () => {
    expect(PARAMETROS_CORRAL.pesoEntradaMaximoGramos).toBeGreaterThan(
      PARAMETROS_CORRAL.pesoEntradaMinimoGramos ?? 0,
    )
    expect(PARAMETROS_CORRAL.pesoSalidaGramos).toBeGreaterThan(
      PARAMETROS_CORRAL.pesoEntradaMaximoGramos ?? 0,
    )
    expect(PARAMETROS_CORRAL.gananciaBecerroGramosPorDia).toBeGreaterThan(
      PARAMETROS_CORRAL.ruidoGananciaBecerroGramos ?? 0,
    )
    expect(PARAMETROS_CORRAL.cabezasPorLote).toBeGreaterThan(0)
    expect(PARAMETROS_CORRAL.probabilidadEnfermedadRespiratoria).toBeGreaterThanOrEqual(0)
    expect(PARAMETROS_CORRAL.probabilidadEnfermedadRespiratoria).toBeLessThanOrEqual(1)
  })
})
