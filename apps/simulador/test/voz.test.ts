import { describe, expect, it } from 'vitest'

import { leerAreteDicho, leerIdentidadDeVoz } from '@rancho/captura'

import { emularSesion, type FallasDeSesionParciales, type PesajeDeLaVerdad } from '../src/sesion/index'
import {
  EMULADOR_DE_TRANSCRIPCION_POR_OMISION,
  TEXTO_SIN_NUMERO,
  digitosDelArete,
  emularTranscripcion,
} from '../src/voz/index'
import { digitoPorDigito, enPalabras } from '../src/voz/palabras'

/**
 * El emulador de transcripción de R-60 contra el lector de `@rancho/captura`.
 *
 * La cadena que se prueba es la de la corrida de campo: la sesión de R-59 dice
 * quién subió y cuándo, el transcriptor escribe lo que el vaquero dijo y el
 * lector saca el arete. Sin fallas, cada arete tiene que salir correcto en la
 * hora correcta. Con fallas, el lector nunca debe dar un arete que no se dijo
 * como si fuera el que se dijo: el emparejador de R-61 marca lo demás.
 */

const BASE = '2026-05-01T16:00:00.000Z'

/** Una sesión sintética: aretes de dígitos limpios, como los dice un vaquero. */
function pesajesDe(cantidad: number): readonly PesajeDeLaVerdad[] {
  return Array.from({ length: cantidad }, (_, indice) => ({
    animalId: `animal-${String(indice + 1).padStart(3, '0')}`,
    arete: `SINIIGA-sintetico-${String(indice + 1).padStart(9, '0')}`,
    kilos: `${180 + ((indice * 37) % 400)}.${String((indice * 131) % 1000).padStart(3, '0')}`,
  }))
}

/**
 * La sesión de R-59 en su tamaño mínimo.
 *
 * Este archivo prueba la transcripción, no la pantalla: los cuadros se generan
 * chiquitos (64 × 64) para que la sesión salga rápido y lo que se mida sea la
 * línea del transcriptor. El guion —quién subió y cuándo— es el mismo.
 */
function sesionDe(
  pesajes: readonly PesajeDeLaVerdad[],
  opciones: {
    readonly semilla: number
    readonly fallas?: FallasDeSesionParciales
    readonly inicio?: string
  },
): ReturnType<typeof emularSesion> {
  return emularSesion(pesajes, {
    intervaloDeCuadroMs: 1000,
    ancho: 64,
    alto: 64,
    ...opciones,
  })
}

describe('palabras de un arete', () => {
  it('dice los dígitos uno por uno', () => {
    expect(digitoPorDigito('042')).toEqual(['cero', 'cuatro', 'dos'])
  })

  it('dice números compuestos en español', () => {
    expect(enPalabras(7)).toBe('siete')
    expect(enPalabras(16)).toBe('dieciséis')
    expect(enPalabras(22)).toBe('veintidós')
    expect(enPalabras(42)).toBe('cuarenta y dos')
    expect(enPalabras(87)).toBe('ochenta y siete')
    expect(enPalabras(100)).toBe('cien')
    expect(enPalabras(120)).toBe('ciento veinte')
    expect(enPalabras(365)).toBe('trescientos sesenta y cinco')
  })

  it('una decena redonda no lleva «y cero»', () => {
    expect(enPalabras(30)).toBe('treinta')
    expect(enPalabras(90)).toBe('noventa')
    expect(enPalabras(140)).toBe('ciento cuarenta')
  })

  it('el lector entiende lo que el emulador dice, del 0 al 99', () => {
    for (let numero = 0; numero <= 99; numero += 1) {
      const dicho = enPalabras(numero)
      const resultado = leerAreteDicho(dicho)
      expect(resultado, dicho).toMatchObject({ ok: true, arete: String(numero) })
    }
  })
})

