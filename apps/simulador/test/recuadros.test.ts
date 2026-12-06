import { describe, expect, it } from 'vitest'

import type { CuadroDePantalla } from '@rancho/captura'

import type { LecturaDeLaCamara } from '../src/vista/camaras'
import {
  LECTOR_SIN_CUADRO,
  describirArete,
  describirCorral,
  describirLecturaDelLector,
} from '../src/vista/recuadros'

function lecturaDePrueba(
  parcial: Partial<LecturaDeLaCamara> = {},
): LecturaDeLaCamara {
  return {
    texto: '352.4',
    confianza: 0.92,
    umbralDeConfianza: 0.6,
    segura: true,
    problemas: [],
    peso: null,
    cuadro: { ocurridoEn: '2026-05-01T16:00:00.000Z', texto: '352.4', lectura: null, confianza: 0.92 },
    ...parcial,
  }
}

function cuadroEstable(segundos: number): CuadroDePantalla {
  return {
    ocurridoEn: new Date(Date.parse('2026-05-01T16:00:00.000Z') + segundos * 1000).toISOString(),
    texto: '352.4',
    confianza: 0.92,
    lectura: {
      kilos: '352.400',
      unidadOriginal: 'kg',
      magnitudOriginal: '352.4',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      estable: false,
      tipoDePeso: null,
      referenciaInstrumento: 'camara-celular',
      origen: 'pantalla',
      calidad: 'observed',
    },
  }
}

describe('lo que dice el recuadro del celular', () => {
  it('muestra el número, la confianza y si el detector lo cuenta como estable', () => {
    const ventana = Array.from({ length: 7 }, (_, indice) => cuadroEstable(indice * 0.5))
    const panel = describirLecturaDelLector(lecturaDePrueba(), ventana)
    expect(panel.estado).toBe('seguro')
    expect(panel.numero).toBe('352.4')
    expect(panel.confianza).toBe('92 %')
    expect(panel.estable).toBe(true)
  })

  it('no habla de estabilidad cuando el lector todavía no lo ve quieto', () => {
    const panel = describirLecturaDelLector(lecturaDePrueba(), [cuadroEstable(0)])
    expect(panel.estado).toBe('seguro')
    expect(panel.estable).toBe(false)
    expect(panel.nota).toContain('todavía no lo cuenta como peso estable')
  })

  it('dice que no está seguro en vez de adivinar', () => {
    const panel = describirLecturaDelLector(
      lecturaDePrueba({
        texto: '352.',
        confianza: 0.4,
        segura: false,
        problemas: ['digito-desconocido', 'confianza-baja'],
      }),
      [],
    )
    expect(panel.estado).toBe('dudoso')
    expect(panel.estable).toBeNull()
    expect(panel.nota).toContain('no adivina')
    expect(panel.nota).toContain('no está seguro')
  })

  it('distingue una pantalla tapada de un número dudoso', () => {
    const tapada = describirLecturaDelLector(
      lecturaDePrueba({ texto: '', confianza: 0, segura: false, problemas: ['sin-contraste'] }),
      [],
    )
    expect(tapada.estado).toBe('tapado')
    expect(tapada.numero).toBe('—')
    expect(tapada.nota).toContain('apagada o tapada')
  })

  it('antes del primer cuadro lo dice, sin inventar un número', () => {
    expect(LECTOR_SIN_CUADRO.estado).toBe('leyendo')
    expect(LECTOR_SIN_CUADRO.numero).toBe('—')
    expect(LECTOR_SIN_CUADRO.estable).toBeNull()
  })
})

describe('los otros dos recuadros', () => {
  it('la manga dice el arete de la verdad y no inventa uno', () => {
    expect(describirArete('SINIIGA-rancho-000000042')).toBe('SINIIGA-rancho-000000042')
    expect(describirArete(null)).toBe('Sin arete todavía')
    expect(describirArete('   ')).toBe('Sin arete todavía')
  })

  it('el corral cuenta la espera y la báscula', () => {
    expect(describirCorral(1, 0)).toBe('1 vaca esperando')
    expect(describirCorral(5, 0)).toBe('5 vacas esperando')
    expect(describirCorral(5, 1)).toBe('5 vacas esperando · hay 1 en la báscula')
  })
})
