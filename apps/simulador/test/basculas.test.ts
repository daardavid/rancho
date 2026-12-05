import { describe, expect, it } from 'vitest'

import {
  crearAparatoEmulado,
  crearLectorDeBascula,
  crearPuertoFalso,
  dejarCorrer,
  perfilDeEstilo,
  type OpcionesDelAparato,
} from '../src/basculas/index'
import type { EstiloDeBascula } from '../src/basculas/perfiles'
import type { EventoDelLector } from '../src/basculas/lector'
import type { PuertoFalso } from '../src/basculas/puerto-falso'
import { crearTemporizadorManual } from './temporizador-manual'

/**
 * La capa universal contra un puerto serial falso (R-54).
 *
 * El puerto es el de `@serialport/binding-mock`, no un mock de funciones: el
 * lector abre un `SerialPortMock` de verdad, `serialport` lee el stream y el
 * intérprete de `@rancho/captura` traduce los bytes. Lo único falso es el
 * cable y el aparato que hay del otro lado.
 */

const RELOJ = (): Date => new Date('2026-05-01T16:00:00.000Z')

type EventoDeLectura = Extract<EventoDelLector, { tipo: 'lectura' }>

type Montaje = {
  readonly puerto: PuertoFalso
  readonly lector: ReturnType<typeof crearLectorDeBascula>
  readonly temporizador: ReturnType<typeof crearTemporizadorManual>
  readonly lecturas: () => readonly EventoDeLectura[]
  readonly descartes: () => readonly string[]
  readonly estados: () => readonly string[]
  /** Corre la corrida entera; en el estilo que se pregunta, pregunta cada 100 ms. */
  readonly correr: (hastaMs?: number) => Promise<void>
}

async function montar(
  estilo: EstiloDeBascula,
  opciones: Omit<OpcionesDelAparato, 'estilo'>,
  reglas: { readonly saltoMaximoGramos?: number; readonly resolucionGramos?: number } = {},
): Promise<Montaje> {
  const aparato = crearAparatoEmulado({ estilo, ...opciones })
  const puerto = crearPuertoFalso(aparato)
  const temporizador = crearTemporizadorManual()
  const lector = crearLectorDeBascula({
    perfil: perfilDeEstilo(estilo),
    ruta: puerto.ruta,
    referenciaInstrumento: `ind-${estilo}`,
    reloj: RELOJ,
    fabricarPuerto: puerto.fabricarPuerto,
    reintentoMs: 50,
    reintentosMaximos: 10,
    temporizador,
    reglas,
  })

  await lector.abrir()
  await dejarCorrer()

  const correr = async (hastaMs?: number): Promise<void> => {
    const fin = hastaMs ?? aparato.duracionMs
    if (estilo !== 'pregunta-respuesta') {
      await puerto.reloj.avanzarHasta(fin)
      return
    }

    /** Un indicador que solo contesta no manda nada si nadie pregunta. */
    while (puerto.reloj.ahoraMs() < fin) {
      await puerto.reloj.avanzarHasta(Math.min(puerto.reloj.ahoraMs() + 100, fin))
      lector.preguntar()
      await dejarCorrer()
    }
  }

  return {
    puerto,
    lector,
    temporizador,
    correr,
    lecturas: () =>
      lector
        .eventos()
        .filter((evento): evento is EventoDeLectura => evento.tipo === 'lectura'),
    descartes: () =>
      lector
        .eventos()
        .flatMap((evento) => (evento.tipo === 'descarte' ? [evento.descarte.motivo] : [])),
    estados: () =>
      lector
        .eventos()
        .flatMap((evento) => (evento.tipo === 'conexion' ? [evento.estado] : [])),
  }
}

const ESTILOS: readonly EstiloDeBascula[] = [
  'flujo-continuo',
  'pregunta-respuesta',
  'paquete-con-estable',
]

describe('perfiles de estilo', () => {
  it('tres perfiles distintos, nombrados por estilo y no por marca', () => {
    const perfiles = ESTILOS.map((estilo) => perfilDeEstilo(estilo))
    expect(perfiles.map((perfil) => perfil.id)).toEqual([...ESTILOS])
    expect(new Set(perfiles.map((perfil) => perfil.formato.peso.patron)).size).toBe(3)
    for (const perfil of perfiles) {
      expect(perfil.descripcion).not.toMatch(/ibn|argon|tru-test|gallagher/i)
    }
  })

  it('solo el estilo de paquete dice neto o bruto, y solo el que contesta puede decir estable siempre', () => {
    for (const estilo of ESTILOS) {
      const perfil = perfilDeEstilo(estilo)
      if (estilo === 'paquete-con-estable') {
        expect(perfil.formato.netoBruto.tipo).toBe('grupo')
      } else {
        expect(perfil.formato.netoBruto.tipo).toBe('no-lo-dice')
      }
      expect(perfil.formato.estable.tipo).toBe('grupo')
    }
  })

  it('solo el estilo de pregunta y respuesta trae una pregunta que mandar', () => {
    expect(perfilDeEstilo('pregunta-respuesta').formato.peticion.tipo).toBe('comando')
    expect(perfilDeEstilo('flujo-continuo').formato.peticion.tipo).toBe('ninguna')
    expect(perfilDeEstilo('paquete-con-estable').formato.peticion.tipo).toBe('ninguna')
  })
})

