import { describe, expect, it } from 'vitest'

import {
  LARGO_DE_NUMERO_DE_CHIP,
  crearLectorDeBaston,
  leerIdentidadDeRfid,
  lecturaDeIdentidadSchema,
} from '../src/index'

/**
 * El lector de un bastón RFID (R-62).
 *
 * Las líneas son sintéticas: ningún arete electrónico del rancho real. Lo que
 * se prueba es que el lector entienda el número de quince dígitos con o sin el
 * espacio del aparato y que la basura no se convierta en un arete.
 */

const INSTANTE = '2026-05-01T16:00:12.000Z'

const NUMERO = '484000123456789'

type Caso = { readonly linea: string; readonly arete: string }

const CON_ARETE: readonly Caso[] = [
  // Sin espacio: la forma más común de un bastón que escribe como teclado.
  { linea: '484000123456789', arete: NUMERO },
  // Con el espacio entre país y número.
  { linea: '484 000123456789', arete: NUMERO },
  // Con su final de línea, que el lector tiene que ignorar.
  { linea: '484000123456789\r\n', arete: NUMERO },
  { linea: '484000123456789\n', arete: NUMERO },
  { linea: '484000123456789\r', arete: NUMERO },
  { linea: '484 000123456789\r\n', arete: NUMERO },
  // Las orillas en blanco son del puerto, no del número.
  { linea: '  484000123456789  ', arete: NUMERO },
  // Los ceros de la izquierda del número nacional se conservan.
  { linea: '484000000000001', arete: '484000000000001' },
  { linea: '484 000000000001', arete: '484000000000001' },
  // Con los doce dígitos nacionales: el número nacional es el que manda.
  { linea: '484123456789012', arete: '484123456789012' },
]

type CasoMalo = { readonly linea: string; readonly motivo: string }

const SIN_ARETE: readonly CasoMalo[] = [
  { linea: '', motivo: 'linea-vacia' },
  { linea: '   ', motivo: 'linea-vacia' },
  { linea: '\r\n', motivo: 'linea-vacia' },
  // Letras, guiones o cualquier cosa que no sea el número.
  { linea: 'hola', motivo: 'caracteres-invalidos' },
  { linea: 'arete 484000123456789', motivo: 'caracteres-invalidos' },
  { linea: '484-000123456789', motivo: 'caracteres-invalidos' },
  // Dos espacios: el bastón no los manda y un número con hueco no se adivina.
  { linea: '484  000123456789', motivo: 'caracteres-invalidos' },
  // Lectura cortada: le faltan dígitos y no se completan por su cuenta.
  { linea: '48400012345678', motivo: 'digitos-de-menos' },
  { linea: '48400012345', motivo: 'digitos-de-menos' },
  { linea: '484', motivo: 'digitos-de-menos' },
  // Dígitos de más: no se sabe dónde termina el número.
  { linea: '4840001234567890', motivo: 'digitos-de-mas' },
  { linea: '484 00012345678901', motivo: 'digitos-de-mas' },
]

