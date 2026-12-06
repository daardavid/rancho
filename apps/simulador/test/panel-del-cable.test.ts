import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { crearInterprete, decodificarBytes, type PerfilValidado } from '@rancho/captura'

import { crearAparatoEmulado } from '../src/basculas/aparato'
import { ESTILOS_DE_BASCULA, perfilDeEstilo, type EstiloDeBascula } from '../src/basculas/perfiles'
import { cuerpoDeLaTrama, tramaDePeso } from '../src/basculas/tramas'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import type { Evento } from '../src/motor/tipos'
import { construirCorrida, type Corrida } from '../src/vista/corrida'
import { construirJornada, type Jornada } from '../src/vista/jornada'
import {
  construirTrazaDelCable,
  hexadecimalDeBytes,
  lecturaDelCableDe,
  semillaDelCable,
  ventanaDelCable,
  type TrazaDelCable,
} from '../src/vista/panel-del-cable'

/**
 * El panel del cable (R-70).
 *
 * Los dos criterios de terminado de la tarea se prueban aquí:
 *
 * 1. Para una sesión emulada, las lecturas estables del panel coinciden con los
 *    pesos de la verdad en los tres estilos.
 * 2. La parte pura que arma las tramas da los mismos bytes en Node y en la vista.
 *
 * Todo corre sin navegador: lo que decide qué bytes salen y qué lee el intérprete
 * es lógica pura, y lo único que toca el DOM es `vista/jornada-mando.ts`.
 */

function escenarioDePrueba(datos: Partial<Escenario> = {}): Escenario {
  return validarEscenario({
    id: 'cable-prueba',
    descripcion: 'Rancho sintético de prueba para el panel del cable.',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 5,
    hectareas: 120,
    potreros: 4,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 10,
    semilla: 9,
    fechaInicio: '2026-04-01',
    ...datos,
  })
}

/** Los kilos de verdad de los cinco animales del día de pesaje. */
const KILOS_DE_LA_VERDAD = ['340.000', '347.137', '354.274', '361.411', '368.548']

/**
 * Una corrida con un solo día de pesaje: cinco animales el 2026-04-03, con pesos
 * conocidos y distintos entre sí (el último decimal cambia en cada uno, para que
 * un panel que confunda dos animales se note).
 */
function corridaDePrueba(): Corrida {
  const eventos: Evento[] = []
  for (let i = 0; i < KILOS_DE_LA_VERDAD.length; i += 1) {
    eventos.push({
      tipo: 'alta',
      dia: '2026-04-01',
      motivo: 'inicial',
      animal: {
        id: `animal-${String(i + 1).padStart(6, '0')}`,
        arete: String(2000 + i),
        chip: false,
        sexo: 'hembra',
        categoria: 'vaca',
        fechaNacimiento: '2021-03-01',
        kilos: '300.000',
        potrero: 'P1',
        madreId: null,
        raza: 'cruzas',
      },
    })
  }
  for (let i = 0; i < KILOS_DE_LA_VERDAD.length; i += 1) {
    eventos.push({
      tipo: 'pesaje',
      dia: '2026-04-03',
      animalId: `animal-${String(i + 1).padStart(6, '0')}`,
      arete: String(2000 + i),
      kilos: KILOS_DE_LA_VERDAD[i] ?? '0.000',
      calidad: 'measured',
      potrero: 'P1',
    })
  }
  return construirCorrida(escenarioDePrueba(), eventos)
}

const DIA_DE_PESAJE = 2

function jornadaDePrueba() {
  return construirJornada(corridaDePrueba(), DIA_DE_PESAJE)
}

function trazaDe(estilo: EstiloDeBascula): TrazaDelCable {
  return construirTrazaDelCable(jornadaDePrueba(), estilo)
}

