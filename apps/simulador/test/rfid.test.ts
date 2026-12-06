import { describe, expect, it } from 'vitest'

import { crearLectorDeBaston, leerIdentidadDeRfid, lecturaDeIdentidadSchema } from '@rancho/captura'

import { emularSesion, type FallasDeSesionParciales, type PesajeDeLaVerdad } from '../src/sesion/index'
import {
  DIGITOS_NACIONALES,
  EMULADOR_DE_RFID_POR_OMISION,
  PAIS_DE_MEXICO,
  chipDeAnimal,
  emularRfid,
  identidadesDelBaston,
  lineaDelChip,
} from '../src/rfid/index'

/**
 * El bastón RFID emulado (R-62) contra el lector de `@rancho/captura`.
 *
 * La cadena que se prueba es la de la manga: la sesión de R-59 dice quién subió
 * y cuándo, el bastón escribe el número de quince dígitos y el lector saca el
 * arete. Sin fallas, cada animal con chip tiene que salir una vez y con su
 * número. Con fallas, el bastón nunca dice un chip que no sea de un animal de
 * la sesión: la basura y la lectura perdida no dan arete.
 */

const BASE = '2026-05-01T16:00:00.000Z'

/**
 * Una sesión sintética: todos los animales con chip, que es lo que se necesita
 * para probar el bastón. Los aretes no importan aquí: el chip sale del id.
 */
function pesajesDe(cantidad: number, conChip = true): readonly PesajeDeLaVerdad[] {
  return Array.from({ length: cantidad }, (_, indice) => ({
    animalId: `animal-${String(indice + 1).padStart(3, '0')}`,
    arete: `SINIIGA-sintetico-${String(indice + 1).padStart(9, '0')}`,
    kilos: `${180 + ((indice * 37) % 400)}.${String((indice * 131) % 1000).padStart(3, '0')}`,
    conChip,
  }))
}

