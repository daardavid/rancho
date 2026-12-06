import { describe, expect, it } from 'vitest'

import {
  cuadroDeResultado,
  detectarPesosEstables,
  emparejarSesion,
  leerPantalla,
  type CuadroDePantalla,
} from '@rancho/captura'

import { arbitrar } from '../src/arbitro/arbitro'
import { reporteEnMarkdown } from '../src/arbitro/reporte'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import {
  DISTRIBUCION_POR_OMISION,
  TEMPERAMENTOS,
  azarDeTemperamento,
  crearPerfilTemperamento,
  elegirTemperamento,
  factorDeTemperamento,
  type Temperamento,
} from '../src/motor/temperamento'
import { emularSesion, type CuadroEmulado, type PesajeDeLaVerdad } from '../src/sesion/index'
import {
  corridaSinFallas,
  diasDePesajeDeLaVerdad,
  seccionDeSesionDeLasCorridas,
} from '../src/sesion/corrida/index'
import { construirCorrida } from '../src/vista/corrida'
import { construirJornada } from '../src/vista/jornada'
import { emularTranscripcion, type TranscripcionEmulada } from '../src/voz/index'

/**
 * R-78: temperamento y su efecto en la captura.
 *
 * El temperamento es un supuesto del laboratorio. Estas pruebas fijan tres
 * cosas que no pueden aflojarse:
 *
 * 1. El temperamento es determinista y vive en la verdad, pero no viaja a
 *    RANCHO ni se mide en el corral.
 * 2. Con el mismo compás, un hato bravo pierde más pesos e identidades que uno
 *    tranquilo.
 * 3. Un animal que se regresa queda como hueco de pesaje, no como baja, y el
 *    detector nunca inventa un peso cuando el indicador no se asienta.
 *
 * Todo dato es sintético. Ningún animal, arete ni peso es del rancho real.
 */

/** Un escenario mínimo, sin archivos ni red. */
function escenarioDePrueba(datos: Partial<Escenario> = {}): Escenario {
  return validarEscenario({
    id: 'temperamento-prueba',
    descripcion: 'Rancho sintético de prueba para el temperamento.',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 12,
    hectareas: 100,
    potreros: 3,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 60,
    semilla: 41,
    fechaInicio: '2026-04-01',
    ...datos,
  })
}

/**
 * Una distribución de puros temperamentos bravos o puros tranquilos.
 *
 * Sirve para comparar dos hatos con la misma semilla y el mismo manejo: lo
 * único que cambia es el temperamento, que es justo lo que se quiere medir.
 */
function distribucionDe(temperamento: Temperamento): number[] {
  return TEMPERAMENTOS.map((valor) => (valor === temperamento ? 1 : 0))
}

/** Los pesajes de la verdad de un día, con el temperamento de cada animal. */
function pesajesDelDia(
  temperatura: Temperamento,
  cantidad = 8,
): readonly PesajeDeLaVerdad[] {
  return Array.from({ length: cantidad }, (_, indice) => ({
    animalId: `animal-${String(indice + 1).padStart(6, '0')}`,
    arete: `SINIIGA-prueba-${String(indice + 1).padStart(9, '0')}`,
    kilos: `${180 + ((indice * 37) % 400)}.${String((indice * 131) % 1000).padStart(3, '0')}`,
    temperamento: temperatura,
  }))
}

/** Lee un cuadro como lo haría la corrida: el lodo se salta. */
function leerCuadro(cuadro: CuadroEmulado): CuadroDePantalla {
  if (cuadro.dudoso) {
    return { ocurridoEn: cuadro.ocurridoEn, texto: '', lectura: null, confianza: 0 }
  }
  const lectura = leerPantalla(
    cuadro.imagen,
    {
      esquinas: cuadro.verdad.region as unknown as Parameters<typeof leerPantalla>[1]['esquinas'],
      digitos: 6,
      estilo: cuadro.verdad.estilo,
      unidad: 'kg',
    },
    { ocurridoEn: cuadro.ocurridoEn },
  )
  return cuadroDeResultado(lectura, cuadro.ocurridoEn)
}