describe('las lecturas estables del panel son los pesos de la verdad', () => {
  for (const estilo of ESTILOS_DE_BASCULA) {
    it(`en ${estilo}, una lectura estable por animal y con su peso`, () => {
      const jornada = jornadaDePrueba()
      const traza = trazaDe(estilo)

      /** Un animal, una lectura: el indicador repite el número y el panel no lo apila. */
      expect(traza.lecturas).toHaveLength(KILOS_DE_LA_VERDAD.length)
      expect(traza.lecturas.map((lectura) => lectura.lectura.kilos)).toEqual(KILOS_DE_LA_VERDAD)

      /** Y cada lectura es del animal que estaba en la plataforma, en su orden. */
      expect(traza.lecturas.map((lectura) => lectura.animalId)).toEqual(
        jornada.vacas.map((vaca) => vaca.id),
      )
    })

    it(`en ${estilo}, la lectura es measured y estable, no observed`, () => {
      const traza = trazaDe(estilo)
      for (const lectura of traza.lecturas) {
        expect(lectura.lectura.calidad).toBe('measured')
        expect(lectura.lectura.estable).toBe(true)
        expect(lectura.lectura.origen).toBe('conexion-de-datos')
        expect(lectura.lectura.referenciaInstrumento).toBe(`cable-${estilo}`)
      }
    })

    it(`en ${estilo}, el reloj de cada lectura es el instante de la jornada`, () => {
      const jornada = jornadaDePrueba()
      const traza = trazaDe(estilo)

      for (let indice = 0; indice < traza.lecturas.length; indice += 1) {
        const lectura = traza.lecturas[indice]
        const vaca = jornada.vacas[indice]
        if (lectura === undefined || vaca === undefined) {
          throw new Error('La lectura y su vaca tienen que existir.')
        }
        expect(lectura.lectura.ocurridoEn).toBe(new Date(lectura.ocurridoEnMs).toISOString())
        /** No antes de que el animal se asiente: el cable no adelanta el peso. */
        expect(lectura.ocurridoEnMs).toBeGreaterThanOrEqual(vaca.seAsientaEn ?? 0)
      }
    })

    it(`en ${estilo}, la misma jornada da los mismos bytes`, () => {
      const primera = trazaDe(estilo)
      const segunda = trazaDe(estilo)
      expect(segunda.lineas.map((linea) => linea.texto)).toEqual(
        primera.lineas.map((linea) => linea.texto),
      )
    })
  }
})

describe('un indicador inestable no entrega pesos', () => {
  it('mientras el animal se mueve, el intérprete lo descarta como inestable', () => {
    const traza = trazaDe('flujo-continuo')
    const inestables = traza.descartes.filter((descarte) => descarte.descarte.motivo === 'inestable')
    expect(inestables.length).toBeGreaterThan(0)
    /** Un descarte inestable trae el número que se movía, pero nunca es un peso. */
    for (const descarte of inestables) {
      expect(descarte.descarte.lecturaInestable).toBeDefined()
    }
    expect(traza.lecturas.some((lectura) => lectura.lectura.calidad !== 'measured')).toBe(false)
  })

  it('la báscula vacía no produce peso: el cero se descarta', () => {
    const traza = trazaDe('flujo-continuo')
    const motivos = new Set(traza.descartes.map((descarte) => descarte.descarte.motivo))
    expect(motivos.has('peso-invalido')).toBe(true)
  })
})

