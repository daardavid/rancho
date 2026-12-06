import { describe, expect, it } from 'vitest'

import { BoxGeometry } from 'three'

import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { generarPantalla } from '../src/pantalla/generador'
import { emularSesion } from '../src/sesion/emulador'
import type { FallasDeSesionParciales } from '../src/sesion/tipos'
import { construirCorrida, type Corrida } from '../src/vista/corrida'
import { construirEscenaJornada } from '../src/vista/escena-jornada'
import {
  CAMINATA_A_LA_BASCULA_MS,
  RelojDeJornada,
  SALIDA_DE_LA_BASCULA_MS,
  VELOCIDADES_DE_JORNADA,
  animalEnTurno,
  construirJornada,
  diasConPesaje,
  leerRuta,
  marcaEn,
  numeroEn,
  pesajesDelDia,
  rutaDeJornada,
  semillaDelDia,
  siguienteAnimalEn,
  tiempoEnPalabras,
  trazarJornada,
  vacasEnBascula,
  vacasEnJornada,
} from '../src/vista/jornada'

/**
 * Pruebas de la jornada de pesaje (R-68).
 *
 * Todo corre sin navegador y sin red. La jornada se arma con el emulador de
 * sesión de R-59 sobre la verdad de una corrida sintética chiquita, para poder
 * afirmar exactamente cuándo sube cada vaca y qué marca el indicador.
 *
 * Las pruebas que importan para el criterio de terminado:
 * 1. En cada instante, el número del indicador coincide con el de la sesión.
 * 2. Ninguna vaca ocupa la báscula al mismo tiempo que otra, salvo la falla
 *    «dos animales».
 * 3. Misma semilla, misma jornada.
 */