describe('un animal de peso conocido por estilo', () => {
  for (const estilo of ESTILOS) {
    it(`${estilo}: entrega una sola lectura estable igual al peso dentro de la resolución`, async () => {
      const montaje = await montar(estilo, {
        semilla: 7,
        peso: '352.4',
        graduacionGramos: 100,
        subidaMs: 200,
        asentamientoMs: 200,
        duracionMs: 1600,
        probabilidadDeBasura: 0,
      })

      await montaje.correr()
      await montaje.lector.cerrar()

      const lecturas = montaje.lecturas()
      expect(lecturas).toHaveLength(1)

      const [lectura] = lecturas
      expect(lectura?.lectura.kilos).toBe('352.400')
      expect(lectura?.lectura.estable).toBe(true)
      expect(lectura?.lectura.calidad).toBe('measured')
      expect(lectura?.lectura.origen).toBe('conexion-de-datos')
      expect(lectura?.avisos).toEqual([])
    })
  }
})

describe('ruido', () => {
  it('el ruido nunca saca el peso de la resolución del indicador', async () => {
    const montaje = await montar('flujo-continuo', {
      semilla: 3,
      peso: '180.5',
      graduacionGramos: 500,
      subidaMs: 150,
      asentamientoMs: 150,
      duracionMs: 1600,
      probabilidadDeBasura: 0,
    })

    await montaje.correr()
    await montaje.lector.cerrar()

    for (const lectura of montaje.lecturas()) {
      /** La báscula muestra décimas: el peso no se sale de ahí. */
      expect(lectura.lectura.kilos).toBe('180.500')
    }
  })

  it('la misma semilla da los mismos bytes y otra semilla da otros', async () => {
    const bytes = async (semilla: number): Promise<string> => {
      const montaje = await montar('flujo-continuo', {
        semilla,
        peso: '300',
        duracionMs: 800,
        probabilidadDeBasura: 0.3,
      })
      await montaje.correr()
      await montaje.lector.cerrar()
      return montaje.puerto
        .mandados()
        .map((trama) => String.fromCharCode(...trama))
        .join('|')
    }

    expect(await bytes(41)).toBe(await bytes(41))
    expect(await bytes(41)).not.toBe(await bytes(42))
  })
})

