import { describe, expect, it } from 'vitest'

import { arbitrar } from '../src/arbitro/arbitro'
import type { RegistrosDeRancho } from '../src/arbitro/tipos'
import { ejecutarPlanContraRancho } from '../src/captura/ejecutar'
import { planearCapturaManual, type PlanDeCaptura } from '../src/captura/manual'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import { levantarServidorFalso, type ServidorFalso } from './servidor-falso'

/**
 * La traza de la captura (R-50) y el camino completo contra un servidor HTTP.
 *
 * El árbitro necesita saber de dónde salió cada peso y cuándo se tecleó; eso no
 * lo puede saber RANCHO, así que lo declara el emulador. Estas pruebas cuidan
 * que la traza diga la verdad de lo que se mandó, no lo que sería cómodo.
 */

const SIN_OLVIDO_NI_ERROR = {
  tasaOlvido: 0,
  tasaOlvidoPesaje: 0,
  tasaErrorArete: 0,
  tasaErrorPeso: 0,
  tasaErrorFecha: 0,
  retrasoMaximoDias: 0,
  pesoPorMensaje: 0,
} as const

function escenario(captura: Record<string, number> = SIN_OLVIDO_NI_ERROR): Escenario {
  return validarEscenario({
    id: 'traza-prueba',
    descripcion: 'Escenario sintético para la traza.',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 6,
    hectareas: 50,
    potreros: 1,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 45,
    semilla: 11,
    captura,
  })
}

function planDe(datos: Escenario): PlanDeCaptura {
  return planearCapturaManual(datos, simular(datos).eventos)
}

const servidores: ServidorFalso[] = []

async function levantar(): Promise<ServidorFalso> {
  const servidor = await levantarServidorFalso()
  servidores.push(servidor)
  return servidor
}

describe('traza: cuenta lo que se mandó', () => {
  it('un toque por comando y uno más por cada renglón de una sesión', () => {
    const plan = planDe(escenario())

    const renglones = plan.comandos
      .filter((comando) => comando.tipo === 'pesaje')
      .reduce((total, comando) => total + comando.cuerpo.filas.length, 0)

    expect(renglones).toBeGreaterThan(0)
    expect(plan.traza.toquesHumanos).toBe(plan.comandos.length + renglones)
    expect(plan.traza.pesos).toHaveLength(plan.resumen.filasPesadas)
    expect(plan.traza.hechos.length).toBe(
      plan.resumen.porTipo.alta + plan.resumen.porTipo.marca +
        plan.resumen.porTipo.nacimiento + plan.resumen.porTipo.salida,
    )
  })

  it('el canal de cada peso es el que se mandó como calidad', () => {
    const plan = planDe(escenario({ ...SIN_OLVIDO_NI_ERROR, pesoPorMensaje: 1 }))
    expect(plan.traza.pesos.every((peso) => peso.canal === 'mensaje')).toBe(true)
    expect(plan.resumen.porCalidad.declared).toBe(plan.traza.pesos.length)
    expect(plan.resumen.porCalidad.measured).toBe(0)

    const deBascula = planDe(escenario())
    expect(deBascula.traza.pesos.every((peso) => peso.canal === 'bascula')).toBe(true)
  })

  it('la identidad dice con qué id quedó cada animal en RANCHO', () => {
    const plan = planDe(escenario())

    const altas = plan.comandos.filter(
      (comando): comando is Extract<PlanDeCaptura['comandos'][number], { tipo: 'alta' }> =>
        comando.tipo === 'alta',
    )
    expect(altas.length).toBeGreaterThan(0)
    for (const alta of altas) {
      expect(Object.values(plan.traza.identidad)).toContain(alta.cuerpo.id)
    }
    expect(new Set(Object.values(plan.traza.identidad)).size).toBe(
      Object.keys(plan.traza.identidad).length,
    )
  })

  it('un olvido no deja traza: no se intentó', () => {
    const plan = planDe(escenario({ ...SIN_OLVIDO_NI_ERROR, tasaOlvido: 1 }))
    expect(plan.traza.hechos).toHaveLength(0)
    expect(plan.omitidos.length).toBeGreaterThan(0)
  })

  it('el mismo escenario y la misma semilla dan la misma traza', () => {
    const primera = planDe(escenario({ ...SIN_OLVIDO_NI_ERROR, tasaErrorPeso: 0.3, pesoPorMensaje: 0.4 }))
    const segunda = planDe(escenario({ ...SIN_OLVIDO_NI_ERROR, tasaErrorPeso: 0.3, pesoPorMensaje: 0.4 }))
    expect(JSON.stringify(segunda.traza)).toBe(JSON.stringify(primera.traza))
  })
})

describe('traza: contra un RANCHO por HTTP', () => {
  it('el árbitro cierra la corrida con cobertura completa', async () => {
    const datos = escenario()
    const plan = planDe(datos)
    const servidor = await levantar()

    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: { usuario: 'prueba', contrasena: 'prueba' },
      intentos: 1,
      esperaBaseMs: 0,
    })
    expect(resultado.errores).toEqual([])
    expect(servidor.resumen().filasPesadas).toBe(plan.resumen.filasPesadas)

    const registros: RegistrosDeRancho = {
      animales: servidor.fichas(),
      pesos: servidor.pesos(),
      nacimientos: [],
    }

    const reporte = arbitrar(datos, {
      eventos: simular(datos).eventos,
      registros,
      identidad: plan.traza.identidad,
      traza: plan.traza,
    })

    // Los hechos que no son pesos no tienen ruta de lectura en el servidor
    // falso; lo que sí se puede comparar es que cada peso quedó cubierto.
    expect(reporte.metricas.calidad.pesadosEnRancho).toBe(plan.resumen.filasPesadas)
    expect(reporte.metricas.calidad.medidosHonestos).toBe(plan.resumen.filasPesadas)
    expect(reporte.metricas.duplicados).toBe(0)
  })
})
