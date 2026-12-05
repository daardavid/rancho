import { describe, expect, it } from 'vitest'

import { detectarPerfil, escribirCapturaDeArchivo, leerCapturaDeArchivo } from '@rancho/captura'

import { crearAparatoEmulado, type AparatoEmulado } from '../src/basculas/aparato'
import { ejecutarDetectorCli } from '../src/basculas/detectar-cli'
import { detectarEnCaptura, formatearDeteccion } from '../src/basculas/deteccion'
import { ESTILOS_DE_BASCULA, PERFILES_DE_ESTILO, perfilDeEstilo } from '../src/basculas/perfiles'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * El detector contra los tres emuladores de R-54 (R-55).
 *
 * El criterio de terminado: para cada emulador, el detector pone primero el
 * perfil correcto. Se usa lo que el aparato manda de verdad, con ruido,
 * basura y un corte de cable, no tramas armadas a mano: si el detector
 * dependiera de una trama perfecta no serviría para la báscula de David.
 */

const PESO = '352.4'

function capturaDe(estilo: (typeof ESTILOS_DE_BASCULA)[number]): Uint8Array {
  const aparato: AparatoEmulado = crearAparatoEmulado({
    estilo,
    semilla: 7,
    peso: PESO,
    graduacionGramos: 100,
    subidaMs: 200,
    asentamientoMs: 250,
    duracionMs: 3000,
    probabilidadDeBasura: 0.08,
    desconexion: { enMs: 1800, duracionMs: 300 },
  })

  const piezas: number[] = []
  const pregunta = new TextEncoder().encode('P\r\n')

  for (let ms = 0; ms <= aparato.duracionMs; ms += aparato.pasoMs) {
    if (aparato.cableCaido(ms)) {
      continue
    }

    const delAparato = aparato.tramasEn(ms)
    const respuestas = estilo === 'pregunta-respuesta' ? aparato.recibir(pregunta, ms) : []

    for (const trama of [...delAparato, ...respuestas]) {
      for (const byte of trama) {
        piezas.push(byte)
      }
    }
  }

  return new Uint8Array(piezas)
}

describe('para cada emulador de R-54 el detector pone primero su perfil', () => {
  for (const estilo of ESTILOS_DE_BASCULA) {
    it(`reconoce «${estilo}»`, () => {
      const bytes = capturaDe(estilo)
      expect(bytes.length).toBeGreaterThan(100)

      const resultado = detectarPerfil(bytes, PERFILES_DE_ESTILO)

      expect(resultado.candidatos[0]?.id).toBe(estilo)
      expect(resultado.propuesta?.id).toBe(estilo)
      expect(resultado.propuesta?.puntaje ?? 0).toBeGreaterThan(60)
      expect(resultado.sugerirCamara).toBe(false)

      const otros = resultado.candidatos.slice(1)
      for (const otro of otros) {
        expect(otro.puntaje).toBeLessThan(resultado.candidatos[0]?.puntaje ?? 0)
      }
    })

    it(`reconoce «${estilo}» también con el peso conocido`, () => {
      const bytes = capturaDe(estilo)

      const resultado = detectarPerfil(bytes, PERFILES_DE_ESTILO, {
        pesoConocidoKilos: PESO,
      })

      expect(resultado.propuesta?.id).toBe(estilo)
      /** El peso de la captura es el que se puso, salvo la basura y lo inestable. */
      expect(resultado.propuesta?.distanciaAlPesoConocido).toBe('0.000')
    })
  }

  it('la captura del emulador sobrevive a un viaje por el archivo de captura', () => {
    for (const estilo of ESTILOS_DE_BASCULA) {
      const bytes = capturaDe(estilo)
      const texto = escribirCapturaDeArchivo({
        pesoConocidoKilos: PESO,
        velocidad: perfilDeEstilo(estilo).conexion.tipo === 'serial' ? 9600 : null,
        nota: `captura sintética de ${estilo}`,
        bytes,
      })

      const releida = leerCapturaDeArchivo(texto)

      expect([...releida.bytes]).toEqual([...bytes])
      expect(detectarEnCaptura(releida.bytes, releida.pesoConocidoKilos).propuesta?.id).toBe(estilo)
    }
  })
})

describe('el detector no propone un perfil para bytes que no son de nadie', () => {
  it('unos bytes al azar no quedan con puntaje alto', () => {
    const bytes = new Uint8Array(3000)
    let estado = 20260501
    for (let indice = 0; indice < bytes.length; indice += 1) {
      estado = (Math.imul(estado, 1103515245) + 12345) >>> 0
      bytes[indice] = estado >>> 24
    }

    const resultado = detectarPerfil(bytes, PERFILES_DE_ESTILO)

    expect(resultado.propuesta).toBeNull()
    expect(resultado.sugerirCamara).toBe(true)
    for (const candidato of resultado.candidatos) {
      expect(candidato.puntaje).toBeLessThan(50)
    }
  })
})