describe('desconexión a la mitad', () => {
  for (const estilo of ESTILOS) {
    it(`${estilo}: se recupera y no entrega pesos inventados`, async () => {
      const montaje = await montar(estilo, {
        semilla: 5,
        peso: '240.2',
        graduacionGramos: 100,
        subidaMs: 150,
        asentamientoMs: 150,
        duracionMs: 2400,
        probabilidadDeBasura: 0,
      })

      await montaje.puerto.reloj.avanzarHasta(500)

      if (estilo === 'pregunta-respuesta') {
        montaje.lector.preguntar()
        await dejarCorrer()
      }

      const antes = montaje.lecturas().length

      /** El cable se cae a media trama: lo que venía no se entrega como peso. */
      montaje.puerto.inyectar(new TextEncoder().encode('Q,240.'))
      await dejarCorrer()
      await montaje.puerto.desconectar()
      await montaje.puerto.reloj.avanzarHasta(900)

      /** Vence el reintento y el lector vuelve a abrir el mismo puerto. */
      montaje.temporizador.dispararVencidas(1000)
      await dejarCorrer()
      await dejarCorrer()

      await montaje.puerto.reloj.avanzarHasta(2000)

      if (estilo === 'pregunta-respuesta') {
        montaje.lector.preguntar()
        await dejarCorrer()
      }

      await montaje.puerto.reloj.avanzarHasta(2400)
      await montaje.lector.cerrar()

      const estados = montaje.estados()
      expect(estados).toContain('desconectada')
      expect(estados).toContain('reconectada')
      expect(estados.at(-1)).toBe('cerrada')

      for (const lectura of montaje.lecturas()) {
        /** Ni antes ni después del corte se inventa un peso: todos son el animal. */
        expect(lectura.lectura.kilos).toBe('240.200')
        expect(lectura.lectura.calidad).toBe('measured')
      }

      /** Lo que quedó a media trama se nombra; no se convierte en peso. */
      expect(montaje.descartes()).toContain('incompleto')
      expect(montaje.lecturas().length).toBeGreaterThanOrEqual(antes)
    })
  }

  it('tras el corte, el mismo peso es un pesaje nuevo y se vuelve a entregar', async () => {
    const montaje = await montar('flujo-continuo', {
      semilla: 5,
      peso: '240.2',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 1600,
      probabilidadDeBasura: 0,
    })

    await montaje.puerto.reloj.avanzarHasta(400)
    expect(montaje.lecturas()).toHaveLength(1)

    await montaje.puerto.desconectar()
    await montaje.puerto.reloj.avanzarHasta(700)
    montaje.temporizador.dispararVencidas(800)
    await dejarCorrer()
    await dejarCorrer()

    await montaje.puerto.reloj.avanzarHasta(1100)
    await montaje.lector.cerrar()

    /** Dos conexiones, dos pesajes: no se calla el de después del corte. */
    expect(montaje.lecturas()).toHaveLength(2)
    expect(montaje.lecturas().every((lectura) => lectura.lectura.kilos === '240.200')).toBe(true)
  })

  it('lo que se corta a media trama no se entrega como peso', async () => {
    const montaje = await montar('flujo-continuo', {
      semilla: 9,
      peso: '199.9',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 800,
      probabilidadDeBasura: 0,
    })

    await montaje.puerto.reloj.avanzarHasta(400)
    /** Media trama, sin fin de línea. */
    montaje.puerto.inyectar(new TextEncoder().encode('Q,411.2'))
    await dejarCorrer()

    await montaje.lector.cerrar()

    for (const lectura of montaje.lecturas()) {
      expect(lectura.lectura.kilos).not.toBe('411.200')
    }
    expect(montaje.descartes()).toContain('incompleto')
  })
})

describe('bytes basura', () => {
  it('la basura se descarta y el peso del animal sigue saliendo una sola vez', async () => {
    const montaje = await montar('paquete-con-estable', {
      semilla: 13,
      peso: '271.3',
      graduacionGramos: 100,
      subidaMs: 150,
      asentamientoMs: 150,
      duracionMs: 1600,
      probabilidadDeBasura: 0.5,
    })

    await montaje.correr()
    await montaje.lector.cerrar()

    for (const lectura of montaje.lecturas()) {
      expect(lectura.lectura.kilos).toBe('271.300')
    }
    expect(montaje.descartes()).toContain('no-coincide')
  })
})

describe('tara', () => {
  it('un peso neto no puede traer tara en la plataforma', () => {
    expect(() =>
      crearAparatoEmulado({ estilo: 'paquete-con-estable', semilla: 1, peso: '100', tara: '12' }),
    ).toThrow(/tara/)
  })

  it('un bruto trae la tara dentro y lo dice', async () => {
    const montaje = await montar('paquete-con-estable', {
      semilla: 21,
      peso: '250',
      tara: '18.5',
      tipoDePeso: 'bruto',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 1200,
      probabilidadDeBasura: 0,
    })

    await montaje.correr()
    await montaje.lector.cerrar()

    const lecturas = montaje.lecturas()
    expect(lecturas).toHaveLength(1)
    expect(lecturas[0]?.lectura.kilos).toBe('268.500')
    expect(lecturas[0]?.lectura.tipoDePeso).toBe('bruto')
  })
})

