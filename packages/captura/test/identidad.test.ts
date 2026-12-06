import { describe, expect, it } from 'vitest'

import { crearLecturaDeIdentidad, lecturaDeIdentidadSchema } from '../src/identidad/identidad'
import { leerIdentidadDeVoz } from '../src/identidad/lector-voz'
import { leerAreteDicho } from '../src/identidad/voz'

/**
 * El lector de aretes dichos (R-60).
 *
 * Las frases son sintéticas y cubren lo que el vaquero dice de verdad: dígito
 * por dígito, número compuesto, con palabras de relleno, con el cero de
 * adelante, con letras de arete («la pinta») y frases sin número. Lo que no se
 * prueba aquí es si el arete existe en el hato: eso es del emparejador (R-61).
 */

type Caso = { readonly frase: string; readonly arete: string }
type CasoSinArete = { readonly frase: string; readonly motivo: string }

const CON_ARETE: readonly Caso[] = [
  // Las de la tarea, tal cual.
  { frase: 'cuatro dos', arete: '42' },
  { frase: 'cuarenta y dos', arete: '42' },
  { frase: 'el cero cuarenta y dos', arete: '042' },
  { frase: 'la pinta del ochenta y siete', arete: '87' },
  { frase: 'arete 1 2 3 4', arete: '1234' },

  // Dígito por dígito, con y sin relleno.
  { frase: 'uno', arete: '1' },
  { frase: 'cero cero siete', arete: '007' },
  { frase: 'uno dos tres', arete: '123' },
  { frase: 'el arete uno dos tres', arete: '123' },
  { frase: 'arete cuatro cinco seis siete', arete: '4567' },
  { frase: 'número tres cero uno', arete: '301' },
  { frase: 'la marca nueve nueve', arete: '99' },
  { frase: 'es el ocho cero', arete: '80' },
  { frase: 'vaquero, el arete dos cuatro seis', arete: '246' },
  { frase: 'el arete de la vaca es el cinco siete', arete: '57' },

  // Números compuestos.
  { frase: 'ochenta y siete', arete: '87' },
  { frase: 'treinta y cuatro', arete: '34' },
  { frase: 'ciento veinte', arete: '120' },
  { frase: 'doscientos cinco', arete: '205' },
  { frase: 'mil veintitrés', arete: '1023' },
  { frase: 'el arete ciento cuarenta', arete: '140' },
  { frase: 'la pinta quinientos diez', arete: '510' },
  { frase: 'diecinueve', arete: '19' },
  { frase: 'veintiocho', arete: '28' },
  { frase: 'el noventa', arete: '90' },
  { frase: 'setenta y siete', arete: '77' },
  { frase: 'trescientos sesenta y cinco', arete: '365' },

  // Escrito con cifras.
  { frase: 'el arete 042', arete: '042' },
  { frase: 'arete 1234.', arete: '1234' },
  { frase: 'el 87', arete: '87' },
  { frase: 'la pinta del 120', arete: '120' },
  { frase: 'arete 7', arete: '7' },

  // Mayúsculas y acentos.
  { frase: 'EL ARETE CUARENTA Y DOS', arete: '42' },
  { frase: 'Veintidós', arete: '22' },
  { frase: 'el arete veintitrés', arete: '23' },
  { frase: '¿el arete ochenta y siete?', arete: '87' },

  // Un peso dicho en la misma frase no se pega al arete.
  { frase: 'el arete cuarenta y dos, pesa trescientos veinte kilos', arete: '42' },
  { frase: 'pesa trescientos veinte kilos, el arete cuarenta y dos', arete: '42' },
  { frase: 'el arete doce, pesa ochenta kilos', arete: '12' },

  // Mezcla de número compuesto y dígito suelto: se pegan en el orden dicho.
  { frase: 'el arete cuarenta y dos, tres', arete: '423' },
  { frase: 'el arete doce, treinta y cuatro', arete: '1234' },
  // El cero dicho antes del número no se pierde ni se duplica.
  { frase: 'el arete cero doce', arete: '012' },
  { frase: 'el cero, el cero, el cuatro', arete: '004' },
]

const SIN_ARETE: readonly CasoSinArete[] = [
  { frase: '', motivo: 'texto-vacio' },
  { frase: '   ', motivo: 'texto-vacio' },
  { frase: 'ya subió', motivo: 'sin-numero' },
  { frase: 'siguiente', motivo: 'sin-numero' },
  { frase: 'no se oye nada', motivo: 'sin-numero' },
  { frase: 'está muy movido el animal', motivo: 'sin-numero' },
  { frase: 'subieron cuarenta y dos animales', motivo: 'ambiguo' },
  { frase: 'pesa trescientos veinte kilos', motivo: 'ambiguo' },
  { frase: 'van veinte cabezas', motivo: 'ambiguo' },
  { frase: 'perdón, digo', motivo: 'correccion' },
]

