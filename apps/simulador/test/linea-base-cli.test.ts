import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ejecutarLineaBaseCli, NOMBRE_REPORTE_JSON, NOMBRE_REPORTE_MD } from '../src/arbitro/cli'
import { leerArgumentos } from '../src/arbitro/cli'
import { cargarEscenario } from '../src/escenario/cargador'
import { levantarServidorFalso, type ServidorFalso } from './servidor-falso'

/**
 * La CLI de la línea base (R-50) con la sesión apagada.
 *
 * La sección de la sesión por video con voz (R-64) viene prendida por omisión y
 * lee cada cuadro de la pantalla: es la corrida que corre `npm run sim:sesion`
 * y tarda minutos. La línea base de captura manual no la necesita, y la corrida
 * de punta a punta que la llamaba se moría en el plazo del corredor en vez de
 * medir lo suyo. Aquí se prueba el contrato de `--sin-sesion` en segundos y con
 * un RANCHO falso, para que nadie tenga que esperar dieciocho minutos ni
 * depender de la app construida para saber que sigue en pie.
 *
 * Nada de esto es del rancho real: el escenario y el servidor son sintéticos.
 */

const carpetas: string[] = []
const servidores: ServidorFalso[] = []

function carpetaTemporal(): string {
  const carpeta = mkdtempSync(join(tmpdir(), 'rancho-linea-base-cli-'))
  carpetas.push(carpeta)
  return carpeta
}

afterEach(async () => {
  for (const carpeta of carpetas.splice(0)) {
    rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
  for (const servidor of servidores.splice(0)) {
    await servidor.cerrar()
  }
})

async function levantar(): Promise<ServidorFalso> {
  const servidor = await levantarServidorFalso()
  servidores.push(servidor)
  return servidor
}

/** Una corrida corta: lo que se mide aquí es el camino del reporte, no el hato. */
const DIAS = 20

describe('CLI de la línea base con --sin-sesion', () => {
  it('escribe el reporte de captura manual sin la sección de sesión', async () => {
    const servidor = await levantar()
    const raizSalida = carpetaTemporal()

    const codigo = await ejecutarLineaBaseCli(
      ['--escenario', 'balancan-hoy', '--dias', String(DIAS), '--sin-sesion'],
      {
        entorno: {
          RANCHO_URL: servidor.url,
          RANCHO_USUARIO: 'propietario-prueba',
          RANCHO_CONTRASENA: 'contrasena-prueba',
        },
        raizSalida,
        anunciar: () => undefined,
        avisar: () => undefined,
      },
    )

    expect(codigo).toBe(0)

    const escenario = cargarEscenario('balancan-hoy', { dias: DIAS })
    const directorio = join(raizSalida, `${escenario.id}-${String(escenario.semilla)}`)
    const markdown = readFileSync(join(directorio, NOMBRE_REPORTE_MD), 'utf8')
    const reporte = JSON.parse(readFileSync(join(directorio, NOMBRE_REPORTE_JSON), 'utf8')) as {
      sesion?: unknown
      metricas: { cobertura: { eventos: number } }
    }

    // Sin la bandera, el reporte se quedaría esperando una sesión que no se
    // corrió; con ella, es el reporte de captura manual y así lo dice.
    expect(reporte.sesion).toBeUndefined()
    expect(markdown).toContain('Calidad honesta')
    expect(markdown).not.toContain('Sesión de pesaje por video con voz')
    expect(reporte.metricas.cobertura.eventos).toBeGreaterThan(0)
  }, 120_000)

  it('repetir la corrida con el mismo contenido da el mismo JSON', async () => {
    const servidor = await levantar()

    const correr = async (): Promise<string> => {
      const carpeta = carpetaTemporal()
      const codigo = await ejecutarLineaBaseCli(
        ['--escenario', 'balancan-hoy', '--dias', String(DIAS), '--sin-sesion'],
        {
          entorno: {
            RANCHO_URL: servidor.url,
            RANCHO_USUARIO: 'propietario-prueba',
            RANCHO_CONTRASENA: 'contrasena-prueba',
          },
          raizSalida: carpeta,
          anunciar: () => undefined,
          avisar: () => undefined,
        },
      )
      expect(codigo).toBe(0)
      const escenario = cargarEscenario('balancan-hoy', { dias: DIAS })
      const archivo = join(carpeta, `${escenario.id}-${String(escenario.semilla)}`, NOMBRE_REPORTE_JSON)
      expect(existsSync(archivo)).toBe(true)
      return readFileSync(archivo, 'utf8')
    }

    // El reporte no lleva la hora del reloj: dos corridas escriben lo mismo.
    const primera = await correr()
    expect(primera).not.toMatch(/"reportadoEn"|"generadoEn"/)
    expect(await correr()).toBe(primera)
  }, 120_000)
})

describe('CLI de la línea base: los argumentos', () => {
  it('la sesión viene prendida y --sin-sesion la apaga', () => {
    expect(leerArgumentos(['--escenario', 'balancan-hoy']).sesion).toBe(true)
    expect(leerArgumentos(['--escenario', 'balancan-hoy', '--sin-sesion']).sesion).toBe(false)
  })
})