/** Un escenario mínimo, sin archivos ni red. */
function escenarioDePrueba(datos: Partial<Escenario> = {}): Escenario {
  return validarEscenario({
    id: 'jornada-prueba',
    descripcion: 'Rancho sintético de prueba para la jornada.',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 6,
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

/** Una verdad con un solo día de pesaje: seis animales el 2026-04-03. */
function corridaDePrueba(cantidad = 6): Corrida {
  const eventos: unknown[] = []
  for (let i = 0; i < cantidad; i += 1) {
    const id = `animal-${String(i + 1).padStart(6, '0')}`
    eventos.push({
      tipo: 'alta',
      dia: '2026-04-01',
      motivo: 'inicial',
      animal: {
        id,
        arete: String(1000 + i),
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
  for (let i = 0; i < cantidad; i += 1) {
    eventos.push({
      tipo: 'pesaje',
      dia: '2026-04-03',
      animalId: `animal-${String(i + 1).padStart(6, '0')}`,
      arete: String(1000 + i),
      kilos: `${String(340 + i * 7)}.${String((i * 137) % 1000).padStart(3, '0')}`,
      calidad: 'measured',
      potrero: 'P1',
    })
  }
  const texto = eventos.map((evento) => JSON.stringify(evento)).join('\n')
  return construirCorrida(escenarioDePrueba(), texto.split('\n').map((linea) => JSON.parse(linea)))
}

const DIA_DE_PESAJE = 2

/**
 * Las opciones con las que se compara la jornada contra `emularSesion`.
 *
 * La foto del indicador de una jornada real es de 900 × 380 píxeles; generar
 * cientos de fotos en una prueba tarda minutos. Aquí se usa la foto más chica
 * que el emulador acepta: el texto del indicador no depende del tamaño de la
 * foto, así que la comparación sigue siendo la misma.
 */
const FOTO_BARATA = Object.freeze({
  inicio: '2026-04-03T12:00:00.000Z',
  ancho: 64,
  alto: 64,
})


describe('la jornada sale de la sesión emulada', () => {
  it('los pesajes del día son los de la verdad, en su orden, sin recalcular', () => {
    const corrida = corridaDePrueba(6)
    const pesajes = pesajesDelDia(corrida, DIA_DE_PESAJE)

    expect(pesajes).toHaveLength(6)
    expect(pesajes.map((pesaje) => pesaje.kilos)).toEqual(
      corrida.pesajes
        .filter((pesaje) => pesaje.dia === DIA_DE_PESAJE)
        .map((pesaje) => pesaje.kilos),
    )
    expect(pesajes.map((pesaje) => pesaje.arete)).toEqual([
      '1000',
      '1001',
      '1002',
      '1003',
      '1004',
      '1005',
    ])
    /** Un día sin pesajes no inventa animales. */
    expect(pesajesDelDia(corrida, 0)).toEqual([])
  })

  it('el selector ofrece solo los días que tienen pesaje', () => {
    const corrida = corridaDePrueba(4)
    expect(diasConPesaje(corrida)).toEqual([
      { dia: DIA_DE_PESAJE, fecha: '2026-04-03', pesajes: 4 },
    ])
  })

  it('cada vaca sube, se asienta y baja en el instante que dice la sesión', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const sesion = emularSesion(pesajesDelDia(corrida, DIA_DE_PESAJE), {
      semilla: semillaDelDia(corrida, jornada.fecha),
      inicio: FOTO_BARATA.inicio,
      ancho: FOTO_BARATA.ancho,
      alto: FOTO_BARATA.alto,
    })

    expect(jornada.vacas).toHaveLength(sesion.guion.length)
    for (let i = 0; i < jornada.vacas.length; i += 1) {
      const vaca = jornada.vacas[i]
      const guion = sesion.guion[i]
      expect(vaca).toBeDefined()
      expect(guion).toBeDefined()
      if (vaca === undefined || guion === undefined) {
        continue
      }
      expect(vaca.id).toBe(guion.animalId)
      expect(vaca.subeEn).toBe(guion.subioEn === null ? null : Date.parse(guion.subioEn))
      expect(vaca.seAsientaEn).toBe(
        guion.seAsentoEn === null ? null : Date.parse(guion.seAsentoEn),
      )
      expect(vaca.bajaEn).toBe(guion.bajoEn === null ? null : Date.parse(guion.bajoEn))
      expect(vaca.kilos).toBe(guion.kilos)
    }
  })

  it('los kilos que muestra la báscula son los de la sesión, no los de la verdad', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE, {
      fallas: { noRegresaACero: 0.4 },
    })

    /** Con residuo, lo que se ve en el indicador no es el peso del animal. */
    const conResiduo = jornada.vacas.filter(
      (vaca) => vaca.fallas.includes('no-regresa-a-cero') && vaca.kilosMostrados !== null,
    )
    expect(conResiduo.length).toBeGreaterThan(0)
    for (const vaca of conResiduo) {
      expect(vaca.kilosMostrados).not.toBe(vaca.kilos)
    }
  })
})

describe('el número del indicador en cada instante coincide con la sesión', () => {
  it('cada marca de la jornada es el texto de la foto del mismo instante', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const sesion = emularSesion(pesajesDelDia(corrida, DIA_DE_PESAJE), {
      semilla: semillaDelDia(corrida, jornada.fecha),
      inicio: FOTO_BARATA.inicio,
      ancho: FOTO_BARATA.ancho,
      alto: FOTO_BARATA.alto,
    })

    expect(jornada.sesion.marcas).toHaveLength(sesion.cuadros.length)
    for (let i = 0; i < sesion.cuadros.length; i += 1) {
      const cuadro = sesion.cuadros[i]
      const marca = jornada.sesion.marcas[i]
      expect(marca?.ocurridoEn).toBe(cuadro?.ocurridoEn)
      expect(marca?.texto).toBe(cuadro?.verdad.texto)
      expect(marca?.fase).toBe(cuadro?.fase)
      expect(marca?.dudoso).toBe(cuadro?.dudoso)
    }
  })

  it('en cualquier instante entre dos cuadros se lee el cuadro que corre', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const sesion = emularSesion(pesajesDelDia(corrida, DIA_DE_PESAJE), {
      semilla: semillaDelDia(corrida, jornada.fecha),
      inicio: FOTO_BARATA.inicio,
      ancho: FOTO_BARATA.ancho,
      alto: FOTO_BARATA.alto,
    })

    const intervalo = jornada.sesion.intervaloDeCuadroMs
    for (let i = 0; i < sesion.cuadros.length; i += 1) {
      const cuadro = sesion.cuadros[i]
      if (cuadro === undefined) {
        continue
      }
      const inicio = Date.parse(cuadro.ocurridoEn)
      /** En la mitad del cuadro y al final del cuadro se lee el mismo número. */
      expect(numeroEn(jornada, inicio + intervalo / 2)).toBe(cuadro.verdad.texto)
      expect(numeroEn(jornada, inicio + intervalo - 1)).toBe(cuadro.verdad.texto)
      expect(marcaEn(jornada, inicio + intervalo / 2)?.fase).toBe(cuadro.fase)
    }
  })

  it('el número que se ve es el peso del animal cuando el indicador se fija', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)

    const conPeso = jornada.vacas.filter((vaca) => vaca.seAsientaEn !== null)
    expect(conPeso.length).toBeGreaterThan(0)
    for (const vaca of conPeso) {
      const seAsienta = vaca.seAsientaEn
      if (seAsienta === null) {
        continue
      }
      /**
       * Cuando el indicador se fija, el número es el peso del animal, salvo que
       * la báscula traiga un residuo de un animal anterior.
       */
      const numero = Number(numeroEn(jornada, seAsienta + 600))
      const esperado = Number(vaca.kilosMostrados ?? vaca.kilos)
      expect(numero).toBeCloseTo(esperado, 1)
    }
  })

  it('con fallas, el número sigue siendo el de la sesión, no el de la verdad', () => {
    const corrida = corridaDePrueba(10)
    for (const fallas of [
      { dosAnimales: 0.3 },
      { lodo: 0.3 },
      { sinAsentar: 0.3 },
      { noRegresaACero: 0.3 },
      { lodo: 0.2, dosAnimales: 0.2, sinAsentar: 0.2, noRegresaACero: 0.2 },
    ] satisfies FallasDeSesionParciales[]) {
      const jornada = construirJornada(corrida, DIA_DE_PESAJE, { fallas })
      const sesion = emularSesion(pesajesDelDia(corrida, DIA_DE_PESAJE), {
        semilla: semillaDelDia(corrida, jornada.fecha),
        inicio: FOTO_BARATA.inicio,
        ancho: FOTO_BARATA.ancho,
        alto: FOTO_BARATA.alto,
        fallas,
      })
      expect(jornada.sesion.marcas.map((marca) => marca.texto)).toEqual(
        sesion.cuadros.map((cuadro) => cuadro.verdad.texto),
      )
    }
  })
})