/**
 * La sesión de R-59 en su tamaño mínimo: los cuadros se generan chiquitos
 * porque lo que se mide es la línea del bastón, no la pantalla.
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

describe('número de arete electrónico', () => {
  it('son quince dígitos con el país de México y doce nacionales', () => {
    const chip = chipDeAnimal('animal-001')
    expect(chip).toHaveLength(15)
    expect(chip).toMatch(/^\d{15}$/)
    expect(chip.startsWith(PAIS_DE_MEXICO)).toBe(true)
    expect(chip.slice(3)).toHaveLength(DIGITOS_NACIONALES)
  })

  it('el mismo animal da siempre el mismo chip y dos animales no lo comparten', () => {
    expect(chipDeAnimal('animal-007')).toBe(chipDeAnimal('animal-007'))

    const chips = new Set(
      Array.from({ length: 500 }, (_, indice) => chipDeAnimal(`animal-${String(indice)}`)),
    )
    expect(chips.size).toBe(500)
  })

  it('se escribe con o sin el espacio entre país y número', () => {
    const chip = chipDeAnimal('animal-123')
    expect(lineaDelChip(chip, false)).toBe(chip)
    expect(lineaDelChip(chip, true)).toBe(`${PAIS_DE_MEXICO} ${chip.slice(3)}`)
  })

  it('un número que no es de quince dígitos no se escribe', () => {
    expect(() => lineaDelChip('4840001234567890', false)).toThrow()
    expect(() => lineaDelChip('484 000123456789', false)).toThrow()
  })
})

describe('bastón RFID emulado', () => {
  it('con fallas en cero cada animal con chip se lee una vez y con su número', () => {
    const pesajes = pesajesDe(8)
    const sesion = sesionDe(pesajes, { semilla: 5 })
    const rfid = emularRfid(sesion, { semilla: 5 })

    const pasaron = sesion.guion.filter((animal) => animal.subioEn !== null)
    expect(rfid.animalesConChip).toBe(pasaron.length)
    expect(rfid.lecturas).toHaveLength(pasaron.length)

    for (const animal of pasaron) {
      const linea = rfid.guion.find((candidata) => candidata.animalId === animal.animalId)
      if (linea === undefined) {
        throw new Error(`Falta la línea de ${animal.animalId}`)
      }

      const esperado = chipDeAnimal(animal.animalId)
      expect(linea.chipDeLaVerdad).toBe(esperado)
      expect(linea.chipLeido).toBe(esperado)
      expect(linea.fallas).toEqual([])
      expect(linea.lecturas).toBe(1)

      const escrita = rfid.lecturas.find(
        (lectura) => lectura.ocurridoEn === linea.leidoEn,
      )
      expect(escrita, animal.animalId).toBeDefined()

      const leido = leerIdentidadDeRfid(escrita?.texto ?? '', linea.leidoEn ?? '')
      expect(leido.ok && leido.lectura.arete).toBe(esperado)
      expect(leido.ok && leido.lectura.fuente).toBe('rfid')
    }
  })

  it('cada línea del bastón se convierte en una identidad de fuente rfid', () => {
    const sesion = sesionDe(pesajesDe(5), { semilla: 3 })
    const rfid = emularRfid(sesion, { semilla: 3 })

    const lector = crearLectorDeBaston()
    const resultados = rfid.lecturas.flatMap((lectura) =>
      lector.empujar(lectura.texto, lectura.ocurridoEn),
    )
    lector.terminar()

    expect(resultados).toHaveLength(rfid.lecturas.length)
    for (const resultado of resultados) {
      expect(resultado.ok).toBe(true)
      if (resultado.ok) {
        expect(resultado.lectura.fuente).toBe('rfid')
        expect(lecturaDeIdentidadSchema.safeParse(resultado.lectura).success).toBe(true)
        expect(resultado.lectura.textoOriginal.length).toBeGreaterThan(0)
      }
    }

    /** La confianza del bastón llega hasta la lectura cuando el lector la recibe. */
    const primera = rfid.lecturas[0]
    expect(primera).toBeDefined()
    if (primera !== undefined) {
      const conConfianza = leerIdentidadDeRfid(primera.texto, primera.ocurridoEn, {
        confianzaDelBaston: primera.confianza,
      })
      expect(conConfianza.ok && conConfianza.lectura.confianza).toBe(
        EMULADOR_DE_RFID_POR_OMISION.confianzaDelBaston,
      )
    }
  })

  it('la misma semilla y la misma sesión dan las mismas lecturas', () => {
    const sesion = sesionDe(pesajesDe(10), { semilla: 11 })
    const primera = emularRfid(sesion, {
      semilla: 11,
      fallas: { lecturaPerdida: 0.2, lecturaDoble: 0.2 },
    })
    const segunda = emularRfid(sesion, {
      semilla: 11,
      fallas: { lecturaPerdida: 0.2, lecturaDoble: 0.2 },
    })

    expect(segunda.lecturas).toEqual(primera.lecturas)
    expect(segunda.guion).toEqual(primera.guion)
  })

  it('la lectura cae antes de que el animal suba a la báscula', () => {
    const sesion = sesionDe(pesajesDe(8), { semilla: 13, inicio: BASE })
    const rfid = emularRfid(sesion, { semilla: 13 })

    const tolerancia =
      EMULADOR_DE_RFID_POR_OMISION.adelantoDeLecturaMs +
      EMULADOR_DE_RFID_POR_OMISION.temblorDeLecturaMs

    for (const linea of rfid.guion) {
      if (linea.leidoEn === null || linea.subioEn === null) {
        continue
      }
      const leidoEn = Date.parse(linea.leidoEn)
      const subioEn = Date.parse(linea.subioEn)
      expect(leidoEn).toBeLessThanOrEqual(subioEn)
      expect(subioEn - leidoEn).toBeLessThanOrEqual(tolerancia)
    }
  })

  it('la lectura nunca cae antes del arranque de la sesión', () => {
    const sesion = sesionDe(pesajesDe(12), { semilla: 17, inicio: BASE })
    const rfid = emularRfid(sesion, { semilla: 17, adelantoDeLecturaMs: 5000, temblorDeLecturaMs: 0 })

    const inicio = Date.parse(sesion.inicio)
    for (const lectura of rfid.lecturas) {
      expect(Date.parse(lectura.ocurridoEn)).toBeGreaterThanOrEqual(inicio)
    }
  })

  it('el animal sin chip no deja línea y no es falla del aparato', () => {
    const pesajes: readonly PesajeDeLaVerdad[] = [
      { animalId: 'animal-1', arete: 'SINIIGA-sintetico-000000001', kilos: '240.000', conChip: true },
      { animalId: 'animal-2', arete: 'SINIIGA-sintetico-000000002', kilos: '260.000', conChip: false },
      { animalId: 'animal-3', arete: 'SINIIGA-sintetico-000000003', kilos: '280.000' },
    ]
    const sesion = sesionDe(pesajes, { semilla: 2 })
    const rfid = emularRfid(sesion, { semilla: 2 })

    const sinChip = rfid.guion.find((linea) => linea.animalId === 'animal-2')
    expect(sinChip?.fallas).toEqual(['sin-chip'])
    expect(sinChip?.chipDeLaVerdad).toBeNull()
    expect(sinChip?.chipLeido).toBeNull()
    expect(sinChip?.leidoEn).toBeNull()

    /** Sin `conChip` en la verdad tampoco se supone que tenga chip. */
    const sinDato = rfid.guion.find((linea) => linea.animalId === 'animal-3')
    expect(sinDato?.fallas).toEqual(['sin-chip'])

    expect(rfid.animalesConChip).toBe(1)
    expect(rfid.lecturas).toHaveLength(1)
  })

  it('la lectura perdida no deja línea: el lector no puede inventarla', () => {
    const sesion = sesionDe(pesajesDe(20), { semilla: 19 })
    const rfid = emularRfid(sesion, { semilla: 19, fallas: { lecturaPerdida: 0.3 } })

    const perdidos = rfid.guion.filter((linea) => linea.fallas.includes('lectura-perdida'))
    expect(perdidos.length).toBeGreaterThan(0)

    for (const linea of perdidos) {
      expect(linea.leidoEn).toBeNull()
      expect(linea.chipLeido).toBeNull()
      expect(linea.lecturas).toBe(0)
    }

    expect(rfid.lecturas).toHaveLength(rfid.guion.filter((linea) => linea.lecturas > 0).length)
  })

  it('la lectura doble deja dos líneas con el mismo número', () => {
    const sesion = sesionDe(pesajesDe(20), { semilla: 23 })
    const rfid = emularRfid(sesion, { semilla: 23, fallas: { lecturaDoble: 0.3 } })

    const dobles = rfid.guion.filter((linea) => linea.fallas.includes('lectura-doble'))
    expect(dobles.length).toBeGreaterThan(0)

    for (const linea of dobles) {
      expect(linea.lecturas).toBe(2)
      const iguales = rfid.lecturas.filter(
        (lectura) => leerIdentidadDeRfid(lectura.texto, lectura.ocurridoEn).ok,
      )
      expect(iguales.length).toBeGreaterThanOrEqual(2)

      const delMismoChip = rfid.lecturas.filter((lectura) => {
        const leido = leerIdentidadDeRfid(lectura.texto, lectura.ocurridoEn)
        return leido.ok && leido.lectura.arete === linea.chipLeido
      })
      expect(delMismoChip.length).toBe(2)
    }
  })

  it('la lectura del vecino dice el chip de otro animal de la sesión, nunca uno inventado', () => {
    const sesion = sesionDe(pesajesDe(20), { semilla: 29 })
    const rfid = emularRfid(sesion, { semilla: 29, fallas: { lecturaDelVecino: 0.4 } })

    const delVecino = rfid.guion.filter((linea) => linea.fallas.includes('lectura-del-vecino'))
    expect(delVecino.length).toBeGreaterThan(0)

    const chipsDeLaSesion = new Set(
      sesion.guion
        .filter((animal) => animal.subioEn !== null && animal.consumidoPor === null)
        .map((animal) => chipDeAnimal(animal.animalId)),
    )

    for (const linea of delVecino) {
      expect(linea.chipLeido).not.toBe(linea.chipDeLaVerdad)
      expect(linea.chipLeido).not.toBeNull()
      expect(chipsDeLaSesion.has(linea.chipLeido ?? '')).toBe(true)
    }
  })

  it('el bastón sin batería deja de leer de un animal en adelante y no revive', () => {
    const sesion = sesionDe(pesajesDe(20), { semilla: 31 })
    const rfid = emularRfid(sesion, { semilla: 31, fallas: { bastonSinBateria: 0.1 } })

    const apagados = rfid.guion.filter((linea) => linea.fallas.includes('baston-sin-bateria'))
    expect(apagados.length).toBeGreaterThan(0)

    /** El apagón es una cola: ningún animal leído queda después del primero apagado. */
    const indiceDelPrimerApagon = rfid.guion.findIndex((linea) =>
      linea.fallas.includes('baston-sin-bateria'),
    )
    expect(indiceDelPrimerApagon).toBeGreaterThanOrEqual(0)

    for (const linea of rfid.guion.slice(indiceDelPrimerApagon)) {
      if (linea.subioEn === null || linea.chipDeLaVerdad === null) {
        continue
      }
      expect(linea.fallas).toContain('baston-sin-bateria')
      expect(linea.leidoEn).toBeNull()
    }
  })

  it('el bastón escribe con y sin el espacio y el lector entiende los dos', () => {
    const sesion = sesionDe(pesajesDe(30), { semilla: 37 })
    const rfid = emularRfid(sesion, { semilla: 37, conEspacioEntrePaisYNumero: 0.5 })

    expect(rfid.lecturasConEspacio).toBeGreaterThan(0)
    expect(rfid.lecturasConEspacio).toBeLessThan(rfid.lecturas.length)

    const conEspacio = rfid.lecturas.filter((lectura) => lectura.texto.includes(' '))
    const sinEspacio = rfid.lecturas.filter((lectura) => !lectura.texto.includes(' '))
    expect(conEspacio.length).toBeGreaterThan(0)
    expect(sinEspacio.length).toBeGreaterThan(0)

    for (const lectura of rfid.lecturas) {
      const leido = leerIdentidadDeRfid(lectura.texto, lectura.ocurridoEn)
      expect(leido.ok, lectura.texto).toBe(true)
      if (leido.ok) {
        expect(leido.lectura.arete).toHaveLength(15)
        expect(leido.lectura.textoOriginal).not.toMatch(/\s$/)
      }
    }
  })

  it('un animal que no pasó por la báscula no tiene chip que leer', () => {
    const sesion = sesionDe(pesajesDe(10), {
      semilla: 41,
      fallas: { dosAnimales: 0.5 },
    })
    const rfid = emularRfid(sesion, { semilla: 41 })

    const noPasaron = sesion.guion.filter((animal) => animal.consumidoPor !== null)
    expect(noPasaron.length).toBeGreaterThan(0)

    for (const animal of noPasaron) {
      const linea = rfid.guion.find((candidata) => candidata.animalId === animal.animalId)
      expect(linea?.leidoEn).toBeNull()
      expect(linea?.fallas).toContain('no-paso')
    }
  })

  it('las tasas que no se piden quedan en cero y no agregan fallas', () => {
    const sesion = sesionDe(pesajesDe(10), { semilla: 43 })
    const rfid = emularRfid(sesion, { semilla: 43 })

    expect(rfid.fallas).toEqual({
      lecturaPerdida: 0,
      lecturaDoble: 0,
      lecturaDelVecino: 0,
      bastonSinBateria: 0,
    })
    for (const linea of rfid.guion) {
      expect(linea.fallas).toEqual([])
    }
  })

  it('rechaza tasas fuera de 0 a 1 y una semilla inválida', () => {
    const sesion = sesionDe(pesajesDe(2), { semilla: 1 })

    expect(() => emularRfid(sesion, { fallas: { lecturaPerdida: 1.5 } })).toThrow()
    expect(() => emularRfid(sesion, { semilla: -1 })).toThrow()
    expect(() => emularRfid(sesion, { conEspacioEntrePaisYNumero: 2 })).toThrow()
    expect(() => emularRfid(sesion, { confianzaDelBaston: -0.1 })).toThrow()
  })

  it('las identidades del bastón llevan la confianza del aparato y la fuente rfid', () => {
    const sesion = sesionDe(pesajesDe(6), { semilla: 53 })
    const rfid = emularRfid(sesion, { semilla: 53, fallas: { lecturaPerdida: 0.2 } })

    const identidades = identidadesDelBaston(rfid)
    expect(identidades).toHaveLength(rfid.lecturas.length)

    for (const identidad of identidades) {
      expect(identidad.fuente).toBe('rfid')
      expect(identidad.confianza).toBe(EMULADOR_DE_RFID_POR_OMISION.confianzaDelBaston)
      expect(lecturaDeIdentidadSchema.safeParse(identidad).success).toBe(true)
    }

    /** Las que el lector rechaza no se convierten en identidad. */
    const basura = identidadesDelBaston({
      ...rfid,
      lecturas: [{ ocurridoEn: BASE, texto: 'hola\r\n', confianza: 1 }],
    })
    expect(basura).toEqual([])
  })

  it('las lecturas viven entre el inicio y el fin de la sesión', () => {
    const sesion = sesionDe(pesajesDe(6), { semilla: 47, inicio: BASE })
    const rfid = emularRfid(sesion, { semilla: 47 })

    const inicio = Date.parse(sesion.inicio)
    const fin = Date.parse(sesion.fin)
    for (const lectura of rfid.lecturas) {
      const ms = Date.parse(lectura.ocurridoEn)
      expect(ms).toBeGreaterThanOrEqual(inicio)
      expect(ms).toBeLessThanOrEqual(fin)
    }
  })
})