describe('el temperamento en el motor', () => {
  it('cada animal queda con un temperamento del 1 al 5 y es el mismo con la misma semilla', () => {
    const escenario = escenarioDePrueba()
    const primera = simular(escenario)
    const segunda = simular(escenario)

    expect(primera.animales.length).toBeGreaterThan(0)
    for (const animal of primera.animales) {
      expect(TEMPERAMENTOS).toContain(animal.temperamento)
    }
    /** La verdad lleva el temperamento de cada animal, byte por byte igual. */
    expect(segunda.verdad).toBe(primera.verdad)
    expect(segunda.animales.map((animal) => animal.temperamento)).toEqual(
      primera.animales.map((animal) => animal.temperamento),
    )
  })

  it('la distribución del escenario decide lo que sale', () => {
    const tranquilo = simular(
      escenarioDePrueba({ temperamento: { distribucion: distribucionDe(1) } }),
    )
    const bravo = simular(
      escenarioDePrueba({ temperamento: { distribucion: distribucionDe(5) } }),
    )

    expect(new Set(tranquilo.animales.map((animal) => animal.temperamento))).toEqual(new Set([1]))
    expect(new Set(bravo.animales.map((animal) => animal.temperamento))).toEqual(new Set([5]))
  })

  it('la distribución por categoría sobrescribe la del hato', () => {
    const escenario = simular(
      escenarioDePrueba({
        temperamento: {
          distribucion: distribucionDe(1),
          porCategoria: { becerro: distribucionDe(4) },
        },
      }),
    )

    /** En engorda-pastoreo todo es becerro: la categoría manda. */
    expect(new Set(escenario.animales.map((animal) => animal.temperamento))).toEqual(new Set([4]))
  })

  it('cambiar el temperamento no mueve el manejo ni las razas', () => {
    const tranquilo = simular(
      escenarioDeEngordaConTemperamento(distribucionDe(1)),
    )
    const bravo = simular(escenarioDeEngordaConTemperamento(distribucionDe(5)))

    /** Los días de pesaje y los animales son los mismos: solo cambia el temperamento. */
    const diasDePesaje = (eventos: readonly { tipo: string }[]): (string | undefined)[] =>
      eventos.map((evento) => (evento.tipo === 'pesaje' ? evento.tipo : undefined))
    expect(diasDePesaje(bravo.eventos)).toEqual(diasDePesaje(tranquilo.eventos))
    expect(bravo.animales.map((animal) => animal.raza)).toEqual(
      tranquilo.animales.map((animal) => animal.raza),
    )
  })

  it('la distribución por omisión solo tiene temperamentos válidos y al menos uno pesa', () => {
    const perfil = crearPerfilTemperamento(undefined)
    expect(DISTRIBUCION_POR_OMISION).toHaveLength(TEMPERAMENTOS.length)
    expect(perfil.general.length).toBeGreaterThan(0)
    const azar = azarDeTemperamento(7)
    for (let i = 0; i < 50; i += 1) {
      expect(TEMPERAMENTOS).toContain(elegirTemperamento(perfil, 'becerro', azar))
    }
  })

  it('un factor más alto para un temperamento más bravo', () => {
    for (let i = 1; i < TEMPERAMENTOS.length; i += 1) {
      const actual = TEMPERAMENTOS[i] ?? 1
      const anterior = TEMPERAMENTOS[i - 1] ?? 1
      expect(factorDeTemperamento(actual)).toBeGreaterThan(factorDeTemperamento(anterior))
    }
  })
})

/** El mismo escenario de engorda con una distribución distinta del temperamento. */
function escenarioDeEngordaConTemperamento(distribucion: readonly number[]): Escenario {
  return escenarioDePrueba({
    parametros: {
      probabilidadCompraPorDia: 0,
      probabilidadMuerteBecerroPorDia: 0,
      pesoObjetivoVentaGramos: 9_999_999,
      diasEntrePesajes: 15,
      gananciaBecerroGramosPorDia: 800,
      ruidoGananciaBecerroGramos: 0,
    },
    temperamento: { distribucion: [...distribucion] },
  })
}