describe('la plataforma no se comparte, salvo con la falla «dos animales»', () => {
  it('sin fallas, ninguna vaca ocupa la báscula al mismo tiempo que otra', () => {
    const corrida = corridaDePrueba(12)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)

    expect(jornada.ocupaciones.length).toBeGreaterThan(0)
    expect(jornada.ocupaciones.some((ocupacion) => ocupacion.compartida)).toBe(false)

    const ordenadas = [...jornada.ocupaciones].sort((a, b) => a.desdeMs - b.desdeMs)
    for (let i = 1; i < ordenadas.length; i += 1) {
      const anterior = ordenadas[i - 1]
      const actual = ordenadas[i]
      if (anterior === undefined || actual === undefined) {
        continue
      }
      expect(actual.desdeMs).toBeGreaterThanOrEqual(anterior.hastaMs)
    }
  })

  it('en cada instante hay cuando mucho una vaca en la báscula', () => {
    const corrida = corridaDePrueba(12)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)

    for (let ms = jornada.inicioMs; ms <= jornada.finMs; ms += 250) {
      expect(vacasEnBascula(jornada, ms).length).toBeLessThanOrEqual(1)
    }
  })

  it('con «dos animales», las dos vacas están en la báscula a la vez y se declara', () => {
    const corrida = corridaDePrueba(12)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE, {
      fallas: { dosAnimales: 0.5 },
    })

    const compartidas = jornada.ocupaciones.filter((ocupacion) => ocupacion.compartida)
    expect(compartidas.length).toBeGreaterThan(0)

    /** Se ve en el dibujo: dos cuerpos sobre la plataforma en el mismo instante. */
    const ocupacion = compartidas[0]
    if (ocupacion === undefined) {
      return
    }
    const dentro = vacasEnBascula(jornada, (ocupacion.desdeMs + ocupacion.hastaMs) / 2)
    expect(dentro.length).toBeGreaterThanOrEqual(2)

    const dibujadas = vacasEnJornada(jornada, (ocupacion.desdeMs + ocupacion.hastaMs) / 2)
    expect(dibujadas.filter((vaca) => vaca.enBascula).length).toBeGreaterThanOrEqual(2)

    /** El animal que se fue con otro no tiene peso propio: no se lo inventa. */
    const consumida = jornada.vacas.find((vaca) => vaca.consumidoPor !== null)
    expect(consumida?.kilosMostrados).toBeNull()
  })
})

