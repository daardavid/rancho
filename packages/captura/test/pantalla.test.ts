import { describe, expect, it } from 'vitest'

import {
  GLIFOS_LEIDOS,
  SEGMENTOS,
  glifoDePatron,
  leerPantalla,
  patronDe,
  segmentosDeGlifo,
  separarEnDosClases,
  validarCalibracion,
} from '../src/pantalla/index'
import { celdasDelTexto, dibujarPantalla, esquinasDePrueba } from './pantalla-de-prueba'

/**
 * El lector de la pantalla de 7 segmentos (R-58).
 *
 * Las imágenes se arman aquí mismo, con el ayudante de prueba, sin importar
 * `apps/simulador`: `packages/captura` no depende del laboratorio. El emulador
 * de verdad (R-57) se usa en su propia prueba, en `apps/simulador`.
 */

const OPCIONES = { ocurridoEn: '2026-05-01T16:00:00.000Z' }

function leer(texto: string, estilo: 'led' | 'lcd' = 'led', opciones: { digitos?: number; ruido?: number } = {}) {
  const digitos = opciones.digitos ?? 6
  const dibujo = dibujarPantalla({
    texto,
    digitos,
    estilo,
    ...(opciones.ruido === undefined ? {} : { ruido: opciones.ruido }),
  })
  return {
    dibujo,
    resultado: leerPantalla(dibujo.imagen, dibujo.calibracion, OPCIONES),
  }
}

describe('el lector lee los números limpios en LED y en LCD', () => {
  it('lee un peso con punto decimal', () => {
    for (const estilo of ['led', 'lcd'] as const) {
      const { resultado } = leer('352.4', estilo)

      expect(resultado.texto, estilo).toBe('352.4')
      expect(resultado.problemas).toEqual([])
      expect(resultado.confianza).toBeGreaterThan(0.8)
      expect(resultado.peso).toMatchObject({
        kilos: '352.400',
        unidadOriginal: 'kg',
        magnitudOriginal: '352.4',
        estable: false,
        calidad: 'observed',
        origen: 'pantalla',
        tipoDePeso: null,
      })
    }
  })

  it('lee un número negativo con dos decimales', () => {
    /** El indicador muestra el número; que un peso negativo no sea anotable es otra cosa. */
    const { resultado } = leer('-12.75', 'lcd')
    expect(resultado.texto).toBe('-12.75')
    expect(resultado.problemas).toEqual(['peso-no-anotable'])
    expect(resultado.peso).toBeNull()
  })

  it('lee la pantalla llena y la de un solo dígito', () => {
    expect(leer('888888').resultado.texto).toBe('888888')
    expect(leer('9', 'lcd', { digitos: 1 }).resultado.texto).toBe('9')
  })

  it('las posiciones apagadas de la izquierda no estorban', () => {
    const { resultado } = leer('7.0')
    expect(resultado.texto).toBe('7.0')
    expect(resultado.digitos.map((digito) => digito.glifo)).toEqual(['vacio', 'vacio', 'vacio', 'vacio', '7', '0'])
    expect(resultado.digitos[4]?.punto).toBe(true)
  })

  it('el peso no se marca estable: eso es de R-59', () => {
    const { resultado } = leer('352.4')
    expect(resultado.peso?.estable).toBe(false)
    expect(resultado.peso?.calidad).toBe('observed')
  })

  it('la lectura completa aguanta el grano del sensor', () => {
    const { resultado } = leer('518.6', 'lcd', { ruido: 25 })
    expect(resultado.texto).toBe('518.6')
    expect(resultado.problemas).toEqual([])
  })
})

