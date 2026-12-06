import { describe, expect, it } from 'vitest'

import { cuentasDeLaCorrida, medirCorrida } from '../src/sesion/corrida/medicion'
import { veredictoDeIdentidad } from '../src/sesion/corrida/corrida'
import { tasasDelNivel } from '../src/sesion/corrida/seccion'
import type { ResultadoDeCorrida } from '../src/sesion/corrida/tipos'

/**
 * La corrida completa de una sesión de pesaje por video con voz (R-64).
 *
 * La corrida chica recorta la sesión a unos pocos animales al día y usa la foto
 * de la cámara más chica: leer cuadros cuesta y la sesión completa tardaría
 * minutos. El recorte no cambia la verdad de ningún animal —solo se dejan de
 * pesar algunos— y la medición es la misma que la de la corrida completa, que
 * corre `npm run sim:sesion`.
 *
 * Todo dato es sintético. Ningún arete, peso ni animal es del rancho real.
 */

const CHICA = {
  maximoDeDias: 1,
  maximoDeAnimalesPorDia: 6,
  ancho: 320,
  alto: 140,
} as const

/** Las corridas de los tres niveles por voz, compartidas por las pruebas. */
let porVoz: readonly ResultadoDeCorrida[] | undefined

function nivelesPorVoz(): readonly ResultadoDeCorrida[] {
  if (porVoz === undefined) {
    porVoz = medirCorrida({
      escenario: 'balancan-hoy',
      ...CHICA,
      niveles: ['bueno', 'normal', 'dificil'],
      fuentes: ['voz'],
    })
  }
  return porVoz
}

/**
 * Las corridas de los tres niveles por bastón.
 *
 * Es la fuente donde más se nota la falta de identidad: solo ocho de los
 * veintiocho animales del escenario traen chip, así que casi todos suben sin
 * nada que el bastón pueda leer. Ahí es donde un chip ajeno puede caer en el
 * peso de un animal que no tiene número propio.
 */
let porBaston: readonly ResultadoDeCorrida[] | undefined

function nivelesPorBaston(): readonly ResultadoDeCorrida[] {
  if (porBaston === undefined) {
    porBaston = medirCorrida({
      escenario: 'balancan-hoy',
      ...CHICA,
      niveles: ['bueno', 'normal', 'dificil'],
      fuentes: ['rfid'],
    })
  }
  return porBaston
}

/**
 * La corrida con las fallas en cero, que comparten las pruebas del criterio.
 *
 * Corre un día completo —los 21 animales, no un recorte— con la foto real de
 * la cámara de campo: es la prueba del criterio de terminado y no tiene caso
 * medirla sobre un recorte más fácil.
 *
 * Desde R-78 el hato es de puros animales tranquilos: el temperamento provoca
 * pérdidas por sí solo y esta prueba mide que la cadena no invente nada propio,
 * no lo que cuesta un animal bravo. Eso último se mide con su propio criterio.
 */
let enCero: readonly ResultadoDeCorrida[] | undefined

function corridaEnCero(): readonly ResultadoDeCorrida[] {
  if (enCero === undefined) {
    enCero = medirCorrida({
      escenario: 'balancan-hoy',
      maximoDeDias: 1,
      sinFallas: true,
      rebañoTranquilo: true,
      fuentes: ['voz', 'rfid'],
    })
  }
  return enCero
}

