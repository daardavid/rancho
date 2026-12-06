import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { arbitrar } from '../apps/simulador/src/arbitro/arbitro'
import {
  ejecutarLineaBaseCli,
  NOMBRE_REPORTE_JSON,
  NOMBRE_REPORTE_MD,
} from '../apps/simulador/src/arbitro/cli'
import { reporteEnJson } from '../apps/simulador/src/arbitro/reporte'
import { ejecutarPlanContraRancho } from '../apps/simulador/src/captura/ejecutar'
import { planearCapturaManual } from '../apps/simulador/src/captura/manual'
import { cargarEscenario } from '../apps/simulador/src/escenario/cargador'
import { simular } from '../apps/simulador/src/motor/motor'
import { leerRegistrosDeRancho } from '../apps/simulador/src/arbitro/leer'
import {
  CONTRASENA_DE_PRUEBA,
  PUERTO_DE_LA_APP,
  USUARIO_DE_PRUEBA,
} from './aplicacion'

/**
 * La línea base de captura contra RANCHO (R-50).
 *
 * No usa el navegador: el simulador habla por HTTP con el mismo proceso que ya
 * levantó `e2e/preparar.ts`, sobre la base desechable. Mide los dos escenarios
 * de INC-011 con captura manual (R-49) y comprueba que el reporte se escribe,
 * que cada escenario se lee entero y que repetirlo da el mismo JSON.
 *
 * Los escenarios son cortos a propósito: el CI corre estas pruebas en cada
 * cambio y lo que se mide aquí es el camino del árbitro, no un hato grande.
 */

const DIAS_DE_LA_PRUEBA = 60

const OPCIONES = {
  baseUrl: `http://127.0.0.1:${String(PUERTO_DE_LA_APP)}`,
  credenciales: {
    usuario: USUARIO_DE_PRUEBA,
    contrasena: CONTRASENA_DE_PRUEBA,
  },
  intentos: 3,
  esperaBaseMs: 100,
} as const

test('balancan-hoy con captura manual se mide y da un reporte', async () => {
  const escenario = cargarEscenario('balancan-hoy', { dias: DIAS_DE_LA_PRUEBA })
  const verdad = simular(escenario)
  const plan = planearCapturaManual(escenario, verdad.eventos)

  expect(plan.supuestos.length).toBeGreaterThan(0)
  expect(plan.resumen.pesajesVerdad).toBeGreaterThan(0)
  expect(plan.traza.toquesHumanos).toBeGreaterThan(0)

  const resultado = await ejecutarPlanContraRancho(plan, OPCIONES)
  expect(resultado.errores).toEqual([])

  const registros = await leerRegistrosDeRancho(OPCIONES)
  const reporte = arbitrar(escenario, {
    eventos: verdad.eventos,
    registros,
    identidad: plan.traza.identidad,
    traza: plan.traza,
  })

  // Nada se quedó sin destino en un rancho de engorda: todo tiene dónde ir.
  expect(reporte.metricas.sinDestino).toEqual([])
  // La captura con tasas por omisión pierde algo, y el reporte lo dice en vez
  // de esconderlo: hay faltantes y hay cobertura menor que 100 %.
  expect(reporte.metricas.cobertura.eventos).toBeGreaterThan(0)
  expect(reporte.metricas.cobertura.cubiertos).toBeGreaterThan(0)
  expect(reporte.metricas.duplicados).toBeGreaterThanOrEqual(0)
  // Este cliente guarda `measured` solo cuando el peso salió de la báscula.
  expect(reporte.metricas.calidad.medidosDeshonestos).toBe(0)
  expect(reporte.metricas.calidad.medidosHonestos).toBeGreaterThan(0)
  // Las peores se cortan en 20 y traen un ejemplo.
  expect(reporte.peores.length).toBeLessThanOrEqual(20)
})

test('tradicional-100 con captura manual se mide y tiene eventos sin destino', async () => {
  const escenario = cargarEscenario('tradicional-100', { dias: DIAS_DE_LA_PRUEBA })
  const verdad = simular(escenario)
  const plan = planearCapturaManual(escenario, verdad.eventos)

  const resultado = await ejecutarPlanContraRancho(plan, OPCIONES)
  expect(resultado.errores).toEqual([])

  const registros = await leerRegistrosDeRancho(OPCIONES)
  const reporte = arbitrar(escenario, {
    eventos: verdad.eventos,
    registros,
    identidad: plan.traza.identidad,
    traza: plan.traza,
  })

  // La cría extensiva genera faltantes, destetes y movimientos: la verdad lo
  // dice y el reporte nombra cuáles no tienen dónde guardarse hoy.
  expect(reporte.metricas.sinDestino.length).toBeGreaterThan(0)
  expect(reporte.metricas.cobertura.sinDestino).toBeGreaterThan(0)
  const tipos = reporte.metricas.sinDestino.map((faltante) => faltante.tipo)
  expect(tipos).toContain('faltante')
})

test('el reporte se escribe y repetir la corrida da el mismo JSON', async () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'rancho-linea-base-'))
  try {
    const entorno = {
      RANCHO_URL: OPCIONES.baseUrl,
      RANCHO_USUARIO: USUARIO_DE_PRUEBA,
      RANCHO_CONTRASENA: CONTRASENA_DE_PRUEBA,
    }

    /**
     * `--sin-sesion` a propósito: esta prueba mide la línea base de captura
     * manual (R-50), no la cadena de la sesión por video (R-64). La sección de
     * sesión viene prendida por omisión y lee cada cuadro de la pantalla, así
     * que aquí tardaría más que el plazo de esta prueba y mataría al corredor
     * en vez de fallar por una razón legible. Su corrida chica vive en
     * `npm test` (`sesion-corrida.test.ts`).
     */
    const primera = await ejecutarLineaBaseCli(
      ['--escenario', 'balancan-hoy', '--dias', String(DIAS_DE_LA_PRUEBA), '--sin-sesion'],
      { entorno, raizSalida: carpeta, anunciar: () => undefined, avisar: () => undefined },
    )
    expect(primera).toBe(0)

    const directorio = join(carpeta, 'balancan-hoy-7')
    const json = readFileSync(join(directorio, NOMBRE_REPORTE_JSON), 'utf8')
    const markdown = readFileSync(join(directorio, NOMBRE_REPORTE_MD), 'utf8')
    expect(markdown).toContain('balancan-hoy')
    expect(markdown).toContain('Calidad honesta')

    // El JSON no lleva la hora del reloj: dos corridas escriben lo mismo.
    expect(json).not.toMatch(/"reportadoEn"|"generadoEn"/)
    const reporte = JSON.parse(json) as { metricas: { cobertura: { eventos: number } } }
    expect(reporte.metricas.cobertura.eventos).toBeGreaterThan(0)

    const escenario = cargarEscenario('balancan-hoy', { dias: DIAS_DE_LA_PRUEBA })
    const verdad = simular(escenario)
    const plan = planearCapturaManual(escenario, verdad.eventos)
    const otraVez = arbitrar(escenario, {
      eventos: verdad.eventos,
      registros: await leerRegistrosDeRancho(OPCIONES),
      identidad: plan.traza.identidad,
      traza: plan.traza,
    })
    expect(reporteEnJson(otraVez)).toBe(json)
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