describe('lector de aretes dichos', () => {
  it('las frases con arete dan el número dicho, sin completar ni recortar', () => {
    for (const caso of CON_ARETE) {
      const resultado = leerAreteDicho(caso.frase)
      expect(resultado, caso.frase).toMatchObject({ ok: true, arete: caso.arete })
    }
  })

  it('las frases sin número claro no dan arete', () => {
    for (const caso of SIN_ARETE) {
      const resultado = leerAreteDicho(caso.frase)
      expect(resultado.ok, caso.frase).toBe(false)
      if (!resultado.ok) {
        expect(resultado.motivo, caso.frase).toBe(caso.motivo)
      }
    }
  })

  it('trae al menos 40 frases sintéticas', () => {
    expect(CON_ARETE.length + SIN_ARETE.length).toBeGreaterThanOrEqual(40)
  })

  it('«cuatro dos» y «cuarenta y dos» llegan al mismo arete por caminos distintos', () => {
    const porDigitos = leerAreteDicho('cuatro dos')
    const porNumero = leerAreteDicho('cuarenta y dos')

    expect(porDigitos.ok && porDigitos.arete).toBe('42')
    expect(porNumero.ok && porNumero.arete).toBe('42')

    /** El compuesto se oye más claro que los dígitos sueltos. */
    if (porDigitos.ok && porNumero.ok) {
      expect(porNumero.confianza).toBeGreaterThan(porDigitos.confianza)
    }
  })

  it('el cero de adelante se conserva porque el vaquero lo dijo', () => {
    const resultado = leerAreteDicho('el cero cuarenta y dos')
    expect(resultado).toMatchObject({ ok: true, arete: '042' })
  })

  it('no completa dígitos que no se dijeron', () => {
    const resultado = leerAreteDicho('cuarenta y dos')
    if (!resultado.ok) {
      throw new Error(resultado.detalle)
    }
    expect(resultado.arete).not.toBe('042')
    expect(resultado.arete).toHaveLength(2)
  })

  it('«treinta y cero» no es un número compuesto: la «y» no se come un cero', () => {
    /**
     * «treinta y cero» no existe en español. La «y» se queda sin unidad y el
     * número leído es solo el treinta; el cero que sigue es otro número, no una
     * cifra de este. Así una frase mal dicha no pasa por un compuesto bueno.
     */
    const resultado = leerAreteDicho('treinta y cero')
    expect(resultado).toMatchObject({ ok: true, arete: '30', grupos: ['30'] })
  })

  it('una corrección manda sobre lo dicho antes', () => {
    const resultado = leerAreteDicho('arete cuarenta y dos, perdón, arete ochenta')
    expect(resultado).toMatchObject({ ok: true, arete: '80' })
  })

  it('la palabra guía manda sobre un número anterior', () => {
    const resultado = leerAreteDicho('el veinte, el arete treinta y uno')
    expect(resultado).toMatchObject({ ok: true, arete: '31' })
  })

  it('un número de arete grande no pierde dígitos', () => {
    const resultado = leerAreteDicho('arete 123456789012')
    expect(resultado).toMatchObject({ ok: true, arete: '123456789012' })
  })
})

describe('lectura de identidad por voz', () => {
  const INSTANTE = '2026-05-01T16:00:12.000Z'

  it('arma una lectura de fuente voz con su instante y el texto original', () => {
    const resultado = leerIdentidadDeVoz('la pinta del ochenta y siete', INSTANTE)
    if (!resultado.ok) {
      throw new Error(resultado.detalle)
    }

    expect(resultado.lectura).toMatchObject({
      arete: '87',
      fuente: 'voz',
      ocurridoEn: INSTANTE,
      textoOriginal: 'la pinta del ochenta y siete',
    })
    expect(resultado.lectura.confianza).toBeGreaterThan(0.5)
    expect(lecturaDeIdentidadSchema.safeParse(resultado.lectura).success).toBe(true)
  })

  it('la confianza es la menor entre el lector y el transcriptor', () => {
    const resultado = leerIdentidadDeVoz('cuarenta y dos', INSTANTE, {
      confianzaDelTranscriptor: 0.4,
    })
    if (!resultado.ok) {
      throw new Error(resultado.detalle)
    }
    expect(resultado.lectura.confianza).toBe(0.4)
  })

  it('sin arete claro no arma lectura: no inventa un arete', () => {
    const resultado = leerIdentidadDeVoz('ya subió el animal', INSTANTE)
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.motivo).toBe('sin-numero')
    }
  })

  it('una frase que no cabe se rechaza en vez de recortarse', () => {
    const larga = `arete cuarenta y dos ${'y ruido del corral '.repeat(200)}`
    const resultado = leerIdentidadDeVoz(larga, INSTANTE)
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.motivo).toBe('demasiado-largo')
    }
  })
})

describe('la forma de la lectura de identidad', () => {
  const base = {
    arete: '42',
    fuente: 'voz' as const,
    ocurridoEn: '2026-05-01T16:00:00.000Z',
    confianza: 0.9,
    textoOriginal: 'cuarenta y dos',
  }

  it('acepta voz y rfid', () => {
    expect(crearLecturaDeIdentidad(base).fuente).toBe('voz')
    expect(crearLecturaDeIdentidad({ ...base, fuente: 'rfid', arete: '484000000000001' }).fuente).toBe(
      'rfid',
    )
  })

  it('rechaza un arete vacío o con espacios en las orillas', () => {
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, arete: '' }).success).toBe(false)
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, arete: ' 42' }).success).toBe(false)
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, arete: '42 ' }).success).toBe(false)
  })

  it('rechaza una confianza fuera de 0 a 1', () => {
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, confianza: 1.2 }).success).toBe(false)
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, confianza: -0.1 }).success).toBe(false)
  })

  it('rechaza un instante que no es un instante', () => {
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, ocurridoEn: '2026-05-01' }).success).toBe(
      false,
    )
  })

  it('rechaza una fuente que no existe', () => {
    expect(lecturaDeIdentidadSchema.safeParse({ ...base, fuente: 'grito' }).success).toBe(false)
  })
})