describe('corrida de una sesión por video con voz', () => {
  it('un animal sin identidad esperada con un arete ajeno es un animal equivocado, no una fila limpia', () => {
    /** Sin chip en el bastón o sin arete que decir: no hay número propio. */
    expect(veredictoDeIdentidad(null, null)).toBe('sin-arete')
    expect(veredictoDeIdentidad(null, '000000004')).toBe('equivocado')
    /** Con identidad esperada, solo el número exacto es suyo. */
    expect(veredictoDeIdentidad('000000004', '000000004')).toBe('propio')
    expect(veredictoDeIdentidad('000000004', '000000005')).toBe('equivocado')
    expect(veredictoDeIdentidad('000000004', null)).toBe('sin-arete')
  })

  it('con fallas en cero no se pierde un peso, no se duplica y nadie queda con el animal de otro', () => {
    const corridas = corridaEnCero()

    /** La cadena no puede inventar errores propios: ni en voz ni en bastón. */
    expect(corridas).toHaveLength(2)
    for (const corrida of corridas) {
      const donde = `${corrida.nivel}·${corrida.fuente}`
      expect(corrida.animalesDeLaVerdad, donde).toBeGreaterThan(0)
      expect(corrida.pesosPerdidos, donde).toBe(0)
      expect(corrida.duplicados, donde).toBe(0)
      expect(corrida.conAnimalEquivocado, donde).toEqual([])
      expect(corrida.errorEnKilos, donde).toBe(0)
      expect(corrida.huecos, donde).toBe(0)
      expect(corrida.suertes.perdido, donde).toBe(0)
      expect(corrida.suertes.otroAnimal, donde).toBe(0)
    }
  }, 900_000)

  it('ningún peso con el animal equivocado queda sin su duda en ningún nivel', () => {
    const corridas = [...nivelesPorVoz(), ...nivelesPorBaston()]

    expect(corridas).toHaveLength(6)
    for (const corrida of corridas) {
      for (const equivocado of corrida.conAnimalEquivocado) {
        expect(
          equivocado.dudas.length,
          `${corrida.nivel}·${corrida.fuente}: ${equivocado.animalDeLaVerdad} del ${equivocado.dia} quedó con ${String(equivocado.aretePegado)} sin duda`,
        ).toBeGreaterThan(0)
      }
    }
  }, 900_000)

  it('también por bastón, ningún peso con el animal equivocado queda limpio', () => {
    /** Un chip ajeno en el peso de un animal sin chip no puede pasar callado. */
    for (const corrida of nivelesPorBaston()) {
      const sinDuda = corrida.conAnimalEquivocado.filter((uno) => uno.dudas.length === 0)
      expect(sinDuda, `${corrida.nivel}·${corrida.fuente}`).toEqual([])
    }
  }, 900_000)

  it('los tres niveles se corren y el difícil pierde más que el bueno', () => {
    const corridas = nivelesPorVoz()
    expect(corridas.map((corrida) => corrida.nivel)).toEqual(['bueno', 'normal', 'dificil'])

    /** El reporte compara: el difícil no puede quedar mejor que el bueno. */
    expect(corridas[2]?.pesosPerdidos ?? 0).toBeGreaterThanOrEqual(corridas[0]?.pesosPerdidos ?? 0)
    /** Y cada nivel mide algo: un nivel que no lee nada no compara nada. */
    for (const corrida of corridas) {
      expect(corrida.pesosDetectados, corrida.nivel).toBeGreaterThan(0)
    }
  }, 900_000)

  it('cada animal de la verdad termina en una sola suerte', () => {
    for (const corrida of nivelesPorVoz()) {
      const suertes =
        corrida.suertes.claro +
        corrida.suertes.conDuda +
        corrida.suertes.sinArete +
        corrida.suertes.otroAnimal +
        corrida.suertes.perdido

      expect(suertes, corrida.nivel).toBe(corrida.animalesDeLaVerdad)
      expect(corrida.conAnimalEquivocado.length, corrida.nivel).toBe(
        corrida.suertes.otroAnimal,
      )
      expect(corrida.pesosPerdidos, corrida.nivel).toBe(corrida.suertes.perdido)
    }
  }, 900_000)

  it('la misma entrada da el mismo resultado', () => {
    const opciones = {
      escenario: 'balancan-hoy',
      ...CHICA,
      niveles: ['normal'] as const,
      fuentes: ['rfid'] as const,
    }
    expect(medirCorrida(opciones)).toEqual(medirCorrida(opciones))
  }, 900_000)

  it('una corrida sin días de pesaje no inventa métricas', () => {
    const [corrida] = medirCorrida({
      escenario: 'balancan-hoy',
      maximoDeDias: 0,
      niveles: ['bueno'],
      fuentes: ['voz'],
    })

    expect(corrida?.dias).toBe(0)
    expect(corrida?.animalesDeLaVerdad).toBe(0)
    expect(corrida?.pesosDetectados).toBe(0)
    expect(corrida?.pesosPerdidos).toBe(0)
    expect(corrida?.duplicados).toBe(0)
    expect(corrida?.toquesHumanos).toBe(0)
    expect(corrida?.conAnimalEquivocado).toEqual([])
  })

  it('la sección del reporte lleva los números y declara sus supuestos', () => {
    const seccion = cuentasDeLaCorrida(
      medirCorrida({
        escenario: 'balancan-hoy',
        maximoDeDias: 0,
        niveles: ['bueno', 'normal'],
        fuentes: ['voz', 'rfid'],
      }),
    )

    expect(seccion.corridas).toHaveLength(4)
    expect(seccion.corridas.map((fila) => fila.fuente)).toEqual(['voz', 'rfid', 'voz', 'rfid'])
    expect(seccion.corridas.map((fila) => fila.nivel).join(' ')).toContain('normal')

    /**
     * Toda tasa sin fuente se declara supuesto: el reporte no presenta una tasa
     * del laboratorio como si fuera una medida del rancho.
     */
    expect(seccion.supuestos.length).toBeGreaterThan(0)
    expect(seccion.supuestos.join(' ')).toContain('supuestos del laboratorio')
    expect(seccion.equivocados).toEqual([])
    expect(seccion.equivocadosSinDuda).toBe(0)
  })

  it('la sección imprime las tasas de cada nivel corrido y las declara supuesto', () => {
    const seccion = cuentasDeLaCorrida(
      medirCorrida({
        escenario: 'balancan-hoy',
        maximoDeDias: 0,
        niveles: ['normal'],
        fuentes: ['voz', 'rfid'],
      }),
    )

    /** Un bloque por nivel, no uno por corrida: la tasa no se repite. */
    expect(seccion.niveles).toHaveLength(1)
    const [normal] = seccion.niveles
    expect(normal?.nivel).toContain('normal')
    expect(normal?.tasas.length).toBeGreaterThan(0)

    /** Todas las piezas de la cadena aparecen con su tasa, con nombre del rancho. */
    const nombres = normal?.tasas.map((tasa) => tasa.nombre).join(' ') ?? ''
    expect(nombres).toContain('báscula:')
    expect(nombres).toContain('voz:')
    expect(nombres).toContain('bastón:')
    expect(nombres).toContain('arete no dicho')

    /** Y el difícil no puede quedar con tasas más suaves que el bueno. */
    const dificil = tasasDelNivel('dificil')
    const bueno = tasasDelNivel('bueno')
    const valorDe = (
      tasas: readonly { readonly nombre: string; readonly valor: string }[],
      nombre: string,
    ): number => Number(tasas.find((tasa) => tasa.nombre === nombre)?.valor ?? '0')
    const perdidaEnDificil = valorDe(dificil.tasas, 'bastón: lectura del bastón perdida')
    const perdidaEnBueno = valorDe(bueno.tasas, 'bastón: lectura del bastón perdida')
    expect(perdidaEnDificil).toBeGreaterThan(perdidaEnBueno)
  })

  it('un peso con animal equivocado sin duda se cuenta aparte para que el reporte lo grite', () => {
    const seccion = cuentasDeLaCorrida([
      {
        escenario: 'balancan-hoy',
        semilla: 7,
        nivel: 'normal',
        fuente: 'voz',
        dias: 1,
        animalesDeLaVerdad: 2,
        pesosDetectados: 2,
        pesosPerdidos: 0,
        duplicados: 0,
        errorEnKilos: 0,
        peorErrorKilos: null,
        conAnimalEquivocado: [
          {
            animalDeLaVerdad: 'animal-000001',
            kilosDeLaVerdad: '200.000',
            aretePegado: '000000002',
            dudas: [],
            fuente: 'voz',
            dia: '2026-01-16',
          },
          {
            animalDeLaVerdad: 'animal-000002',
            kilosDeLaVerdad: '210.000',
            aretePegado: '000000003',
            dudas: ['baja-confianza'],
            fuente: 'voz',
            dia: '2026-01-16',
          },
        ],
        filasConDuda: 1,
        filas: 2,
        huecos: 0,
        toquesHumanos: 1,
        suertes: {
          claro: 0,
          conDuda: 0,
          sinArete: 0,
          otroAnimal: 2,
          perdido: 0,
          noPaso: 0,
        },
        porTemperamento: [
          { temperamento: 1, animales: 2, subieron: 2, pesosPerdidos: 0, identidadesFaltantes: 2, tiempoExtraMs: 0, perdidosPorAnimal: 0 },
        ],
      },
    ])

    expect(seccion.equivocados).toHaveLength(2)
    expect(seccion.equivocadosSinDuda).toBe(1)
  })
})