describe('el lector no adivina', () => {
  it('un segmento fundido no da otro dígito con confianza alta', () => {
    /**
     * `8` enciende los siete; con el `a` fundido queda `b c d e f g`, que no es
     * ningún dígito de la tabla. Ni el `3` ni el `9` ni el `5` pueden salir con
     * confianza alta de eso.
     */
    const dibujo = dibujarPantalla({
      texto: '8',
      digitos: 1,
      estilo: 'led',
      fundido: { celda: 0, pieza: 'a', intensidad: 1 },
    })
    const resultado = leerPantalla(dibujo.imagen, dibujo.calibracion, OPCIONES)

    expect(resultado.problemas).toContain('digito-desconocido')
    expect(resultado.peso).toBeNull()
    expect(resultado.digitos[0]?.glifo).toBe('desconocido')
    expect(resultado.digitos[0]?.confianza).toBe(0)
  })

  it('un segmento a media luz queda desconocido o con confianza baja, nunca como otro dígito seguro', () => {
    const dibujo = dibujarPantalla({
      texto: '8',
      digitos: 1,
      estilo: 'lcd',
      fundido: { celda: 0, pieza: 'g', intensidad: 0.9 },
    })
    const resultado = leerPantalla(dibujo.imagen, dibujo.calibracion, OPCIONES)

    expect(resultado.peso).toBeNull()
    expect(['digito-desconocido', 'confianza-baja']).toContain(resultado.problemas[0])
  })

  it('una pantalla sin contraste no inventa un número', () => {
    const digitos = 6
    const pixeles = new Uint8Array(400 * 300)
    pixeles.fill(120)
    const calibracion = {
      nombre: 'plana',
      esquinas: [
        { x: 20, y: 60 },
        { x: 380, y: 60 },
        { x: 380, y: 240 },
        { x: 20, y: 240 },
      ] as unknown as Parameters<typeof leerPantalla>[1]['esquinas'],
      digitos,
      estilo: 'led' as const,
      unidad: 'kg' as const,
    }
    const resultado = leerPantalla({ ancho: 400, alto: 300, pixeles }, calibracion, OPCIONES)

    expect(resultado.problemas).toEqual(['sin-contraste'])
    expect(resultado.peso).toBeNull()
  })

  it('si el estilo no concuerda con la foto, no lee al revés', () => {
    /** La foto es de LED y la calibración dice LCD: sin el fondo de la carcasa, sería un `888888`. */
    const dibujo = dibujarPantalla({ texto: '352.4', digitos: 6, estilo: 'led' })
    const resultado = leerPantalla(
      dibujo.imagen,
      { ...dibujo.calibracion, estilo: 'lcd' },
      OPCIONES,
    )

    expect(resultado.problemas).toContain('estilo-al-reves')
    expect(resultado.peso).toBeNull()
  })

  it('sin unidad conocida hay texto pero no hay peso', () => {
    const dibujo = dibujarPantalla({ texto: '352.4', digitos: 6, estilo: 'led' })
    const sinUnidad = { ...dibujo.calibracion }
    delete (sinUnidad as { unidad?: string }).unidad

    const resultado = leerPantalla(dibujo.imagen, sinUnidad, OPCIONES)

    expect(resultado.texto).toBe('352.4')
    expect(resultado.problemas).toEqual(['unidad-desconocida'])
    expect(resultado.peso).toBeNull()
  })

  it('un peso que no es anotable no se entrega', () => {
    const { resultado } = leer('0.000')
    expect(resultado.texto).toBe('0.000')
    expect(resultado.problemas).toContain('peso-no-anotable')
    expect(resultado.peso).toBeNull()
  })

  it('la unidad que manda quien llama gana sobre la de la calibración', () => {
    const dibujo = dibujarPantalla({ texto: '100.0', digitos: 6, estilo: 'led' })
    const resultado = leerPantalla(dibujo.imagen, dibujo.calibracion, {
      ...OPCIONES,
      unidad: 'lb',
    })

    expect(resultado.peso).toMatchObject({ unidadOriginal: 'lb', kilos: '45.359' })
  })
})