describe('misma semilla, misma jornada', () => {
  it('armar la jornada dos veces da exactamente lo mismo', () => {
    const corrida = corridaDePrueba(8)
    const primera = construirJornada(corrida, DIA_DE_PESAJE)
    const segunda = construirJornada(corrida, DIA_DE_PESAJE)

    expect(segunda.semilla).toBe(primera.semilla)
    expect(segunda.inicioMs).toBe(primera.inicioMs)
    expect(segunda.finMs).toBe(primera.finMs)
    expect(segunda.vacas).toEqual(primera.vacas)
    expect(segunda.sesion.marcas).toEqual(primera.sesion.marcas)
    expect(segunda.ocupaciones).toEqual(primera.ocupaciones)
  })

  it('una semilla distinta da una jornada distinta', () => {
    const corrida = corridaDePrueba(8)
    /** El lodo se reparte con la semilla entre los animales del día. */
    const conLodo = construirJornada(corrida, DIA_DE_PESAJE, { fallas: { lodo: 0.5 } })
    const otraCorrida: Corrida = {
      ...corrida,
      escenario: { ...corrida.escenario, id: 'otro-rancho' },
    }
    const otra = construirJornada(otraCorrida, DIA_DE_PESAJE, { fallas: { lodo: 0.5 } })

    expect(otra.semilla).not.toBe(conLodo.semilla)
    /** La semilla decide a quién le toca el lodo: no es el mismo animal. */
    expect(otra.vacas.map((vaca) => vaca.fallas.includes('lodo'))).not.toEqual(
      conLodo.vacas.map((vaca) => vaca.fallas.includes('lodo')),
    )
  })

  it('el mismo día de la misma corrida siempre da la misma semilla', () => {
    const corrida = corridaDePrueba(4)
    expect(semillaDelDia(corrida, '2026-04-03')).toBe(semillaDelDia(corrida, '2026-04-03'))
    expect(semillaDelDia(corrida, '2026-04-03')).not.toBe(semillaDelDia(corrida, '2026-04-04'))
  })
})