describe('el temperamento en el esquema del escenario', () => {
  const base = {
    id: 'con-temperamento',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 5,
    hectareas: 10,
    potreros: 2,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 30,
    semilla: 1,
  }

  it('sin configuración el escenario sigue siendo válido', () => {
    const escenario = validarEscenario(base)
    expect(escenario.temperamento).toBeUndefined()
  })

  it('acepta una distribución general y una por categoría', () => {
    const escenario = validarEscenario({
      ...base,
      temperamento: {
        distribucion: [0.5, 0.3, 0.1, 0.05, 0.05],
        porCategoria: { vaca: [0.2, 0.2, 0.2, 0.2, 0.2] },
      },
    })
    expect(escenario.temperamento?.distribucion).toHaveLength(5)
    expect(escenario.temperamento?.porCategoria?.vaca).toHaveLength(5)
  })

  it('rechaza una distribución que no tiene cinco pesos', () => {
    expect(() =>
      validarEscenario({ ...base, temperamento: { distribucion: [1, 0, 0] } }),
    ).toThrow(/cinco pesos/)
  })

  it('rechaza una distribución de puros ceros y un peso negativo', () => {
    expect(() =>
      validarEscenario({ ...base, temperamento: { distribucion: [0, 0, 0, 0, 0] } }),
    ).toThrow(/más que cero/)
    expect(() =>
      validarEscenario({ ...base, temperamento: { distribucion: [-1, 0, 0, 0, 2] } }),
    ).toThrow(/negativo/)
  })
})

describe('el temperamento en la sesión de pesaje', () => {
  it('un animal bravo tarda más en asentarse y deja más tiempo extra', () => {
    const tranquilo = emularSesion(pesajesDelDia(1), {
      semilla: 5,
      intervaloDeCuadroMs: 1000,
      ancho: 64,
      alto: 64,
    })
    const bravo = emularSesion(pesajesDelDia(5), {
      semilla: 5,
      intervaloDeCuadroMs: 1000,
      ancho: 64,
      alto: 64,
    })

    const extraDe = (sesion: ReturnType<typeof emularSesion>): number =>
      sesion.guion.reduce((total, animal) => total + animal.tiempoExtraPorTemperamentoMs, 0)

    expect(extraDe(tranquilo)).toBe(0)
    expect(extraDe(bravo)).toBeGreaterThan(0)

    /** El peso de la verdad no cambia: el temperamento cambia lo que cuesta fijarlo. */
    for (const animal of bravo.guion) {
      const original = pesajesDelDia(5).find(
        (pesaje) => pesaje.animalId === animal.animalId,
      )
      expect(animal.kilos).toBe(original?.kilos)
    }
  })

  it('el detector no inventa un peso cuando el indicador nunca se asienta', () => {
    /**
     * Un animal tranquilo con la falla forzada: así lo único que puede pasar es
     * que el indicador no se asiente, sin que el temperamento meta otra falla.
     */
    const pesajes: readonly PesajeDeLaVerdad[] = [
      { animalId: 'animal-1', arete: '1001', kilos: '352.400', temperamento: 1 },
    ]
    /**
     * Dimensiones chicas y timeout holgado: la prueba lee cuadro por cuadro, y
     * con el tamaño de campo (900 × 380) una sesión que nunca se asienta no
     * cabe en el límite de 5 s de Vitest.
     */
    const sesion = emularSesion(pesajes, {
      semilla: 9,
      intervaloDeCuadroMs: 500,
      ancho: 200,
      alto: 90,
      fallas: { sinAsentar: 1 },
    })

    /** El guion lo deja sin peso mostrado: no se asentó. */
    expect(sesion.guion[0]?.kilosMostrados).toBeNull()
    expect(sesion.guion[0]?.seAsentoEn).toBeNull()

    const resultado = detectarPesosEstables(sesion.cuadros.map(leerCuadro))

    /** No hay peso inventado; el caso queda marcado. */
    expect(resultado.pesos).toEqual([])
    expect(resultado.casos.some((caso) => caso.tipo === 'peso-sin-asentar')).toBe(true)
  }, 900_000)

  it('un animal que se regresa no sube y queda sin peso, con su falla', () => {
    /**
     * La manga es impecable: no hay barro ni caos y el único motivo de pérdida
     * es el temperamento. Con un hato de bravos, alguno se regresa sin subir.
     */
    const pesajes = pesajesDelDia(5, 24)
    const sesion = emularSesion(pesajes, {
      semilla: 3,
      intervaloDeCuadroMs: 1000,
      ancho: 64,
      alto: 64,
    })

    const regresados = sesion.guion.filter((animal) => animal.fallas.includes('se-regreso'))
    expect(regresados.length).toBeGreaterThan(0)
    for (const animal of regresados) {
      /**
       * El animal regresado queda sin subida y sin peso mostrado: es un hueco de
       * pesaje. La sesión no le arma ningún tramo, así que tampoco hay número
       * que el detector pueda inventar.
       */
      expect(animal.subioEn).toBeNull()
      expect(animal.seAsentoEn).toBeNull()
      expect(animal.bajoEn).toBeNull()
      expect(animal.kilosMostrados).toBeNull()
      expect(animal.consumidoPor).toBeNull()
    }

    /** Los que sí subieron conservan su peso de la verdad: el hueco no los toca. */
    const subieron = sesion.guion.filter((animal) => animal.subioEn !== null)
    for (const animal of subieron) {
      expect(animal.kilos).toBe(
        pesajes.find((pesaje) => pesaje.animalId === animal.animalId)?.kilos,
      )
    }
  })
})