describe('lector de bastón RFID', () => {
  it('entiende las líneas válidas con y sin espacio y con cualquier final de línea', () => {
    for (const caso of CON_ARETE) {
      const resultado = leerIdentidadDeRfid(caso.linea, INSTANTE)
      expect(resultado, caso.linea).toMatchObject({ ok: true })
      if (resultado.ok) {
        expect(resultado.lectura.arete, caso.linea).toBe(caso.arete)
        expect(resultado.lectura.fuente).toBe('rfid')
        expect(resultado.lectura.ocurridoEn).toBe(INSTANTE)
        expect(lecturaDeIdentidadSchema.safeParse(resultado.lectura).success).toBe(true)
      }
    }
  })

  it('el número guardado siempre son los quince dígitos, sin el espacio', () => {
    for (const caso of CON_ARETE) {
      const resultado = leerIdentidadDeRfid(caso.linea, INSTANTE)
      if (resultado.ok) {
        expect(resultado.lectura.arete, caso.linea).toMatch(/^\d{15}$/)
        expect(resultado.lectura.arete).toHaveLength(LARGO_DE_NUMERO_DE_CHIP)
      }
    }
  })

  it('el texto original conserva la línea tal como llegó, sin el final de línea', () => {
    const conEspacio = leerIdentidadDeRfid('484 000123456789\r\n', INSTANTE)
    const sinEspacio = leerIdentidadDeRfid('484000123456789', INSTANTE)

    expect(conEspacio.ok && conEspacio.lectura.textoOriginal).toBe('484 000123456789')
    expect(sinEspacio.ok && sinEspacio.lectura.textoOriginal).toBe('484000123456789')

    /** Dos formas del aparato, el mismo arete: lo que cambia es el texto, no el número. */
    expect(conEspacio.ok && sinEspacio.ok && conEspacio.lectura.arete).toBe(
      sinEspacio.ok ? sinEspacio.lectura.arete : null,
    )
  })

  it('la basura no da arete y dice por qué', () => {
    for (const caso of SIN_ARETE) {
      const resultado = leerIdentidadDeRfid(caso.linea, INSTANTE)
      expect(resultado.ok, caso.linea).toBe(false)
      if (!resultado.ok) {
        expect(resultado.motivo, caso.linea).toBe(caso.motivo)
      }
    }
  })

  it('un arete no se completa ni se recorta', () => {
    const cortado = leerIdentidadDeRfid('48400012345678', INSTANTE)
    expect(cortado.ok).toBe(false)

    const largo = leerIdentidadDeRfid('4840001234567890', INSTANTE)
    expect(largo.ok).toBe(false)
  })

  it('la confianza del bastón se respeta y se valida', () => {
    const baja = leerIdentidadDeRfid(NUMERO, INSTANTE, { confianzaDelBaston: 0.4 })
    expect(baja.ok && baja.lectura.confianza).toBe(0.4)

    expect(() => leerIdentidadDeRfid(NUMERO, INSTANTE, { confianzaDelBaston: 1.5 })).toThrow()
    expect(() => leerIdentidadDeRfid(NUMERO, INSTANTE, { confianzaDelBaston: -0.1 })).toThrow()
  })
})

describe('ensamblador de líneas del bastón', () => {
  it('junta una línea que llegó en pedazos', () => {
    const lector = crearLectorDeBaston()

    expect(lector.empujar('48400012', INSTANTE)).toEqual([])
    expect(lector.empujar('3456789\r', INSTANTE)).toEqual([])
    const resultados = lector.empujar('\n', INSTANTE)

    expect(resultados).toHaveLength(1)
    expect(resultados[0]).toMatchObject({ ok: true })
    if (resultados[0]?.ok === true) {
      expect(resultados[0].lectura.arete).toBe(NUMERO)
    }
  })

  it('dos líneas en un solo pedazo dan dos lecturas', () => {
    const lector = crearLectorDeBaston()
    const resultados = lector.empujar(
      '484000123456789\r\n484000123456790\r\n',
      INSTANTE,
    )

    expect(resultados).toHaveLength(2)
    expect(resultados.map((resultado) => (resultado.ok ? resultado.lectura.arete : null))).toEqual([
      '484000123456789',
      '484000123456790',
    ])
  })

  it('un CR a la mitad de un CRLF no inventa una línea vacía', () => {
    const lector = crearLectorDeBaston()
    expect(lector.empujar('484000123456789\r', INSTANTE)).toEqual([])

    const resultados = lector.empujar('\n', INSTANTE)
    expect(resultados).toHaveLength(1)
    expect(resultados[0]?.ok).toBe(true)
  })

  it('una línea que llega cortada por cerrar la conexión no es un arete', () => {
    const lector = crearLectorDeBaston()
    lector.empujar('4840001234', INSTANTE)

    const resultados = lector.terminar()
    expect(resultados).toHaveLength(1)
    expect(resultados[0]).toMatchObject({ ok: false, motivo: 'linea-incompleta' })
  })

  it('las líneas en blanco del aparato no son lecturas fallidas', () => {
    const lector = crearLectorDeBaston()
    expect(lector.empujar('\r\n\r\n', INSTANTE)).toEqual([])
    expect(lector.terminar()).toEqual([])
  })

  it('una basura sin final de línea no crece sin límite', () => {
    const lector = crearLectorDeBaston()
    const resultados = lector.empujar('x'.repeat(5000), INSTANTE)

    expect(resultados).toHaveLength(1)
    expect(resultados[0]).toMatchObject({ ok: false, motivo: 'linea-incompleta' })
  })

  it('el ensamblador entiende la línea sin espacio y la línea con espacio', () => {
    const lector = crearLectorDeBaston()
    const resultados = lector.empujar(
      '484 000123456789\r\n484000123456789\r\n',
      INSTANTE,
    )

    expect(resultados).toHaveLength(2)
    for (const resultado of resultados) {
      expect(resultado.ok && resultado.lectura.arete).toBe(NUMERO)
    }
  })
})