describe('emulador de transcripción', () => {
  it('con fallas en cero produce cada arete correcto a la hora correcta', () => {
    const pesajes = pesajesDe(5)
    const sesion = sesionDe(pesajes, { semilla: 7 })
    const transcripcion = emularTranscripcion(sesion, {
      semilla: 7,
      fallas: {
        digitoMalOido: 0,
        areteOmitido: 0,
        dichoTarde: 0,
        ruidoDeFondo: 0,
        areteRepetido: 0,
      },
    })

    const conSubida = sesion.guion.filter((animal) => animal.subioEn !== null)
    expect(transcripcion.lecturas).toHaveLength(conSubida.length)

    for (const linea of transcripcion.guion) {
      if (linea.subioEn === null) {
        continue
      }

      /** La línea existe y lleva los dígitos del arete tal como se dijeron. */
      expect(linea.fallas).toEqual([])
      expect(linea.areteDicho).not.toBeNull()
      expect(linea.dichoEn).not.toBeNull()

      const lectura = transcripcion.lecturas.find(
        (candidata) => candidata.ocurridoEn === linea.dichoEn,
      )
      expect(lectura, linea.animalId).toBeDefined()

      const leido = leerAreteDicho(lectura?.texto ?? '')
      expect(leido, linea.animalId).toMatchObject({ ok: true, arete: linea.areteDicho })

      /** El arete leído son los dígitos del arete de la verdad. */
      expect(linea.areteDicho).toBe(digitosDelArete(linea.areteDeLaVerdad))

      /**
       * La hora correcta: la lectura cae después de que el animal subió y antes
       * de que subiera el siguiente, dentro del desfase del emulador.
       */
      const dichoEn = Date.parse(linea.dichoEn ?? '')
      const subioEn = Date.parse(linea.subioEn)
      expect(dichoEn).toBeGreaterThanOrEqual(subioEn)
      expect(dichoEn - subioEn).toBeLessThanOrEqual(
        EMULADOR_DE_TRANSCRIPCION_POR_OMISION.desfaseDichoMs +
          EMULADOR_DE_TRANSCRIPCION_POR_OMISION.temblorDichoMs,
      )
    }
  })

  it('cada lectura se convierte en una identidad de fuente voz con su arete', () => {
    const sesion = sesionDe(pesajesDe(4), { semilla: 3 })
    const transcripcion = emularTranscripcion(sesion, { semilla: 3 })

    for (const lectura of transcripcion.lecturas) {
      const identidad = leerIdentidadDeVoz(lectura.texto, lectura.ocurridoEn, {
        confianzaDelTranscriptor: lectura.confianza,
      })
      expect(identidad.ok, lectura.texto).toBe(true)
      if (identidad.ok) {
        expect(identidad.lectura.fuente).toBe('voz')
        expect(identidad.lectura.textoOriginal).toBe(lectura.texto)
        expect(identidad.lectura.confianza).toBeLessThanOrEqual(lectura.confianza)
      }
    }
  })

  it('la misma semilla y la misma sesión dan la misma transcripción', () => {
    const sesion = sesionDe(pesajesDe(6), { semilla: 11 })
    const primera = emularTranscripcion(sesion, { semilla: 11, fallas: { ruidoDeFondo: 0.4 } })
    const segunda = emularTranscripcion(sesion, { semilla: 11, fallas: { ruidoDeFondo: 0.4 } })

    expect(segunda.lecturas).toEqual(primera.lecturas)
    expect(segunda.guion).toEqual(primera.guion)
  })

  it('el arete omitido no deja línea: el lector no puede inventarlo', () => {
    const sesion = sesionDe(pesajesDe(10), { semilla: 5 })
    const transcripcion = emularTranscripcion(sesion, {
      semilla: 5,
      fallas: { areteOmitido: 0.3 },
    })

    const omitidos = transcripcion.guion.filter((linea) =>
      linea.fallas.includes('arete-omitido'),
    )
    expect(omitidos.length).toBeGreaterThan(0)

    for (const linea of omitidos) {
      expect(linea.dichoEn).toBeNull()
      expect(linea.areteDicho).toBeNull()
      expect(
        transcripcion.lecturas.some((lectura) => lectura.ocurridoEn === linea.dichoEn),
      ).toBe(false)
    }
  })

  it('el arete repetido deja dos líneas con el mismo número', () => {
    const sesion = sesionDe(pesajesDe(10), { semilla: 9 })
    const transcripcion = emularTranscripcion(sesion, {
      semilla: 9,
      fallas: { areteRepetido: 0.3 },
    })

    const repetidos = transcripcion.guion.filter((linea) =>
      linea.fallas.includes('arete-repetido'),
    )
    expect(repetidos.length).toBeGreaterThan(0)

    for (const linea of repetidos) {
      expect(linea.lecturas).toBe(2)
      const iguales = transcripcion.lecturas.filter((lectura) => {
        const leido = leerAreteDicho(lectura.texto)
        return leido.ok && leido.arete === linea.areteDicho
      })
      expect(iguales.length).toBe(2)
    }
  })

  it('el arete dicho tarde cae después de la subida del siguiente', () => {
    const sesion = sesionDe(pesajesDe(24), { semilla: 13 })
    const transcripcion = emularTranscripcion(sesion, {
      semilla: 13,
      fallas: { dichoTarde: 0.3 },
    })

    const tardios = transcripcion.guion.filter((linea) => linea.fallas.includes('dicho-tarde'))
    expect(tardios.length).toBeGreaterThan(0)

    for (const linea of tardios) {
      const indice = transcripcion.guion.findIndex(
        (candidata) => candidata.animalId === linea.animalId,
      )
      const siguiente = transcripcion.guion[indice + 1]
      expect(siguiente?.subioEn).not.toBeNull()
      expect(Date.parse(linea.dichoEn ?? '')).toBeGreaterThan(
        Date.parse(siguiente?.subioEn ?? ''),
      )
    }
  })

  it('el dígito mal oído cambia el número, nunca lo deja igual', () => {
    const sesion = sesionDe(pesajesDe(20), { semilla: 17 })
    const transcripcion = emularTranscripcion(sesion, {
      semilla: 17,
      fallas: { digitoMalOido: 0.3 },
    })

    const malOidos = transcripcion.guion.filter((linea) =>
      linea.fallas.includes('digito-mal-oido'),
    )
    expect(malOidos.length).toBeGreaterThan(0)

    for (const linea of malOidos) {
      expect(linea.areteDicho).not.toBe(digitosDelArete(linea.areteDeLaVerdad))
      expect(linea.areteDicho).toHaveLength(digitosDelArete(linea.areteDeLaVerdad)?.length ?? 0)
    }
  })

  it('el ruido de fondo rodea el arete sin romperlo', () => {
    const sesion = sesionDe(pesajesDe(20), { semilla: 19 })
    const conRuido = emularTranscripcion(sesion, {
      semilla: 19,
      fallas: { ruidoDeFondo: 0.4 },
    })
    const sinRuido = emularTranscripcion(sesion, { semilla: 19 })

    const conRuidoEnElGuion = conRuido.guion.filter((linea) =>
      linea.fallas.includes('ruido-de-fondo'),
    )
    expect(conRuidoEnElGuion.length).toBeGreaterThan(0)

    /**
     * La misma frase con el ruido alrededor tiene que dar el mismo arete que
     * sin ruido: el relleno no cambia el número.
     */
    for (const linea of conRuidoEnElGuion) {
      const lectura = sinRuido.lecturas.find(
        (candidata) => candidata.ocurridoEn === linea.dichoEn,
      )
      if (lectura === undefined) {
        continue
      }
      const limpio = leerAreteDicho(lectura.texto)
      expect(limpio.ok && limpio.arete).toBe(linea.areteDicho)
      if (linea.areteDicho !== null) {
        const ruidoso = leerAreteDicho(
          conRuido.lecturas.find((candidata) => candidata.ocurridoEn === linea.dichoEn)?.texto ?? '',
        )
        expect(ruidoso.ok && ruidoso.arete).toBe(linea.areteDicho)
      }
    }
  })

  it('un arete sin dígitos deja una línea que el lector rechaza', () => {
    const pesajes: readonly PesajeDeLaVerdad[] = [
      { animalId: 'animal-1', arete: 'pinta-roja', kilos: '240.000' },
      { animalId: 'animal-2', arete: 'SINIIGA-sintetico-000000002', kilos: '260.000' },
    ]
    const sesion = sesionDe(pesajes, { semilla: 2 })
    const transcripcion = emularTranscripcion(sesion, { semilla: 2 })

    const sinNumero = transcripcion.guion.find((linea) => linea.areteDeLaVerdad === 'pinta-roja')
    expect(sinNumero?.fallas).toContain('arete-sin-numero')

    const lectura = transcripcion.lecturas.find(
      (candidata) => candidata.texto === TEXTO_SIN_NUMERO,
    )
    expect(lectura).toBeDefined()
    expect(leerAreteDicho(lectura?.texto ?? '').ok).toBe(false)
  })

  it('un animal que no pasó por la báscula no tiene arete que decir', () => {
    const sesion = sesionDe(pesajesDe(8), {
      semilla: 23,
      fallas: { dosAnimales: 0.5 },
    })
    const transcripcion = emularTranscripcion(sesion, { semilla: 23 })

    const noPasaron = sesion.guion.filter((animal) => animal.consumidoPor !== null)
    expect(noPasaron.length).toBeGreaterThan(0)

    for (const animal of noPasaron) {
      const linea = transcripcion.guion.find((candidata) => candidata.animalId === animal.animalId)
      expect(linea?.dichoEn).toBeNull()
      expect(linea?.fallas).toContain('no-paso')
    }
  })

  it('también se puede decir como número compuesto y el lector lo entiende', () => {
    const pesajes: readonly PesajeDeLaVerdad[] = [
      { animalId: 'animal-1', arete: '42', kilos: '240.000' },
      { animalId: 'animal-2', arete: '87', kilos: '260.000' },
      { animalId: 'animal-3', arete: '042', kilos: '280.000' },
    ]
    const sesion = sesionDe(pesajes, { semilla: 3 })
    const transcripcion = emularTranscripcion(sesion, { semilla: 3, dichoEnNumero: 1 })

    expect(transcripcion.dichasEnNumero).toBeGreaterThan(0)

    /** «cuarenta y dos» se entiende, pero «cero cuarenta y dos» sigue siendo 042. */
    for (const linea of transcripcion.guion) {
      const lectura = transcripcion.lecturas.find(
        (candidata) => candidata.ocurridoEn === linea.dichoEn,
      )
      const leido = leerAreteDicho(lectura?.texto ?? '')
      expect(leido.ok && leido.arete, lectura?.texto).toBe(linea.areteDicho)
    }

    const cero = transcripcion.guion.find((linea) => linea.areteDeLaVerdad === '042')
    const textoDelCero = transcripcion.lecturas.find(
      (candidata) => candidata.ocurridoEn === cero?.dichoEn,
    )
    /** Un arete con cero de adelante nunca se dice compuesto: perdería el cero. */
    expect(textoDelCero?.texto).not.toContain('cuarenta')
    expect(cero?.areteDicho).toBe('042')
  })

  it('las tasas que no se piden quedan en cero y no agregan fallas', () => {
    const sesion = sesionDe(pesajesDe(12), { semilla: 29 })
    const transcripcion = emularTranscripcion(sesion, { semilla: 29 })

    expect(transcripcion.fallas).toEqual({
      digitoMalOido: 0,
      areteOmitido: 0,
      dichoTarde: 0,
      ruidoDeFondo: 0,
      areteRepetido: 0,
    })
    for (const linea of transcripcion.guion) {
      expect(linea.fallas).toEqual([])
    }
  })

  it('rechaza tasas fuera de 0 a 1 y una semilla inválida', () => {
    const sesion = sesionDe(pesajesDe(2), { semilla: 1 })

    expect(() => emularTranscripcion(sesion, { fallas: { digitoMalOido: 1.5 } })).toThrow()
    expect(() => emularTranscripcion(sesion, { semilla: -1 })).toThrow()
    expect(() => emularTranscripcion(sesion, { dichoEnNumero: 2 })).toThrow()
  })

  it('la transcripción vive entre el inicio y el fin de la sesión', () => {
    const sesion = sesionDe(pesajesDe(6), {
      semilla: 31,
      inicio: BASE,
    })
    const transcripcion = emularTranscripcion(sesion, { semilla: 31 })

    const inicio = Date.parse(sesion.inicio)
    const fin = Date.parse(sesion.fin)
    for (const lectura of transcripcion.lecturas) {
      const ms = Date.parse(lectura.ocurridoEn)
      expect(ms).toBeGreaterThanOrEqual(inicio)
      expect(ms).toBeLessThanOrEqual(fin)
    }
  })
})
