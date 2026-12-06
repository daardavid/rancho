import { describe, expect, it } from 'vitest'

import { cargarEscenario } from '../src/escenario/cargador'
import { simular } from '../src/motor/motor'
import { PARAMETROS_CRIA } from '../src/paquetes/cria-extensiva'
import type { EventoDestete, EventoPesaje } from '../src/motor/tipos'
import { construirCorrida } from '../src/vista/corrida'
import { vacasEnDia } from '../src/vista/escena-plan'
import { construirMundo } from '../src/vista/mundo'

/**
 * Pruebas de los días de pesaje de los escenarios por omisión (R-65).
 *
 * Un rancho real pesa: en cría cada 30 a 60 días y al destete, y en engorda con
 * más frecuencia. La vista no puede enseñar una manga vacía durante 48 días si
 * la verdad no trae pesajes.
 */

function corridaDe(id: string) {
  const escenario = cargarEscenario(id)
  const resultado = simular(escenario)
  return { escenario, resultado, corrida: construirCorrida(escenario, resultado.eventos) }
}

describe('pesajes en los escenarios por omisión', () => {
  it('balancan-hoy pesa dentro de los primeros 48 días y la vista lo muestra', () => {
    const { escenario, corrida } = corridaDe('balancan-hoy')
    expect(corrida.pesajes.length).toBeGreaterThan(0)

    const primerPesaje = corrida.pesajes[0]
    expect(primerPesaje).toBeDefined()
    if (primerPesaje === undefined) {
      return
    }
    expect(primerPesaje.dia).toBeLessThanOrEqual(48)

    const vacas = vacasEnDia(corrida, construirMundo(escenario), primerPesaje.dia)
    expect(vacas.some((vaca) => vaca.enManga)).toBe(true)
  })

  it('tradicional-100 tiene pesajes dentro de su corrida por omisión', () => {
    const { escenario, corrida } = corridaDe('tradicional-100')
    expect(corrida.pesajes.length).toBeGreaterThan(0)

    const primerPesaje = corrida.pesajes[0]
    expect(primerPesaje).toBeDefined()
    if (primerPesaje === undefined) {
      return
    }
    expect(primerPesaje.dia).toBeLessThanOrEqual(48)

    const vacas = vacasEnDia(corrida, construirMundo(escenario), primerPesaje.dia)
    expect(vacas.some((vaca) => vaca.enManga)).toBe(true)
  })

  it('tradicional-100 pesa a cada cría el día que se desteta', () => {
    const { resultado } = corridaDe('tradicional-100')
    const pesajes = resultado.eventos.filter(
      (evento): evento is EventoPesaje => evento.tipo === 'pesaje',
    )
    const destetes = resultado.eventos.filter(
      (evento): evento is EventoDestete => evento.tipo === 'destete',
    )
    expect(destetes.length).toBeGreaterThan(0)

    const pesajePorAnimalYDia = new Set(
      pesajes.map((pesaje) => `${pesaje.animalId}:${pesaje.dia}`),
    )
    for (const destete of destetes) {
      expect(pesajePorAnimalYDia.has(`${destete.criaId}:${destete.dia}`)).toBe(true)
    }
  })

  it('la revisión de cría pesa cada 30 a 60 días', () => {
    const dias = PARAMETROS_CRIA.diasEntrePesajes
    expect(dias).toBeDefined()
    expect(dias).toBeGreaterThanOrEqual(30)
    expect(dias).toBeLessThanOrEqual(60)
  })
})