describe('el temperamento en la voz del vaquero', () => {
  /**
   * Con las tasas de voz arriba de cero y todo lo demás en cero, el único
   * motivo de una falla de identidad es el temperamento: el vaquero no alcanza
   * a decir el arete del bravo o lo dice cuando el siguiente ya subió.
   */
  function transcripcionConTemperamento(temperamento: Temperamento): TranscripcionEmulada {
    const sesion = emularSesion(pesajesDelDia(temperamento, 20), {
      semilla: 13,
      intervaloDeCuadroMs: 1000,
      ancho: 64,
      alto: 64,
    })
    return emularTranscripcion(sesion, {
      semilla: 13,
      fallas: { areteOmitido: 0.2, dichoTarde: 0.2 },
    })
  }

  const cuantas = (transcripcion: TranscripcionEmulada, falla: string): number =>
    transcripcion.guion.filter((linea) => linea.fallas.some((suya) => suya === falla)).length

  it('el vaquero omite o dice tarde más aretes con el hato bravo', () => {
    const tranquilo = transcripcionConTemperamento(1)
    const bravo = transcripcionConTemperamento(5)

    expect(cuantas(bravo, 'arete-omitido')).toBeGreaterThan(cuantas(tranquilo, 'arete-omitido'))
    expect(cuantas(bravo, 'dicho-tarde')).toBeGreaterThan(cuantas(tranquilo, 'dicho-tarde'))
  }, 900_000)

  it('con las tasas en cero la voz del bravo sigue siendo perfecta', () => {
    /**
     * El temperamento no inventa fallas donde el nivel no las tiene: si la
     * manga quedó sin tasas de voz, el arete del bravo se dice igual que el del
     * tranquilo. Lo que cambia es la báscula y la cámara, no el transcriptor.
     */
    const sesion = emularSesion(pesajesDelDia(5, 12), {
      semilla: 21,
      intervaloDeCuadroMs: 1000,
      ancho: 64,
      alto: 64,
    })
    const transcripcion = emularTranscripcion(sesion, { semilla: 21 })

    expect(transcripcion.fallas).toEqual({
      digitoMalOido: 0,
      areteOmitido: 0,
      dichoTarde: 0,
      ruidoDeFondo: 0,
      areteRepetido: 0,
    })
    for (const linea of transcripcion.guion) {
      if (linea.subioEn === null) {
        continue
      }
      expect(linea.areteDicho).not.toBeNull()
      expect(linea.fallas).toEqual([])
    }
  }, 900_000)
})