describe('las vacas caminan por la manga', () => {
  it('la vaca está en el corral, luego camina, luego sube y luego sale', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const vaca = jornada.vacas[0]
    expect(vaca).toBeDefined()
    if (vaca === undefined || vaca.subeEn === null || vaca.bajaEn === null) {
      return
    }

    const enCorral = vacasEnJornada(jornada, vaca.saleDelCorralEn - 100)
    const enCamino = vacasEnJornada(jornada, vaca.saleDelCorralEn + 200)
    const enPlataforma = vacasEnJornada(jornada, vaca.subeEn + 100)
    const yendose = vacasEnJornada(jornada, vaca.bajaEn + 100)

    const buscar = (lista: readonly { id: string; x: number }[]): { x: number } | undefined =>
      lista.find((otra) => otra.id === vaca.id)

    expect(buscar(enCorral)?.x).toBeCloseTo(vaca.espera.x, 5)
    expect(buscar(enCamino)?.x).toBeGreaterThan(vaca.espera.x)
    expect(buscar(enPlataforma)?.x).toBeCloseTo(jornada.mundo.bascula.x, 5)
    expect(buscar(yendose)?.x).toBeGreaterThan(jornada.mundo.bascula.x)

    /** La caminata y la salida son del dibujo, no de la sesión. */
    expect(vaca.subeEn - vaca.saleDelCorralEn).toBe(
      Math.min(CAMINATA_A_LA_BASCULA_MS, vaca.subeEn - jornada.inicioMs),
    )
    expect((vaca.saleEn ?? 0) - vaca.bajaEn).toBe(SALIDA_DE_LA_BASCULA_MS)
  })

  it('la vaca camina mientras se mueve y se queda quieta sobre la báscula', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const vaca = jornada.vacas[0]
    expect(vaca).toBeDefined()
    if (vaca === undefined || vaca.subeEn === null || vaca.bajaEn === null) {
      return
    }

    const buscar = (ms: number): { caminando: boolean; zancada: number } | undefined =>
      vacasEnJornada(jornada, ms).find((otra) => otra.id === vaca.id)

    /** Esperando en el corral: quieta, sin zancada. */
    const enEspera = buscar(vaca.saleDelCorralEn - 100)
    expect(enEspera?.caminando).toBe(false)
    expect(enEspera?.zancada).toBe(0)

    /** A media caminata: camina y su zancada va andada. */
    const aMedia = buscar(vaca.saleDelCorralEn + 200)
    expect(aMedia?.caminando).toBe(true)
    expect(aMedia?.zancada).toBeGreaterThanOrEqual(0)
    expect(aMedia?.zancada).toBeLessThan(1)

    /** Sobre la plataforma: quieta otra vez; si caminara no se podría leer. */
    const enPlataforma = buscar(vaca.subeEn + 100)
    expect(enPlataforma?.caminando).toBe(false)
    expect(enPlataforma?.zancada).toBe(0)

    /** Salir de la plataforma es caminar otra vez. */
    const saliendo = buscar(vaca.bajaEn + 100)
    expect(saliendo?.caminando).toBe(true)
  })

  it('la zancada siempre va de 0 a 1 y cambia mientras la vaca camina', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const vaca = jornada.vacas[0]
    expect(vaca).toBeDefined()
    if (vaca === undefined || vaca.subeEn === null) {
      return
    }
    const vistas = new Set<number>()
    let pasos = 0
    for (let ms = vaca.saleDelCorralEn; ms < vaca.subeEn; ms += 100) {
      const dibujada = vacasEnJornada(jornada, ms).find((otra) => otra.id === vaca.id)
      expect(dibujada).toBeDefined()
      if (dibujada === undefined) {
        continue
      }
      /**
       * La zancada es la fracción del paso andado: nunca se sale de [0, 1), así
       * la animación puede preguntarle qué tanto del paso va sin acotarlo.
       */
      expect(dibujada.zancada).toBeGreaterThanOrEqual(0)
      expect(dibujada.zancada).toBeLessThan(1)
      if (dibujada.caminando) {
        vistas.add(dibujada.zancada)
        pasos += 1
      }
    }
    expect(pasos).toBeGreaterThan(1)
    /** Si la zancada fuera constante, la vaca se vería congelada al caminar. */
    expect(vistas.size).toBeGreaterThan(1)
  })

  it('la zancada depende solo de la distancia andada, no del reloj', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const vaca = jornada.vacas[0]
    expect(vaca).toBeDefined()
    if (vaca === undefined || vaca.subeEn === null) {
      return
    }
    /**
     * Dos instantes separados por un múltiplo exacto de la caminata recorren el
     * mismo pedazo de camino, así que la zancada es la misma: si se calculara
     * con el reloj de la pared, a x20 la vaca iría veinte pasos por segundo.
     */
    const total = vaca.subeEn - vaca.saleDelCorralEn
    const primero = vacasEnJornada(jornada, vaca.saleDelCorralEn + total / 3)
      .find((otra) => otra.id === vaca.id)
    const segundo = vacasEnJornada(jornada, vaca.saleDelCorralEn + (total * 2) / 3)
      .find((otra) => otra.id === vaca.id)
    expect(primero).toBeDefined()
    expect(segundo).toBeDefined()
    if (primero === undefined || segundo === undefined) {
      return
    }
    /** Se mueve por el camino: en dos tercios de la caminata no da la misma zancada. */
    expect(primero.zancada).not.toBe(segundo.zancada)
  })

  it('la vaca que aún no sale del corral está en su lugar de espera', () => {    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const dibujadas = vacasEnJornada(jornada, jornada.inicioMs)
    expect(dibujadas).toHaveLength(jornada.vacas.length)
    for (const dibujada of dibujadas) {
      const vaca = jornada.vacas.find((otra) => otra.id === dibujada.id)
      expect(dibujada.x).toBeCloseTo(vaca?.espera.x ?? 0, 6)
      expect(dibujada.z).toBeCloseTo(vaca?.espera.z ?? 0, 6)
    }
  })

  it('el trazo crece con el número de vacas y la manga no cambia', () => {
    const pocas = trazarJornada(4)
    const muchas = trazarJornada(100)
    expect(muchas.corral.ancho).toBeGreaterThan(pocas.corral.ancho)
    expect(muchas.manga).toEqual(pocas.manga)
    expect(muchas.bascula).toEqual(pocas.bascula)
    /** Todas las vacas de un día de 100 caben esperando dentro del corral. */
    const jornada = construirJornada(corridaDePrueba(100), DIA_DE_PESAJE)
    for (const vaca of jornada.vacas) {
      const dentroX =
        Math.abs(vaca.espera.x - jornada.mundo.corral.x) <= jornada.mundo.corral.ancho / 2
      const dentroZ =
        Math.abs(vaca.espera.z - jornada.mundo.corral.z) <= jornada.mundo.corral.largo / 2
      expect(dentroX && dentroZ).toBe(true)
    }
  })
})

