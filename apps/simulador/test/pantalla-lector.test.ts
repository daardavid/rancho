/**
 * El lector de R-58 contra el emulador de R-57.
 *
 * Las pruebas de `packages/captura` arman sus fotos con un ayudante propio,
 * porque ese paquete no puede depender del simulador. Aquí, al revés, se usa el
 * emulador de verdad: la cámara con giro y perspectiva, la luz, el desenfoque y
 * el grano, que es lo que el lector verá en campo.
 *
 * Lo que se afirma:
 *
 * - una muestra grande en LED y en LCD se lee entera y nunca un número
 *   equivocado sale como peso;
 * - con fallas moderadas se lee la gran mayoría, y lo que no se lee con
 *   seguridad no se entrega como peso;
 * - un segmento fundido no produce otro dígito con confianza alta.
 */

import { describe, expect, it } from 'vitest'

import { leerPantalla } from '@rancho/captura'

import { generarPantalla } from '../src/pantalla/index'

/** Un generador determinista: sin `Math.random()` ni la hora del reloj. */
function azar(semilla: number): () => number {
  let estado = semilla >>> 0
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0
    return estado / 4294967296
  }
}

/** Un peso como el que muestra un indicador de seis posiciones. */
function numeroDe(rnd: () => number): string {
  const entero = Math.floor(rnd() * 9999)
  return rnd() < 0.5
    ? `${entero}.${Math.floor(rnd() * 10)}`
    : `${Math.floor(rnd() * 999)}.${Math.floor(rnd() * 100)}`
}

type Cuenta = {
  readonly textos: number
  readonly equivocadosConPeso: number
  readonly bien: number
}

/**
 * Genera `cantidad` pantallas y las lee con la calibración que reporta su
 * verdad. Cuenta tres cosas: cuántas se leen bien, cuántas se entregan como peso
 * y —lo que nunca puede pasar— cuántas salen con un número equivocado **y** con
 * peso.
 */
function muestrear(
  cantidad: number,
  opciones: { readonly fallas?: Record<string, unknown>; readonly semilla?: number } = {},
): Cuenta {
  const rnd = azar(opciones.semilla ?? 20261205)
  let bien = 0
  let conPeso = 0
  let equivocadosConPeso = 0

  for (let indice = 0; indice < cantidad; indice += 1) {
    const texto = numeroDe(rnd)
    const estilo = indice % 2 === 0 ? 'led' : 'lcd'
    const foto = generarPantalla({
      texto,
      estilo,
      semilla: indice + 1,
      ancho: 900,
      alto: 380,
      ...(opciones.fallas === undefined ? {} : { fallas: opciones.fallas }),
    })

    const lectura = leerPantalla(
      foto.imagen,
      {
        esquinas: foto.verdad.region as unknown as Parameters<typeof leerPantalla>[1]['esquinas'],
        digitos: 6,
        estilo,
        unidad: 'kg',
      },
      { ocurridoEn: '2026-05-01T16:00:00.000Z' },
    )

    const acertado = lectura.texto === texto
    if (acertado) {
      bien += 1
    }
    if (lectura.peso !== null) {
      conPeso += 1
      if (!acertado) {
        equivocadosConPeso += 1
      }
    }
  }

  return { textos: cantidad, equivocadosConPeso, bien }
}

describe('el lector contra la pantalla emulada (R-57)', () => {
  it('lee entera una muestra de 500 números limpios, en LED y en LCD', () => {
    const cuenta = muestrear(500)

    expect(cuenta.textos).toBe(500)
    expect(cuenta.bien).toBe(500)
    /** Y ninguno equivocado se entregó como peso, que es la regla que no se relaja. */
    expect(cuenta.equivocadosConPeso).toBe(0)
  }, 600_000)

  it('con fallas moderadas lee la gran mayoría y ningún equivocado sale como peso', () => {
    const cuenta = muestrear(120, {
      fallas: {
        ruido: 0.15,
        desenfoque: 0.1,
        reflejo: 0.1,
        pocaLuz: 0.15,
        giro: 0.4,
        perspectiva: 0.4,
      },
      semilla: 7,
    })

    expect(cuenta.equivocadosConPeso).toBe(0)
    expect(cuenta.bien / cuenta.textos).toBeGreaterThanOrEqual(0.95)
  }, 600_000)

  it('un segmento fundido no da otro dígito con confianza alta', () => {
    for (const estilo of ['led', 'lcd'] as const) {
      const foto = generarPantalla({
        texto: '888888',
        estilo,
        semilla: 10,
        fallas: {
          segmentoFundido: { digito: 2, pieza: 'a', intensidad: 1 },
        },
      })

      const lectura = leerPantalla(
        foto.imagen,
        {
          esquinas: foto.verdad.region as unknown as Parameters<typeof leerPantalla>[1]['esquinas'],
          digitos: 6,
          estilo,
          unidad: 'kg',
        },
        { ocurridoEn: '2026-05-01T16:00:00.000Z' },
      )

      /** El patrón que queda no es ningún dígito: la posición no se adivina. */
      expect(lectura.peso, estilo).toBeNull()
      expect(lectura.texto, estilo).not.toBe('888888')
      expect(lectura.digitos[2]?.glifo, estilo).toBe('desconocido')
    }
  })
})