describe('un hato bravo pierde más que uno tranquilo con la misma semilla', () => {
  /**
   * Una corrida completa de un día, con las fallas en cero y solo el
   * temperamento moviendo la aguja.
   *
   * Es la prueba del criterio de terminado: con la manga perfecta, la única
   * diferencia entre los dos hatos es el temperamento, así que lo que se mida
   * viene de él y no de otra falla del laboratorio.
   */
  function corridaConTemperamento(temperamento: Temperamento) {
    const escenario = escenarioDeEngordaConTemperamento(distribucionDe(temperamento))
    const verdad = simular(escenario)
    const [corrida] = corridaSinFallas(escenario, verdad.eventos, verdad.animales, {
      maximoDeDias: 1,
      fuentes: ['voz'],
      ancho: 200,
      alto: 90,
    })
    return corrida
  }

  it('el hato bravo pierde más pesos y más identidades', () => {
    const tranquilo = corridaConTemperamento(1)
    const bravo = corridaConTemperamento(5)

    expect(tranquilo).toBeDefined()
    expect(bravo).toBeDefined()
    if (tranquilo === undefined || bravo === undefined) {
      return
    }

    const perdidosDe = (corrida: typeof tranquilo): number =>
      corrida.porTemperamento.reduce((total, fila) => total + fila.pesosPerdidos, 0)
    const faltantesDe = (corrida: typeof tranquilo): number =>
      corrida.porTemperamento.reduce((total, fila) => total + fila.identidadesFaltantes, 0)

    expect(perdidosDe(bravo)).toBeGreaterThan(perdidosDe(tranquilo))
    expect(faltantesDe(bravo)).toBeGreaterThan(faltantesDe(tranquilo))

    /**
     * Y no son «los mismos números con otra etiqueta»: el bravo tiene más
     * tiempo extra en la báscula, que es lo que de verdad cuesta un animal
     * que no se deja manejar.
     */
    const tiempoDe = (corrida: typeof tranquilo): number =>
      corrida.porTemperamento.reduce((total, fila) => total + fila.tiempoExtraMs, 0)
    expect(tiempoDe(bravo)).toBeGreaterThan(tiempoDe(tranquilo))
  }, 900_000)

  it('el desglose sale del 1 al 5 con su tiempo extra y declara supuesto', () => {
    const corrida = corridaConTemperamento(5)
    expect(corrida).toBeDefined()
    if (corrida === undefined) {
      return
    }

    const temperamentos = corrida.porTemperamento.map((fila) => fila.temperamento)
    expect(temperamentos).toEqual([...TEMPERAMENTOS])

    /** Un animal que se regresó no inventa un peso mostrado. */
    for (const animal of corrida.porTemperamento) {
      expect(animal.tiempoExtraMs).toBeGreaterThanOrEqual(0)
      if (animal.subieron === 0) {
        expect(animal.perdidosPorAnimal).toBeNull()
      }
    }
  }, 900_000)

  it('el reporte en Markdown imprime el desglose del 1 al 5 y lo declara supuesto', () => {
    const corrida = corridaConTemperamento(5)
    expect(corrida).toBeDefined()
    if (corrida === undefined) {
      return
    }

    const markdown = reporteEnMarkdown({
      ...arbitrar(escenarioDePrueba(), {
        eventos: [],
        registros: { animales: [], pesos: [], nacimientos: [] },
        identidad: {},
      }),
      sesion: seccionDeSesionDeLasCorridas([corrida]),
    })

    /** El bloque existe, va del 1 al 5 y su título dice que es supuesto. */
    expect(markdown).toContain('### Efecto del temperamento en la captura (supuesto del laboratorio)')
    expect(markdown).toContain('| Temperamento | Animales | Subieron |')
    for (const temperamento of TEMPERAMENTOS) {
      expect(markdown).toContain(`| ${String(temperamento)} |`)
    }
    /** Y lo dice también en prosa, no solo en el título. */
    expect(markdown).toContain('son supuestos del laboratorio')
    expect(markdown).toContain('no hay una medición de chute score en el corral')
    expect(markdown).toContain('Todo se declara supuesto.')
  }, 900_000)
})