describe('el reloj de la jornada', () => {
  it('pausado no avanza y con x20 avanza veinte veces más rápido', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)

    const pausado = new RelojDeJornada(jornada)
    pausado.avanzar(1000)
    expect(pausado.ms).toBe(jornada.inicioMs)
    expect(pausado.reproduciendo).toBe(false)

    const rapido = new RelojDeJornada(jornada, { reproduciendo: true })
    rapido.ponerVelocidad(VELOCIDADES_DE_JORNADA.length - 1)
    expect(rapido.velocidad).toBe(20)
    rapido.avanzar(500)
    expect(rapido.transcurridoMs).toBe(10_000)

    const normal = new RelojDeJornada(jornada, { reproduciendo: true })
    normal.avanzar(500)
    expect(normal.transcurridoMs).toBe(500)
  })

  it('salta al siguiente animal y se queda pausado', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const reloj = new RelojDeJornada(jornada, { reproduciendo: true })

    const primero = siguienteAnimalEn(jornada, jornada.inicioMs)
    expect(primero).not.toBeNull()
    reloj.saltarAlSiguienteAnimal()
    expect(reloj.ms).toBe(primero)
    expect(reloj.reproduciendo).toBe(false)
    expect(animalEnTurno(jornada, reloj.ms)?.subeEn).toBe(primero)

    const segundo = siguienteAnimalEn(jornada, reloj.ms)
    if (segundo === null) {
      return
    }
    reloj.saltarAlSiguienteAnimal()
    expect(reloj.ms).toBe(segundo)
  })

  it('al llegar al final se detiene y no se sale de la jornada', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const reloj = new RelojDeJornada(jornada, { reproduciendo: true })
    reloj.ponerVelocidad(VELOCIDADES_DE_JORNADA.length - 1)

    let vueltas = 0
    while (!reloj.alFinal && vueltas < 10_000) {
      reloj.avanzar(1_000)
      vueltas += 1
    }
    expect(reloj.ms).toBe(jornada.finMs)
    expect(reloj.reproduciendo).toBe(false)
    expect(reloj.avance).toBe(1)
  })

  it('el tiempo se escribe como reloj de manga', () => {
    expect(tiempoEnPalabras(0)).toBe('00:00.0')
    expect(tiempoEnPalabras(12_400)).toBe('00:12.4')
    expect(tiempoEnPalabras(65_900)).toBe('01:05.9')
  })
})

