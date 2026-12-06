import { describe, expect, it } from 'vitest'

import { formatearGramosATexto, kilosTextoSchema, normalizarAKilos } from '../src/kilos'

describe('peso leído a kilos', () => {
  it('deja tres decimales aunque el aparato mande uno', () => {
    expect(normalizarAKilos('351.5', 'kg')).toEqual({ ok: true, kilos: '351.500' })
  })

  it('lee un peso entero', () => {
    expect(normalizarAKilos('351', 'kg')).toEqual({ ok: true, kilos: '351.000' })
  })

  it('no pierde el tercer decimal', () => {
    expect(normalizarAKilos('351.507', 'kg')).toEqual({ ok: true, kilos: '351.507' })
  })

  it('redondea el cuarto decimal a la mitad hacia arriba', () => {
    expect(normalizarAKilos('351.5074', 'kg')).toEqual({ ok: true, kilos: '351.507' })
    expect(normalizarAKilos('351.5075', 'kg')).toEqual({ ok: true, kilos: '351.508' })
  })

  it('convierte libras con el factor exacto', () => {
    // 1 lb = 0.45359237 kg
    expect(normalizarAKilos('1', 'lb')).toEqual({ ok: true, kilos: '0.454' })
    expect(normalizarAKilos('100', 'lb')).toEqual({ ok: true, kilos: '45.359' })
    // 1000 lb = 453.59237 kg
    expect(normalizarAKilos('1000', 'lb')).toEqual({ ok: true, kilos: '453.592' })
  })

  it('redondea el medio gramo hacia arriba', () => {
    // 0.0005 kg es medio gramo exacto: sube a un gramo.
    expect(normalizarAKilos('0.0005', 'kg')).toEqual({ ok: true, kilos: '0.001' })
    // 0.0004 kg es menos de medio gramo: no llega a gramo y no es un peso.
    expect(normalizarAKilos('0.0004', 'kg')).toMatchObject({ ok: false, motivo: 'no-positiva' })
  })

  it('redondea la libra al gramo más cercano', () => {
    // 0.010 lb = 4.5359237 g, que es 5 g.
    expect(normalizarAKilos('0.010', 'lb')).toEqual({ ok: true, kilos: '0.005' })
    // 0.003 lb = 1.36077711 g, que es 1 g.
    expect(normalizarAKilos('0.003', 'lb')).toEqual({ ok: true, kilos: '0.001' })
  })

  it('acepta espacios alrededor pero no adentro', () => {
    expect(normalizarAKilos('  351.5  ', 'kg')).toEqual({ ok: true, kilos: '351.500' })
    expect(normalizarAKilos('3 51.5', 'kg').ok).toBe(false)
  })

  it('rechaza el cero y lo negativo, que es una báscula sin tarar', () => {
    expect(normalizarAKilos('0', 'kg')).toMatchObject({ ok: false, motivo: 'no-positiva' })
    expect(normalizarAKilos('0.000', 'kg')).toMatchObject({ ok: false, motivo: 'no-positiva' })
    expect(normalizarAKilos('-351.5', 'kg')).toMatchObject({ ok: false, motivo: 'no-positiva' })
    expect(normalizarAKilos('-0.001', 'lb')).toMatchObject({ ok: false, motivo: 'no-positiva' })
  })

  it('rechaza el texto que no es una magnitud', () => {
    for (const texto of ['', '   ', '351,5', '3.5e2', '351.', '.5', 'abc', '351.5kg', '+']) {
      expect(normalizarAKilos(texto, 'kg'), texto).toMatchObject({
        ok: false,
        motivo: 'texto-invalido',
      })
    }
  })

  it('rechaza lo que no cabe en numeric(12,3)', () => {
    // 999 999 999.999 es el máximo; un kilo más ya no cabe.
    expect(normalizarAKilos('999999999.999', 'kg')).toEqual({ ok: true, kilos: '999999999.999' })
    expect(normalizarAKilos('1000000000', 'kg')).toMatchObject({
      ok: false,
      motivo: 'fuera-de-rango',
    })
  })

  it('dice el motivo con el texto que recibió, acotado', () => {
    const resultado = normalizarAKilos('x'.repeat(200), 'kg')
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.detalle).toContain('no es un número')
      expect(resultado.detalle).toContain('…')
      expect(resultado.detalle).not.toContain('x'.repeat(61))
    }
  })

  it('formatea gramos con tres decimales', () => {
    expect(formatearGramosATexto(351500n)).toBe('351.500')
    expect(formatearGramosATexto(351n)).toBe('0.351')
    expect(formatearGramosATexto(1000n)).toBe('1.000')
    expect(() => formatearGramosATexto(0n)).toThrow(RangeError)
  })
})

describe('kilosTextoSchema', () => {
  it('acepta un peso ya anotado con tres decimales', () => {
    expect(kilosTextoSchema.safeParse('351.500').success).toBe(true)
    expect(kilosTextoSchema.safeParse('0.001').success).toBe(true)
  })

  it('rechaza un peso sin tres decimales y lo dice', () => {
    const resultado = kilosTextoSchema.safeParse('351.5')
    expect(resultado.success).toBe(false)
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toContain('tres decimales')
    }
  })

  it('rechaza el cero aunque traiga tres decimales', () => {
    const resultado = kilosTextoSchema.safeParse('0.000')
    expect(resultado.success).toBe(false)
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toContain('mayor que cero')
    }
  })
})