describe('dos animales a la vez', () => {
  for (const estilo of ['flujo-continuo', 'paquete-con-estable'] as const) {
    it(`${estilo}: el peso de dos animales no se entrega callado; se marca`, async () => {
      const montaje = await montar(
        estilo,
        {
          semilla: 17,
          peso: '200',
          graduacionGramos: 100,
          subidaMs: 100,
          asentamientoMs: 100,
          segundoAnimal: { peso: '180', desdeMs: 700, subidaMs: 100 },
          duracionMs: 2000,
          probabilidadDeBasura: 0,
        },
        { saltoMaximoGramos: 30_000 },
      )

      await montaje.correr()
      await montaje.lector.cerrar()

      const lecturas = montaje.lecturas()
      const conSalto = lecturas.filter((lectura) =>
        lectura.avisos.some((aviso) => aviso.codigo === 'salto-de-peso'),
      )

      expect(conSalto.length).toBeGreaterThan(0)
      const [primera] = lecturas
      expect(primera?.lectura.kilos).toBe('200.000')
      /** El peso de los dos nunca aparece sin aviso. */
      for (const lectura of lecturas) {
        if (lectura.lectura.kilos === '380.000') {
          expect(lectura.avisos.length).toBeGreaterThan(0)
        }
      }
    })
  }

  it('sin dos animales, dos pesos del mismo animal no se marcan', async () => {
    const montaje = await montar('flujo-continuo', {
      semilla: 19,
      peso: '200',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      bajadaEnMs: 700,
      duracionMs: 1600,
      probabilidadDeBasura: 0,
    })

    await montaje.correr()
    await montaje.lector.cerrar()

    for (const lectura of montaje.lecturas()) {
      expect(lectura.avisos).toEqual([])
    }
  })

  it('bajarse el animal no se convierte en un peso de cero', async () => {
    const montaje = await montar('flujo-continuo', {
      semilla: 23,
      peso: '200',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      bajadaEnMs: 700,
      duracionMs: 1600,
      probabilidadDeBasura: 0,
    })

    await montaje.correr()
    await montaje.lector.cerrar()

    for (const lectura of montaje.lecturas()) {
      expect(lectura.lectura.kilos).not.toBe('0.000')
    }
    expect(montaje.descartes()).toContain('peso-invalido')
  })
})

describe('indicador de pregunta y respuesta', () => {
  it('el aparato no manda nada por su cuenta', () => {
    const aparato = crearAparatoEmulado({
      estilo: 'pregunta-respuesta',
      semilla: 29,
      peso: '150.4',
      graduacionGramos: 100,
      subidaMs: 100,
      asentamientoMs: 100,
      duracionMs: 800,
      probabilidadDeBasura: 0,
    })

    for (let ms = 0; ms <= 800; ms += aparato.pasoMs) {
      expect(aparato.tramasEn(ms)).toEqual([])
    }
    /** Solo contesta cuando le llega la pregunta del perfil. */
    expect(aparato.recibir(new TextEncoder().encode('P\r\n'), 600)).toHaveLength(1)
    expect(aparato.recibir(new TextEncoder().encode('otra cosa'), 600)).toEqual([])
  })

  it('el lector manda la pregunta del perfil al abrir, cada tanto y cuando se le pide', async () => {
    const montaje = await montar('pregunta-respuesta', {
      semilla: 31,
      peso: '150.4',
      graduacionGramos: 100,
      subidaMs: 50,
      asentamientoMs: 50,
      duracionMs: 800,
      probabilidadDeBasura: 0,
    })

    /** La pregunta del perfil es `P` y fin de línea; ya salió al abrir. */
    const escritos = (): string[] =>
      montaje.puerto.escritos().map((trama) => String.fromCharCode(...trama))

    expect(escritos()).toEqual(['P\r\n'])

    /** El perfil pide repetirla cada 200 ms. */
    await montaje.puerto.reloj.avanzarHasta(400)
    montaje.temporizador.dispararVencidas(400)
    await dejarCorrer()
    expect(escritos()).toEqual(['P\r\n', 'P\r\n', 'P\r\n'])

    montaje.lector.preguntar()
    await dejarCorrer()
    expect(escritos()).toHaveLength(4)

    /** El aparato solo contestó a lo que se le preguntó, y nada se inventó. */
    expect(montaje.puerto.respuestas().length).toBe(4)
    expect(montaje.lecturas().length).toBe(1)
    expect(montaje.lecturas()[0]?.lectura.kilos).toBe('150.400')

    await montaje.lector.cerrar()
  })

  it('el perfil trae la pregunta con escapes, no escrita a mano en el lector', () => {
    const perfil = perfilDeEstilo('pregunta-respuesta')
    if (perfil.formato.peticion.tipo !== 'comando') {
      throw new Error('El perfil de pregunta y respuesta tiene que traer una pregunta')
    }
    expect(perfil.formato.peticion.comando).toBe('P\\r\\n')
    expect(perfil.formato.peticion.cadaMs).toBe(200)
  })
})

describe('medido y declarado', () => {
  it('toda lectura del cable es measured, no observed', async () => {
    for (const estilo of ESTILOS) {
      const montaje = await montar(estilo, {
        semilla: 37,
        peso: '120',
        graduacionGramos: 100,
        subidaMs: 80,
        asentamientoMs: 80,
        duracionMs: 700,
        probabilidadDeBasura: 0,
      })

      await montaje.correr()
      await montaje.lector.cerrar()

      for (const lectura of montaje.lecturas()) {
        expect(lectura.lectura.calidad).toBe('measured')
      }
    }
  })
})