describe('el comando del detector', () => {
  function correr(args: readonly string[]) {
    const anuncios: string[] = []
    const avisos: string[] = []
    const codigo = ejecutarDetectorCli(args, {
      anunciar: (linea) => anuncios.push(linea),
      avisar: (linea) => avisos.push(linea),
    })
    return { codigo, anuncios, texto: anuncios.join('\n'), avisos }
  }

  const temporales: string[] = []

  function archivoDeCaptura(texto: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'rancho-detector-'))
    temporales.push(dir)
    const archivo = join(dir, 'captura.txt')
    writeFileSync(archivo, texto, 'utf8')
    return archivo
  }

  it('imprime la propuesta en español con el perfil primero', () => {
    const bytes = capturaDe('paquete-con-estable')
    const archivo = archivoDeCaptura(
      escribirCapturaDeArchivo({ pesoConocidoKilos: PESO, velocidad: 4800, nota: null, bytes }),
    )

    const resultado = correr(['--archivo', archivo])

    expect(resultado.codigo).toBe(0)
    expect(resultado.texto).toMatch(/Propuesta: Paquete con bandera de estable/)
    expect(resultado.texto).toMatch(/Peso conocido: 352\.400 kg/)
    expect(resultado.texto).toMatch(/finales de línea/)
  })

  it('dice cuándo ningún perfil explica los datos y apunta a la cámara', () => {
    const archivo = archivoDeCaptura(
      ['# bytes que no son de ninguna báscula', '---', '\\x00\\x01\\x02\\x03', '¿¿¿%%%***'].join(
        '\n',
      ),
    )

    const resultado = correr(['--archivo', archivo])

    expect(resultado.codigo).toBe(0)
    expect(resultado.texto).toMatch(/Ningún perfil conocido explica esta captura/)
    expect(resultado.texto).toMatch(/por cámara/)
    expect(resultado.texto).toMatch(/a mano/)
  })

  it('--peso gana sobre el peso anotado en el archivo', () => {
    const bytes = capturaDe('flujo-continuo')
    const archivo = archivoDeCaptura(
      escribirCapturaDeArchivo({ pesoConocidoKilos: '120', velocidad: null, nota: null, bytes }),
    )

    const resultado = correr(['--archivo', archivo, '--peso', PESO])

    expect(resultado.texto).toMatch(/Peso conocido: 352\.400 kg/)
  })

  it('rechaza un archivo que no existe con un mensaje claro', () => {
    const resultado = correr(['--archivo', 'no-existe.txt'])

    expect(resultado.codigo).toBe(1)
    expect(resultado.avisos.join(' ')).toMatch(/no pude leer/)
  })

  it('rechaza una captura con un escape roto diciendo la línea', () => {
    const archivo = archivoDeCaptura('---\nQ,1.000,kg\\q\n')

    const resultado = correr(['--archivo', archivo])

    expect(resultado.codigo).toBe(1)
    expect(resultado.avisos.join(' ')).toMatch(/Línea 2/)
  })

  it('rechaza una captura vacía', () => {
    const archivo = archivoDeCaptura('---\n\n')

    const resultado = correr(['--archivo', archivo])

    expect(resultado.codigo).toBe(1)
    expect(resultado.avisos.join(' ')).toMatch(/no tiene bytes/)
  })

  it('pide --archivo y rechaza lo que no conoce', () => {
    expect(correr([]).codigo).toBe(1)
    expect(correr(['--archivo']).avisos.join(' ')).toMatch(/Falta el valor de --archivo/)
    expect(correr(['--basura']).avisos.join(' ')).toMatch(/Argumento desconocido/)
  })

  it('muestra la ayuda', () => {
    const resultado = correr(['--ayuda'])
    expect(resultado.codigo).toBe(0)
    expect(resultado.texto).toContain('Uso')
  })

  it('la propuesta se puede formatear sin abrir archivos', () => {
    const bytes = capturaDe('flujo-continuo')
    const resultado = detectarEnCaptura(bytes, null)

    const texto = formatearDeteccion(resultado, {
      archivo: 'captura.txt',
      bytes: bytes.length,
      resumen: { bytes: bytes.length, crlf: 1, lf: 0, cr: 0, predominante: 'crlf' },
      velocidad: null,
    })

    expect(texto).toMatch(/Propuesta: Flujo continuo/)
    expect(texto).toMatch(/No se puede deducir de los bytes/)
  })

  it('limpia los temporales', () => {
    for (const dir of temporales.splice(0)) {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    }
    expect(temporales).toHaveLength(0)
  })
})