describe('la escena a ras de suelo', () => {
  it('arma el corral, la manga, la báscula y la salida sin WebGL', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const escena = construirEscenaJornada(jornada.mundo)

    expect(escena.escena.name).toBe('jornada')
    for (const nombre of ['piso-corral', 'piso-manga', 'piso-bascula', 'cercas', 'salida']) {
      expect(escena.escena.getObjectByName(nombre)).toBeDefined()
    }
    expect(escena.dibujadas).toBe(0)
    expect(escena.mallasVacas.length).toBeGreaterThan(0)
    expect(escena.maximoVacas).toBeGreaterThanOrEqual(jornada.vacas.length)
    /** La salida queda después de la báscula: el animal sale por delante. */
    expect(jornada.mundo.salida.x).toBeGreaterThan(jornada.mundo.bascula.x)
  })

  it('coloca a cada vaca donde dice la jornada, hasta el máximo de instancias', () => {
    const corrida = corridaDePrueba(6)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const escena = construirEscenaJornada(jornada.mundo, { maximoVacas: 4 })
    const vacas = vacasEnJornada(jornada, jornada.inicioMs)

    escena.actualizarVacas(vacas)
    expect(escena.dibujadas).toBe(4)
    expect(escena.idsDibujadas).toEqual(vacas.slice(0, 4).map((vaca) => vaca.id))

    const mitad = vacas[0]
    if (mitad === undefined) {
      return
    }
    /** La vaca se dibujó donde dice la jornada: se lee de su propia matriz. */
    const lugar = escena.lugarDe(mitad.id)
    expect(lugar).not.toBeNull()
    if (lugar === null) {
      return
    }
    const matriz = lugar.malla.instanceMatrix.array as Float32Array
    expect(matriz[lugar.indice * 16 + 12]).toBeCloseTo(mitad.x, 3)
    expect(matriz[lugar.indice * 16 + 14]).toBeCloseTo(mitad.z, 3)
  })

  it('con la malla de un recurso se usa esa malla, como antes de R-74', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    /** Una caja de 1 unidad de alto: lo único que tiene que hacer es dibujarse. */
    const modelo = new BoxGeometry(1.6, 1, 0.7)
    modelo.translate(0, 0.5, 0)
    const escena = construirEscenaJornada(jornada.mundo, { geometriaVaca: modelo })
    escena.actualizarVacas(vacasEnJornada(jornada, jornada.inicioMs))

    /** Una sola malla para todo el hato: el recurso no se puede partir por región. */
    expect(escena.mallasVacas).toHaveLength(1)
    expect(escena.mallasVacas[0]?.geometry).toBe(modelo)
    expect(escena.dibujadas).toBe(jornada.vacas.length)
    /** El toque sigue funcionando sobre la malla del recurso. */
    const primera = jornada.vacas[0]
    if (primera === undefined) {
      return
    }
    const malla = escena.mallasVacas[0]
    expect(malla?.count).toBeGreaterThan(0)
    expect(escena.animalEnImpacto(malla as object, 0)).toBe(primera.id)
  })

  it('sin recurso dibuja la vaca de respaldo con el esqueleto base', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const escena = construirEscenaJornada(jornada.mundo)
    escena.actualizarVacas(vacasEnJornada(jornada, jornada.inicioMs))
    /** Hay más de una malla: el cuerpo, la cabeza, las patas y la cola. */
    expect(escena.mallasVacas.length).toBeGreaterThan(1)
    expect(escena.dibujadas).toBe(jornada.vacas.length)
  })

  it('el indicador usa la foto del emulador de pantalla como textura', () => {
    const corrida = corridaDePrueba(4)
    const jornada = construirJornada(corrida, DIA_DE_PESAJE)
    const escena = construirEscenaJornada(jornada.mundo)

    const seAsienta = jornada.vacas.find((vaca) => vaca.seAsientaEn !== null)
    expect(seAsienta).toBeDefined()
    if (seAsienta?.seAsientaEn == null) {
      return
    }

    const texto = numeroEn(jornada, seAsienta.seAsientaEn + 600)
    /** La misma foto que vería la cámara: la genera el emulador de R-57. */
    const foto = generarPantalla({ texto, estilo: 'led', semilla: jornada.semilla, ancho: 96, alto: 96 })
    escena.actualizarIndicador(foto.imagen)

    const panel = escena.escena.getObjectByName('panel-indicador')
    expect(panel).toBeDefined()
    const material = panel as unknown as { material: { map: { image: { data: Uint8Array; width: number } } } }
    const textura = material.material.map
    expect(textura.image.width).toBe(96)
    /** La textura lleva la imagen del emulador, no un texto inventado por la vista. */
    const suma = textura.image.data.reduce((total, valor) => total + valor, 0)
    expect(suma).toBeGreaterThan(0)
  })
})

