import { describe, expect, it } from 'vitest'

import { arbitrar } from '../src/arbitro/arbitro'
import { leerRegistrosDeRancho } from '../src/arbitro/leer'
import type { RegistrosDeRancho } from '../src/arbitro/tipos'
import { ejecutarPlanContraRancho } from '../src/captura/ejecutar'
import { planearCapturaManual, type PlanDeCaptura } from '../src/captura/manual'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import type { AnimalEnVerdad, Evento } from '../src/motor/tipos'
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

function animalDeVerdad(id: string, arete: string): AnimalEnVerdad {
  return {
    id,
    arete,
    chip: false,
    sexo: 'hembra',
    categoria: 'vaca',
    fechaNacimiento: null,
    kilos: '300.000',
    potrero: 'P1',
    madreId: null,
    raza: 'cruzas',
  }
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

  it('lee la corrida entera por HTTP, incluidas las salidas', async () => {
    const datos = escenario()
    const servidor = await levantar()
    const A = 'animal-a'
    const B = 'animal-b'
    // Una venta deja al animal fuera de `GET /api/animals`; si el lector no
    // consulta también las salidas, su alta, su marca y su salida se cuentan
    // como faltantes falsos.
    const eventos: readonly Evento[] = [
      { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(A, 'MX-A') },
      { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(B, 'MX-B') },
      {
        tipo: 'pesaje',
        dia: '2026-01-10',
        animalId: A,
        arete: 'MX-A',
        kilos: '300.000',
        calidad: 'measured',
        potrero: 'P1',
      },
      {
        tipo: 'venta',
        dia: '2026-01-20',
        animalId: A,
        kilos: '310.000',
        precioPorKilo: '50.00',
        importe: '15500.00',
      },
    ]
    const plan = planearCapturaManual(datos, eventos)

    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: { usuario: 'prueba', contrasena: 'prueba' },
      intentos: 1,
      esperaBaseMs: 0,
    })
    expect(resultado.errores).toEqual([])
    expect(plan.traza.hechos.filter((hecho) => hecho.tipo === 'salida')).toHaveLength(1)

    const registros = await leerRegistrosDeRancho({
      baseUrl: servidor.url,
      credenciales: { usuario: 'prueba', contrasena: 'prueba' },
      intentos: 1,
      esperaBaseMs: 0,
    })
    // El animal vendido no sale en la lista de activos, pero sí en la de
    // salidas: el lector trae las dos y no cuenta dos veces.
    expect(registros.animales).toHaveLength(2)
    expect(registros.animales.filter((animal) => !animal.activo)).toHaveLength(1)

    const reporte = arbitrar(datos, {
      eventos,
      registros,
      identidad: plan.traza.identidad,
      traza: plan.traza,
    })

    // Con tasas en cero nada se olvida ni se equivoca: cada alta, marca,
    // pesaje y salida tiene que estar cubierto, exacto y explicado.
    const cobertura = reporte.metricas.cobertura
    // 2 altas + 2 marcas + 1 pesaje + 1 venta = 6.
    expect(cobertura.eventos).toBe(6)
    expect(cobertura.cubiertos).toBe(6)
    expect(cobertura.faltantes).toBe(0)
    expect(cobertura.noEnviados).toBe(0)
    expect(cobertura.exactos).toBe(6)
    expect(reporte.metricas.duplicados).toBe(0)
  })
})

describe('traza: un nacimiento leído por HTTP', () => {
  it('el nacimiento queda cubierto y el CSV de eventos no rompe', async () => {
    const datos = escenario()
    const servidor = await levantar()
    const credenciales = { usuario: 'prueba', contrasena: 'prueba' }
    const opciones = { baseUrl: servidor.url, credenciales, intentos: 1, esperaBaseMs: 0 }

    // Una madre registrada y una cría que nace con arete. El comando de
    // nacimiento trae los dos hechos en RANCHO: el animal y su marca.
    const madre = 'madre-1'
    const cria = 'cria-1'
    const eventos: readonly Evento[] = [
      { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(madre, 'MX-M') },
      {
        tipo: 'parto',
        dia: '2026-02-01',
        madreId: madre,
        cria: {
          ...animalDeVerdad(cria, 'MX-K'),
          sexo: 'hembra',
          categoria: 'becerro',
          fechaNacimiento: '2026-02-01',
          madreId: madre,
        },
      },
    ]
    const plan = planearCapturaManual(datos, eventos)

    const resultado = await ejecutarPlanContraRancho(plan, opciones)
    expect(resultado.errores).toEqual([])
    expect(servidor.resumen().nacimientos).toBe(1)

    // La lectura completa por HTTP pasa por `/api/exports/events`: si el
    // servidor falso escribe mal el CSV, `leerCsv` rompe con CsvInvalidoError.
    const registros = await leerRegistrosDeRancho(opciones)
    expect(registros.nacimientos).toEqual([
      { animalId: plan.traza.identidad[cria], dia: '2026-02-01' },
    ])

    const reporte = arbitrar(datos, {
      eventos,
      registros,
      identidad: plan.traza.identidad,
      traza: plan.traza,
    })

    const nacimiento = reporte.metricas.cobertura
    expect(nacimiento.faltantes).toBe(0)
    expect(nacimiento.exactos).toBe(nacimiento.eventos)
    expect(reporte.metricas.duplicados).toBe(0)
  })
})