describe('la parte pura que arma las tramas da los mismos bytes', () => {
  it('el cuerpo de la trama es el del formato de cada estilo de R-54', () => {
    expect(cuerpoDeLaTrama('flujo-continuo', { kilos: '352.5', estable: true })).toBe(
      'Q,352.5,kg',
    )
    expect(cuerpoDeLaTrama('flujo-continuo', { kilos: '352.5', estable: false })).toBe(
      'M,352.5,kg',
    )
    expect(cuerpoDeLaTrama('pregunta-respuesta', { kilos: '352.5', estable: true })).toBe(
      '=352.5kg',
    )
    expect(cuerpoDeLaTrama('pregunta-respuesta', { kilos: '352.5', estable: false })).toBe(
      '~352.5kg',
    )
    expect(
      cuerpoDeLaTrama('paquete-con-estable', {
        kilos: '352.5',
        estable: true,
        tipoDePeso: 'neto',
      }),
    ).toBe('#W;N;352.5;kg;Q')
    expect(
      cuerpoDeLaTrama('paquete-con-estable', {
        kilos: '361',
        estable: false,
        tipoDePeso: 'bruto',
      }),
    ).toBe('#W;B;361;kg;M')
  })

  it('la trama cierra con el fin de línea que declara el perfil del estilo', () => {
    for (const estilo of ESTILOS_DE_BASCULA) {
      const perfil = perfilDeEstilo(estilo)
      expect(perfil.conexion.tipo).toBe('serial')
      const bytes = tramaDePeso(estilo, { kilos: '352.5', estable: true })
      const texto = decodificarBytes(bytes)
      expect(texto.endsWith('\r\n')).toBe(true)
      expect(texto).toBe(`${cuerpoDeLaTrama(estilo, { kilos: '352.5', estable: true })}\r\n`)
    }
  })

  /**
   * El criterio de terminado dice «los mismos bytes en Node y en la vista». La
   * manera de probarlo sin navegador es comprobar que los tres caminos —la
   * función pura, el aparato de R-54 que corre en Node y las líneas que guardó el
   * panel— dan byte por byte lo mismo para el mismo peso y el mismo estilo.
   */
  for (const estilo of ESTILOS_DE_BASCULA) {
    it(`en ${estilo}, la función pura, el aparato y el panel dan los mismos bytes`, () => {
      const jornada = jornadaDePrueba()
      const traza = trazaDe(estilo)
      const vaca = jornada.vacas[0]
      if (vaca === undefined) {
        throw new Error('La jornada de prueba tiene que traer animales.')
      }

      /** Lo que dice la función pura para el peso de la verdad, ya asentado. */
      const esperada = tramaDePeso(estilo, {
        kilos: vaca.kilos,
        estable: true,
        tipoDePeso: 'neto',
      })

      /** Lo que dice el aparato de R-54 en el instante en que se asienta. */
      const desdeMs = vaca.subeEn ?? 0
      const subidaMs = Math.max(1, (vaca.seAsientaEn ?? desdeMs) - desdeMs)
      const aparato = crearAparatoEmulado({
        estilo,
        semilla: semillaDelCable(jornada, vaca.id),
        peso: vaca.kilos,
        graduacionGramos: 1,
        intervaloMs: 100,
        pasoMs: 25,
        subidaMs,
        asentamientoMs: 0,
        bajadaEnMs: subidaMs + 100,
        duracionMs: subidaMs + 500,
        probabilidadDeBasura: 0,
      })
      const delAparato =
        estilo === 'pregunta-respuesta'
          ? aparato.recibir(new Uint8Array([0x50, 0x0d, 0x0a]), subidaMs)
          : aparato.tramasEn(subidaMs)

      /** Lo que guardó el panel: la línea asentada de ese animal. */
      const linea = traza.lineas.find(
        (candidata) =>
          candidata.animalId === vaca.id &&
          candidata.texto === decodificarBytes(esperada).replace(/\r/g, '\\r').replace(/\n/g, '\\n'),
      )
      if (linea === undefined) {
        throw new Error(`El panel de ${estilo} no guardó la trama estable del primer animal.`)
      }

      /** Los tres caminos dan byte por byte lo mismo. */
      expect([...linea.bytes]).toEqual([...esperada])
      expect(delAparato.some((trama) => [...trama].join(',') === [...esperada].join(','))).toBe(true)
      expect(linea.hex).toBe(hexadecimalDeBytes(esperada))

      /** Y el intérprete de R-53 lo lee como el peso de la verdad. */
      const lectura = lecturaDelCableDe(traza, vaca.id, Number.MAX_SAFE_INTEGER)
      expect(lectura?.lectura.kilos).toBe(vaca.kilos)
    })
  }

  it('el hexadecimal de una trama es el de sus bytes, en mayúsculas y con espacio', () => {
    const bytes = tramaDePeso('flujo-continuo', { kilos: '352.5', estable: true })
    expect(hexadecimalDeBytes(bytes)).toBe('51 2C 33 35 32 2E 35 2C 6B 67 0D 0A')
  })

  /**
   * La parte pura se usa en el navegador, así que no puede arrastrar nada de
   * Node. Se revisa el texto del archivo, que es lo mismo que revisar el import.
   */
  it('el armado de las tramas no importa nada de Node ni el puerto serial', () => {
    const ruta = fileURLToPath(new URL('../src/basculas/tramas.ts', import.meta.url))
    const fuente = readFileSync(ruta, { encoding: 'utf-8' })
    const imports = [...fuente.matchAll(/^import .*from '([^']+)'/gm)].map(
      (coincidencia) => coincidencia[1] ?? '',
    )

    expect(imports.length).toBeGreaterThan(0)
    for (const modulo of imports) {
      expect(modulo.startsWith('node:')).toBe(false)
      expect(modulo).not.toBe('serialport')
      expect(modulo).not.toBe('@serialport/binding-mock')
      expect(modulo.startsWith('three')).toBe(false)
    }
  })
})