describe('un animal que se regresa queda como hueco, no como baja', () => {
  it('el día de pesaje lleva a los animales de la verdad y el regresado sigue en el hato', () => {
    const escenario = escenarioDePrueba({ dias: 30, semilla: 3 })
    const verdad = simular(escenario)
    const corrida = construirCorrida(escenario, verdad.eventos)

    /** Ningún pesaje del motor da de baja a nadie: el hato sigue completo. */
    const pesajes = verdad.eventos.filter((evento) => evento.tipo === 'pesaje')
    expect(pesajes.length).toBeGreaterThan(0)
    for (const resumen of corrida.animales.values()) {
      expect(resumen.cambios.some((cambio) => cambio.tipo === 'alta')).toBe(true)
    }
    expect(verdad.animales.every((animal) => animal.estado === 'presente')).toBe(true)
  })

  it('un animal que se regresó aparece en la jornada con su falla y sin subir', () => {
    const escenario = escenarioDePrueba({ dias: 15, semilla: 5 })
    const verdad = simular(escenario)
    const corrida = construirCorrida(escenario, verdad.eventos)
    const dia = corrida.pesajes[0]?.dia ?? 0
    const jornada = construirJornada(corrida, dia, { fallas: { seRegresa: 0.5 } })

    const regresadas = jornada.vacas.filter((vaca) => vaca.seRegreso)
    expect(regresadas.length).toBeGreaterThan(0)
    for (const vaca of regresadas) {
      expect(vaca.subeEn).toBeNull()
      expect(vaca.kilosMostrados).toBeNull()
      expect(vaca.fallas).toContain('se-regreso')
      /** Su temperamento viaja a la jornada para la vista y el árbitro. */
      expect(TEMPERAMENTOS).toContain(vaca.temperamento)
    }
  })

  it('los huecos de pesaje del emparejador cuentan al regresado, no una baja', () => {
    const escenario = escenarioDePrueba({ dias: 15, semilla: 7 })
    const verdad = simular(escenario)
    const dias = diasDePesajeDeLaVerdad(verdad.eventos, verdad.animales)
    expect(dias.length).toBeGreaterThan(0)

    const dia = dias[0]
    if (dia === undefined) {
      return
    }
    const sesion = emularSesion(
      dia.pesajes.map((pesaje) => ({
        animalId: pesaje.animalId,
        arete: pesaje.arete,
        kilos: pesaje.kilos,
        temperamento: pesaje.temperamento,
      })),
      { semilla: 11, intervaloDeCuadroMs: 1000, ancho: 64, alto: 64, fallas: { seRegresa: 0.5 } },
    )

    const regresado = sesion.guion.find((animal) => animal.fallas.includes('se-regreso'))
    if (regresado === undefined) {
      return
    }

    const emparejado = emparejarSesion({
      pesos: [],
      identidades: [],
      esperados: [String(regresado.arete ?? '').replace(/\D/g, '')],
    })

    /** El arete está en los esperados y no en los pesos: es un hueco con su motivo. */
    const hueco = emparejado.esperadosSinPeso.find(
      (entrada) => entrada.arete === String(regresado.arete ?? '').replace(/\D/g, ''),
    )
    expect(hueco).toBeDefined()
    expect(hueco?.detalle).toContain('hueco de pesaje')
    expect(hueco?.detalle).toContain('no es una baja')
  })
})