describe('el umbral sale de la propia imagen', () => {
  it('la misma pantalla con poca luz se lee igual', () => {
    const claro = leer('352.4')
    /** Un LED de noche: todo el panel mucho más oscuro, sin reflejo. */
    const oscuro = dibujarPantalla({
      texto: '352.4',
      digitos: 6,
      estilo: 'led',
      panel: 4,
      apagado: 8,
      encendido: 70,
    })
    const resultado = leerPantalla(oscuro.imagen, oscuro.calibracion, OPCIONES)

    expect(resultado.texto).toBe('352.4')
    expect(resultado.peso?.kilos).toBe(claro.resultado.peso?.kilos)
  })

  it('la separación de Otsu no se inventa con una imagen plana', () => {
    expect(separarEnDosClases([])).toBeNull()
    expect(separarEnDosClases([90])).toBeNull()
    expect(separarEnDosClases([100, 100, 100, 100])).toBeNull()

    const separacion = separarEnDosClases([10, 12, 220, 224])
    expect(separacion).not.toBeNull()
    expect(separacion?.bajo).toBeCloseTo(11, 0)
    expect(separacion?.alto).toBeCloseTo(222, 0)
    expect(separacion?.umbral).toBeGreaterThan(separacion?.bajo ?? 0)
    expect(separacion?.umbral).toBeLessThan(separacion?.alto ?? 0)
  })
})

describe('la calibración se revisa', () => {
  it('acepta una región recta de seis posiciones', () => {
    const resultado = validarCalibracion({
      nombre: 'mi soporte',
      esquinas: esquinasDePrueba(6),
      digitos: 6,
      estilo: 'led',
      unidad: 'kg',
    })
    expect(resultado.ok).toBe(true)
  })

  it('rechaza una región sin área', () => {
    const resultado = validarCalibracion({
      esquinas: [
        { x: 10, y: 10 },
        { x: 10, y: 10 },
        { x: 10, y: 10 },
        { x: 10, y: 10 },
      ],
      digitos: 6,
      estilo: 'led',
    })
    expect(resultado.ok).toBe(false)
  })

  it('rechaza esquinas cruzadas, que darían la pantalla volteada', () => {
    const resultado = validarCalibracion({
      esquinas: [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
        { x: 100, y: 0 },
        { x: 0, y: 100 },
      ],
      digitos: 6,
      estilo: 'led',
    })
    expect(resultado.ok).toBe(false)
  })

  it('rechaza un estilo que no es led ni lcd y una cantidad de dígitos absurda', () => {
    const estiloMalo = validarCalibracion({
      esquinas: esquinasDePrueba(6),
      digitos: 6,
      estilo: 'amoled',
    })
    expect(estiloMalo.ok).toBe(false)

    const demasiados = validarCalibracion({
      esquinas: esquinasDePrueba(6),
      digitos: 40,
      estilo: 'led',
    })
    expect(demasiados.ok).toBe(false)
  })
})

describe('los patrones de siete segmentos', () => {
  it('cada glifo tiene su patrón y ninguno se repite', () => {
    const patrones = new Map<number, string>()
    for (const glifo of GLIFOS_LEIDOS) {
      if (glifo === 'desconocido') {
        continue
      }
      const patron = patronDe(segmentosDeGlifo(glifo))
      const previo = patrones.get(patron)
      expect(previo, `${glifo} repite el patrón de ${previo ?? ''}`).toBeUndefined()
      patrones.set(patron, glifo)
      expect(glifoDePatron(patron)).toBe(glifo)
    }
  })

  it('un patrón que no es de ningún dígito queda desconocido', () => {
    /** `a` y `b` solos no forman un dígito de verdad. */
    expect(glifoDePatron(patronDe(['a', 'b']))).toBe('desconocido')
    expect(glifoDePatron(patronDe([]))).toBe('vacio')
    expect(glifoDePatron(patronDe(SEGMENTOS))).toBe('8')
  })
})

describe('el texto de la prueba se arma bien', () => {
  it('alinea a la derecha y pone el punto en su posición', () => {
    expect(celdasDelTexto('12.5', 6)).toEqual([
      { glifo: 'vacio', punto: false },
      { glifo: 'vacio', punto: false },
      { glifo: 'vacio', punto: false },
      { glifo: '1', punto: false },
      { glifo: '2', punto: true },
      { glifo: '5', punto: false },
    ])
  })
})