describe('dos animales encima de la plataforma', () => {
  it('el cable suma los dos pesos, como la plataforma de verdad', () => {
    const jornada = construirJornada(corridaDePrueba(), DIA_DE_PESAJE, {
      fallas: { dosAnimales: 1 },
    })
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')

    /** El emulador de sesión dice quién se sumó y a quién. */
    const sumado = jornada.vacas.find((vaca) => vaca.consumidoPor !== null)
    expect(sumado).toBeDefined()
    const anfitrion = jornada.vacas.find((vaca) => vaca.id === sumado?.consumidoPor)
    expect(anfitrion).toBeDefined()
    if (sumado === undefined || anfitrion === undefined) {
      throw new Error('La falla tiene que decir quién se sumó y a quién.')
    }

    /**
     * El peso que el cable lee del anfitrión es la suma: si solo dijera su
     * propio peso, el cable estaría inventando una plataforma que no existe.
     */
    const suya = traza.lecturas.find((lectura) => lectura.animalId === anfitrion.id)
    expect(suya).toBeDefined()
    const esperado = (Number(anfitrion.kilos) + Number(sumado.kilos)).toFixed(3)
    expect(suya?.lectura.kilos).toBe(esperado)

    /** El animal que se sumó no tiene lectura propia: su peso entró en la suma. */
    expect(traza.lecturas.some((lectura) => lectura.animalId === sumado.id)).toBe(false)
  })
})

describe('un animal que nunca se asentó no entrega peso por el cable', () => {
  /**
   * Un animal que se va sin que el número se fije (falla `sin-asentar` de R-59)
   * sube todo su paso por la plataforma: el cable no tiene dónde verlo quieto.
   * El caso filoso es justo el instante en que termina la subida: si la bajada
   * del aparato empieza un milímetro después, ese instante cae en el tramo
   * estable y sale un `measured` de un animal que nunca se asentó.
   */
  function jornadaSinAsentar(): { readonly jornada: Jornada; readonly queNuncaSeAsento: string } {
    const base = jornadaDePrueba()
    const original = base.vacas[0]
    if (original === undefined) {
      throw new Error('La jornada de prueba tiene que traer animales.')
    }
    const subeEn = base.inicioMs + 5000
    /** Múltiplo de 100 (flujo) y de 200 (pregunta y respuesta): el instante exacto existe. */
    const pasoPorLaPlataformaMs = 1600
    const bajaEn = subeEn + pasoPorLaPlataformaMs

    const vaca = {
      ...original,
      kilos: '352.500',
      kilosMostrados: null,
      fallas: ['sin-asentar'],
      consumidoPor: null,
      saleDelCorralEn: subeEn - 2600,
      subeEn,
      seAsientaEn: null,
      bajaEn,
      saleEn: bajaEn + 1700,
      seRegreso: false,
    }

    return {
      jornada: { ...base, vacas: [vaca], ocupaciones: [] },
      queNuncaSeAsento: vaca.id,
    }
  }

  for (const estilo of ESTILOS_DE_BASCULA) {
    it(`en ${estilo}, con un paso por la plataforma múltiplo de 200 ms, no hay lecturas`, () => {
      const { jornada, queNuncaSeAsento } = jornadaSinAsentar()
      const traza = construirTrazaDelCable(jornada, estilo)

      /** El cable habló: el panel no está vacío por falta de bytes. */
      expect(traza.lineas.length).toBeGreaterThan(0)
      expect(traza.lineas.every((linea) => linea.animalId === queNuncaSeAsento)).toBe(true)

      /** Pero nunca dio un peso: el animal se movía todo el tiempo que estuvo arriba. */
      expect(traza.lecturas).toHaveLength(0)
      expect(traza.descartes.length).toBeGreaterThan(0)
      expect(lecturaDelCableDe(traza, queNuncaSeAsento, Number.MAX_SAFE_INTEGER)).toBeNull()
    })
  }
})