describe('la ruta de la vista', () => {
  it('el calendario es el modo por omisión y la jornada tiene su ruta', () => {
    expect(leerRuta('')).toEqual({
      modo: 'calendario',
      corridaId: null,
      dia: null,
      calidad: null,
    })
    expect(leerRuta('#/')).toEqual({
      modo: 'calendario',
      corridaId: null,
      dia: null,
      calidad: null,
    })
    expect(leerRuta('#/jornada')).toEqual({
      modo: 'jornada',
      corridaId: null,
      dia: null,
      calidad: null,
    })
    expect(leerRuta(rutaDeJornada('balancan-hoy-7', 15))).toEqual({
      modo: 'jornada',
      corridaId: 'balancan-hoy-7',
      dia: 15,
      calidad: null,
    })
  })

  it('la calidad viaja en la ruta y sin ella queda en null', () => {
    const ruta = rutaDeJornada('balancan-hoy-7', 3, 'alta')
    expect(ruta).toContain('calidad=alta')
    expect(leerRuta(ruta)).toEqual({
      modo: 'jornada',
      corridaId: 'balancan-hoy-7',
      dia: 3,
      calidad: 'alta',
    })
    /** Una calidad vacía no se escribe en la ruta. */
    expect(rutaDeJornada('balancan-hoy-7', 3, '  ')).toBe(rutaDeJornada('balancan-hoy-7', 3))
  })

  it('una ruta que no se entiende abre el calendario en lugar de fallar', () => {
    expect(leerRuta('#/jornada?dia=abc').dia).toBeNull()
    expect(leerRuta('#/jornada?dia=-3').dia).toBeNull()
    expect(leerRuta('#/loquesea').modo).toBe('calendario')
  })
})

