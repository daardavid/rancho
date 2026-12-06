import { interpretarDeUnaVez } from '@rancho/captura'
import { describe, expect, it } from 'vitest'

import { crearAparatoEmulado } from '../src/basculas/aparato'
import { ESTILOS_DE_BASCULA, perfilDeEstilo } from '../src/basculas/perfiles'

/**
 * Los perfiles de estilo, leídos por el intérprete de `@rancho/captura`.
 *
 * El aparato y el intérprete son dos piezas que no se conocen: una arma el
 * texto que un indicador mandaría, la otra lo lee con el perfil. Esta prueba
 * comprueba las dos mitades por separado para que un formato mal escrito no se
 * esconda detrás del aparato.
 */

const RELOJ = (): Date => new Date('2026-05-01T16:00:00.000Z')
const OPCIONES = { referenciaInstrumento: 'ind-prueba', reloj: RELOJ } as const

function bytesDe(texto: string): Uint8Array {
  return new TextEncoder().encode(texto)
}

describe('las tramas de cada estilo las lee su propio intérprete', () => {
  it('flujo-continuo: quieto y moviéndose', () => {
    const perfil = perfilDeEstilo('flujo-continuo')

    const quieto = interpretarDeUnaVez(perfil, bytesDe('Q,352.500,kg\r\n'), OPCIONES)
    expect(quieto.lecturas).toHaveLength(1)
    expect(quieto.lecturas[0]?.kilos).toBe('352.500')
    expect(quieto.lecturas[0]?.tipoDePeso).toBeNull()

    const moviendo = interpretarDeUnaVez(perfil, bytesDe('M,352.500,kg\r\n'), OPCIONES)
    expect(moviendo.lecturas).toHaveLength(0)
    expect(moviendo.descartes[0]?.motivo).toBe('inestable')
  })

  it('pregunta-respuesta: contestación quieta y moviéndose', () => {
    const perfil = perfilDeEstilo('pregunta-respuesta')

    const quieto = interpretarDeUnaVez(perfil, bytesDe('=180.400kg\r\n'), OPCIONES)
    expect(quieto.lecturas).toHaveLength(1)
    expect(quieto.lecturas[0]?.kilos).toBe('180.400')

    const moviendo = interpretarDeUnaVez(perfil, bytesDe('~180.400kg\r\n'), OPCIONES)
    expect(moviendo.lecturas).toHaveLength(0)
    expect(moviendo.descartes[0]?.motivo).toBe('inestable')
  })

  it('paquete-con-estable: neto y bruto, con bandera de estable', () => {
    const perfil = perfilDeEstilo('paquete-con-estable')

    const neto = interpretarDeUnaVez(perfil, bytesDe('#W;N;352.500;kg;Q\r\n'), OPCIONES)
    expect(neto.lecturas[0]?.kilos).toBe('352.500')
    expect(neto.lecturas[0]?.tipoDePeso).toBe('neto')

    const bruto = interpretarDeUnaVez(perfil, bytesDe('#W;B;361.000;kg;Q\r\n'), OPCIONES)
    expect(bruto.lecturas[0]?.tipoDePeso).toBe('bruto')

    const moviendo = interpretarDeUnaVez(perfil, bytesDe('#W;N;352.500;kg;M\r\n'), OPCIONES)
    expect(moviendo.lecturas).toHaveLength(0)
    expect(moviendo.descartes[0]?.motivo).toBe('inestable')
  })

  it('cada perfil rechaza las tramas de los otros dos', () => {
    const tramas = [
      { estilo: 'flujo-continuo' as const, texto: 'Q,352.500,kg\r\n' },
      { estilo: 'pregunta-respuesta' as const, texto: '=352.500kg\r\n' },
      { estilo: 'paquete-con-estable' as const, texto: '#W;N;352.500;kg;Q\r\n' },
    ]

    for (const trama of tramas) {
      for (const estilo of ESTILOS_DE_BASCULA) {
        const resultado = interpretarDeUnaVez(
          perfilDeEstilo(estilo),
          bytesDe(trama.texto),
          OPCIONES,
        )

        if (estilo === trama.estilo) {
          expect(resultado.lecturas).toHaveLength(1)
        } else {
          expect(resultado.lecturas).toHaveLength(0)
        }
      }
    }
  })
})

describe('los bytes del aparato son los que el intérprete espera', () => {
  it('el aparato y el perfil arman y leen la misma trama', () => {
    for (const estilo of ESTILOS_DE_BASCULA) {
      const aparato = crearAparatoEmulado({
        estilo,
        semilla: 2,
        peso: '123.4',
        graduacionGramos: 100,
        subidaMs: 100,
        asentamientoMs: 100,
        duracionMs: 600,
        probabilidadDeBasura: 0,
      })

      /** Cuando el animal ya se quedó quieto, la trama es estable. */
      const ms = 400
      const tramas =
        estilo === 'pregunta-respuesta'
          ? aparato.recibir(bytesDe('P\r\n'), ms)
          : aparato.tramasEn(ms)

      expect(tramas.length).toBeGreaterThan(0)

      const resultado = interpretarDeUnaVez(
        perfilDeEstilo(estilo),
        tramas[0] as Uint8Array,
        OPCIONES,
      )
      expect(resultado.lecturas).toHaveLength(1)
      expect(resultado.lecturas[0]?.kilos).toBe('123.400')
    }
  })

  it('una graduación de kilos enteros manda el peso sin decimales', () => {
    const aparato = crearAparatoEmulado({
      estilo: 'flujo-continuo',
      semilla: 4,
      peso: '412',
      graduacionGramos: 1000,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 600,
      probabilidadDeBasura: 0,
    })

    const tramas = aparato.tramasEn(400)
    expect(tramas).toHaveLength(1)
    expect(new TextDecoder().decode(tramas[0])).toBe('Q,412,kg\r\n')
  })

  it('la graduación de 500 g manda décimas', () => {
    const aparato = crearAparatoEmulado({
      estilo: 'flujo-continuo',
      semilla: 4,
      peso: '412.6',
      graduacionGramos: 500,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 600,
      probabilidadDeBasura: 0,
    })

    const tramas = aparato.tramasEn(400)
    expect(new TextDecoder().decode(tramas[0])).toBe('Q,412.5,kg\r\n')
  })

  it('un peso que el indicador no puede mostrar con su graduación se redondea', () => {
    const aparato = crearAparatoEmulado({
      estilo: 'flujo-continuo',
      semilla: 4,
      peso: '412.13',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 600,
      probabilidadDeBasura: 0,
    })

    expect(new TextDecoder().decode(aparato.tramasEn(400)[0])).toBe('Q,412.1,kg\r\n')
  })
})