describe('el panel no inventa lo que el cable no mandó', () => {  it('un animal que se regresó de la manga no tiene bytes', () => {
    const jornada = construirJornada(corridaDePrueba(), DIA_DE_PESAJE, {
      fallas: { seRegresa: 1 },
    })
    const idDelQueNoSubio = jornada.vacas.find((vaca) => vaca.subeEn === null)?.id
    expect(idDelQueNoSubio).toBeDefined()

    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')
    expect(traza.lineas.some((linea) => linea.animalId === idDelQueNoSubio)).toBe(false)
    expect(traza.lecturas.some((lectura) => lectura.animalId === idDelQueNoSubio)).toBe(false)
  })

  it('antes del primer animal el panel no tiene nada que mostrar', () => {
    const jornada = jornadaDePrueba()
    const traza = trazaDe('flujo-continuo')
    const ventana = ventanaDelCable(traza, jornada.inicioMs)

    expect(ventana.lineas).toHaveLength(0)
    expect(ventana.lecturas).toHaveLength(0)
    expect(ventana.totalDeLineas).toBe(0)
    /** Pero los totales del día ya se conocen: el panel sabe cuánto falta. */
    expect(traza.lineas.length).toBeGreaterThan(0)
  })

  it('la ventana crece con el reloj y conserva solo lo último', () => {
    const jornada = jornadaDePrueba()
    const traza = trazaDe('flujo-continuo')

    const alPrincipio = ventanaDelCable(traza, jornada.inicioMs + 1000)
    const alFinal = ventanaDelCable(traza, jornada.finMs)

    expect(alFinal.totalDeLineas).toBeGreaterThan(alPrincipio.totalDeLineas)
    expect(alFinal.totalDeLecturas).toBe(KILOS_DE_LA_VERDAD.length)
    expect(alFinal.lineas.length).toBeLessThanOrEqual(18)
    /** Lo que se ve son las últimas, no las primeras: la lista se desplaza. */
    const ultimaDelPanel = alFinal.lineas[alFinal.lineas.length - 1]
    expect(ultimaDelPanel).toBeDefined()
    expect(ultimaDelPanel?.indice).toBeGreaterThan(0)
    expect(alFinal.lineas[0]?.indice).toBeGreaterThan(0)
  })

  it('el intérprete del panel es el de R-53: un perfil, las mismas tramas', () => {
    const perfil: PerfilValidado = perfilDeEstilo('paquete-con-estable')
    const interprete = crearInterprete(perfil, {
      referenciaInstrumento: 'prueba',
      reloj: () => new Date('2026-04-03T12:00:00.000Z'),
    })
    const resultado = interprete.empujar(
      tramaDePeso('paquete-con-estable', { kilos: '352.5', estable: true, tipoDePeso: 'bruto' }),
    )

    expect(resultado.lecturas).toHaveLength(1)
    expect(resultado.lecturas[0]?.kilos).toBe('352.500')
    /** El único estilo que dice neto o bruto lo dice, y se guarda tal cual. */
    expect(resultado.lecturas[0]?.tipoDePeso).toBe('bruto')
  })
})
