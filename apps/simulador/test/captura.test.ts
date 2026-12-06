import { afterEach, describe, expect, it } from 'vitest'

import { ClienteRancho, UrlNoLocalError } from '../src/captura/cliente'
import { ejecutarPlanContraRancho } from '../src/captura/ejecutar'
import {
  planearCapturaManual,
  type ComandoCaptura,
  type PlanDeCaptura,
} from '../src/captura/manual'
import type { Escenario } from '../src/escenario/esquema'
import { validarEscenario } from '../src/escenario/esquema'
import { simular } from '../src/motor/motor'
import type { AnimalEnVerdad, Evento, EventoPesaje } from '../src/motor/tipos'
import { levantarServidorFalso, type ServidorFalso } from './servidor-falso'

const servidores: ServidorFalso[] = []

afterEach(async () => {
  for (const servidor of servidores.splice(0)) {
    await servidor.cerrar()
  }
})

const CREDENCIALES = { usuario: 'propietario-prueba', contrasena: 'contrasena-prueba' }

const SIN_OLVIDO_NI_ERROR = {
  tasaOlvido: 0,
  tasaOlvidoPesaje: 0,
  tasaErrorArete: 0,
  tasaErrorPeso: 0,
  tasaErrorFecha: 0,
  retrasoMaximoDias: 0,
  pesoPorMensaje: 0,
} as const

function crearEscenario(datos: {
  readonly tipoRancho?: 'engorda-pastoreo' | 'cria-extensiva'
  readonly cabezas?: number
  readonly dias?: number
  readonly semilla?: number
  readonly captura?: typeof SIN_OLVIDO_NI_ERROR | Record<string, number>
}): Escenario {
  return validarEscenario({
    id: 'captura-prueba',
    descripcion: 'Escenario sintético para la captura manual.',
    tipoRancho: datos.tipoRancho ?? 'engorda-pastoreo',
    cabezas: datos.cabezas ?? 8,
    hectareas: 100,
    potreros: 2,
    conectividad: 'sin-internet',
    equipos: [],
    dias: datos.dias ?? 60,
    semilla: datos.semilla ?? 7,
    ...(datos.captura !== undefined ? { captura: datos.captura } : {}),
  })
}

function planDe(escenario: Escenario): PlanDeCaptura {
  return planearCapturaManual(escenario, simular(escenario).eventos)
}

function pesajesDeVerdad(escenario: Escenario): readonly EventoPesaje[] {
  return simular(escenario).eventos.filter(
    (evento): evento is EventoPesaje => evento.tipo === 'pesaje',
  )
}

async function levantar(): Promise<ServidorFalso> {
  const servidor = await levantarServidorFalso()
  servidores.push(servidor)
  return servidor
}

describe('captura manual: tasas en cero', () => {
  it('todo pesaje de la verdad llega como fila medida, sin huecos', async () => {
    const escenario = crearEscenario({ captura: SIN_OLVIDO_NI_ERROR })
    const plan = planDe(escenario)
    const pesajes = pesajesDeVerdad(escenario)

    expect(pesajes.length).toBeGreaterThan(0)
    expect(plan.resumen.pesajesVerdad).toBe(pesajes.length)
    expect(plan.resumen.pesajesSinAlta).toBe(0)
    expect(plan.resumen.huecos).toBe(0)
    expect(plan.resumen.filasPesadas).toBe(pesajes.length)
    expect(plan.resumen.porCalidad.measured).toBe(pesajes.length)
    expect(plan.resumen.porCalidad.declared).toBe(0)
    expect(plan.omitidos).toEqual([])

    const servidor = await levantar()
    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })

    expect(resultado.errores).toEqual([])
    expect(resultado.enviados).toBe(plan.comandos.length)
    expect(resultado.sesiones).toBe(plan.resumen.sesiones)
    expect(resultado.filasPesadas).toBe(pesajes.length)
    expect(resultado.huecos).toBe(0)

    const resumen = servidor.resumen()
    expect(resumen.sesiones).toBe(plan.resumen.sesiones)
    expect(resumen.filasPesadas).toBe(pesajes.length)
    expect(resumen.huecos).toBe(0)

    // Los kilos de la sesión son exactamente los de la verdad, sin errores.
    const kilosVerdad = pesajes.map((pesaje) => pesaje.kilos).sort()
    const kilosSesion = resumen.filas
      .filter((fila) => fila.resultado === 'pesado')
      .map((fila) => fila.kilos ?? '')
      .sort()
    expect(kilosSesion).toEqual(kilosVerdad)
    expect(
      resumen.filas
        .filter((fila) => fila.resultado === 'pesado')
        .every((fila) => fila.calidad === 'measured'),
    ).toBe(true)
  })
})

describe('captura manual: reintentos e idempotencia', () => {
  it('correr el mismo plan dos veces no duplica nada', async () => {
    const escenario = crearEscenario({
      cabezas: 12,
      dias: 90,
      captura: {
        tasaOlvido: 0.2,
        tasaOlvidoPesaje: 0.2,
        tasaErrorArete: 0.1,
        tasaErrorPeso: 0.1,
        tasaErrorFecha: 0.1,
        retrasoMaximoDias: 2,
        pesoPorMensaje: 0.5,
      },
    })
    const plan = planDe(escenario)
    const servidor = await levantar()

    const primera = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })
    const despuesDeLaPrimera = servidor.resumen()

    const segunda = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })
    const despuesDeLaSegunda = servidor.resumen()

    expect(primera.errores).toEqual([])
    expect(segunda.errores).toEqual([])
    expect(primera.enviados).toBe(plan.comandos.length)
    expect(segunda.enviados).toBe(plan.comandos.length)
    expect(despuesDeLaSegunda).toEqual(despuesDeLaPrimera)
  })
})

describe('captura manual: la URL tiene que ser local', () => {
  it('rechaza un host remoto o Neon antes de abrir conexión', () => {
    expect(
      () =>
        new ClienteRancho({
          baseUrl: 'https://ep-largo-1234.us-east-2.aws.neon.tech',
          credenciales: CREDENCIALES,
        }),
    ).toThrow(UrlNoLocalError)
    expect(
      () =>
        new ClienteRancho({
          baseUrl: 'http://192.168.1.20:4310',
          credenciales: CREDENCIALES,
        }),
    ).toThrow(UrlNoLocalError)
    expect(
      () =>
        new ClienteRancho({
          baseUrl: 'http://localhost:4310',
          credenciales: CREDENCIALES,
        }),
    ).not.toThrow()
    expect(
      () =>
        new ClienteRancho({
          baseUrl: 'http://127.0.0.1:4310',
          credenciales: CREDENCIALES,
        }),
    ).not.toThrow()
  })
})

describe('captura manual: reproducibilidad y supuestos', () => {
  it('el mismo escenario y la misma semilla producen el mismo plan', () => {
    const escenario = crearEscenario({
      captura: {
        tasaOlvido: 0.3,
        tasaOlvidoPesaje: 0.3,
        tasaErrorArete: 0.2,
        tasaErrorPeso: 0.2,
        tasaErrorFecha: 0.2,
        retrasoMaximoDias: 3,
        pesoPorMensaje: 0.4,
      },
    })
    const primera = planDe(escenario)
    const segunda = planDe(escenario)
    expect(JSON.stringify(segunda)).toBe(JSON.stringify(primera))
  })

  it('las tasas que el escenario no configura se reportan como supuesto', () => {
    const plan = planDe(crearEscenario({}))
    expect(plan.supuestos.length).toBeGreaterThan(0)
    expect(plan.supuestos.every((linea) => linea.includes('supuesto del laboratorio'))).toBe(true)
  })
})

describe('captura manual: huecos y calidades', () => {
  it('olvidar un pesaje produce un hueco y no da de baja al animal', async () => {
    const escenario = crearEscenario({
      captura: { ...SIN_OLVIDO_NI_ERROR, tasaOlvidoPesaje: 1 },
    })
    const plan = planDe(escenario)
    const pesajes = pesajesDeVerdad(escenario)

    expect(plan.resumen.huecos).toBe(pesajes.length)
    expect(plan.resumen.filasPesadas).toBe(0)

    const servidor = await levantar()
    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })

    expect(resultado.errores).toEqual([])
    expect(resultado.huecos).toBe(pesajes.length)
    expect(servidor.resumen().huecos).toBe(pesajes.length)
    expect(servidor.resumen().activos).toBeGreaterThan(0)
  })

  it('un peso tecleado de un mensaje es declared; el de la manga es measured', () => {
    const plan = planDe(
      crearEscenario({
        captura: { ...SIN_OLVIDO_NI_ERROR, pesoPorMensaje: 1 },
      }),
    )
    expect(plan.resumen.porCalidad.declared).toBe(plan.resumen.pesajesVerdad)
    expect(plan.resumen.porCalidad.measured).toBe(0)
  })
})

describe('captura manual: errores modelados', () => {
  it('un peso con error de dedo y una fecha corrida siguen siendo comandos válidos', async () => {
    const escenario = crearEscenario({
      captura: {
        ...SIN_OLVIDO_NI_ERROR,
        tasaErrorPeso: 1,
        tasaErrorFecha: 1,
      },
    })
    const plan = planDe(escenario)
    const pesajes = pesajesDeVerdad(escenario)

    const sesiones = plan.comandos.filter(
      (comando): comando is Extract<ComandoCaptura, { tipo: 'pesaje' }> =>
        comando.tipo === 'pesaje',
    )
    expect(sesiones.length).toBeGreaterThan(0)
    // La fecha del hecho se corre; el día del tecleo no cambia cuando no hay retraso.
    expect(sesiones.every((comando) => comando.cuerpo.fecha !== comando.origenDia)).toBe(true)

    const kilosVerdad = pesajes.map((pesaje) => pesaje.kilos).sort()
    const kilosPlan = sesiones
      .flatMap((comando) => comando.cuerpo.filas)
      .filter((fila) => fila.resultado === 'pesado')
      .map((fila) => fila.kilos)
      .sort()
    expect(kilosPlan).not.toEqual(kilosVerdad)

    const servidor = await levantar()
    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })
    expect(resultado.errores).toEqual([])
  })
})

describe('captura manual: fecha del hecho y del tecleo', () => {
  it('el retraso de captura no mueve la fecha del hecho cuando no hay error de fecha', () => {
    const escenario = crearEscenario({
      cabezas: 8,
      dias: 60,
      semilla: 7,
      captura: { ...SIN_OLVIDO_NI_ERROR, retrasoMaximoDias: 2 },
    })
    const plan = planDe(escenario)

    const sesiones = plan.comandos.filter(
      (comando): comando is Extract<ComandoCaptura, { tipo: 'pesaje' }> =>
        comando.tipo === 'pesaje',
    )
    expect(sesiones.length).toBeGreaterThan(0)
    // Con tasaErrorFecha = 0, la fecha del hecho es la de la verdad aunque el
    // tecleo quede para después.
    expect(sesiones.every((comando) => comando.cuerpo.fecha === comando.origenDia)).toBe(true)
    expect(sesiones.some((comando) => comando.dia !== comando.origenDia)).toBe(true)

    const marcas = plan.comandos.filter(
      (comando): comando is Extract<ComandoCaptura, { tipo: 'marca' }> =>
        comando.tipo === 'marca',
    )
    expect(marcas.every((comando) => comando.cuerpo.desde === comando.origenDia)).toBe(true)

    const salidas = plan.comandos.filter(
      (comando): comando is Extract<ComandoCaptura, { tipo: 'salida' }> =>
        comando.tipo === 'salida',
    )
    expect(salidas.every((comando) => comando.cuerpo.fecha === comando.origenDia)).toBe(true)
  })
})

function animalDeVerdad(id: string, arete: string): AnimalEnVerdad {
  return {
    id,
    arete,
    chip: false,
    sexo: 'hembra',
    categoria: 'vaca',
    fechaNacimiento: null,
    kilos: '300.000',
    potrero: 'Potrero 1',
    madreId: null,
    raza: 'cruzas',
  }
}

describe('captura manual: sesiones del mismo día', () => {
  it('dos pesajes del mismo día separados por otro evento no chocan de id', async () => {
    const escenario = crearEscenario({ captura: SIN_OLVIDO_NI_ERROR })
    const dia = '2026-01-10'
    const A = 'animal-a'
    const B = 'animal-b'
    const eventos: Evento[] = [
      { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(A, 'MX-A') },
      { tipo: 'alta', dia: '2026-01-01', motivo: 'inicial', animal: animalDeVerdad(B, 'MX-B') },
      {
        tipo: 'pesaje',
        dia,
        animalId: A,
        arete: 'MX-A',
        kilos: '300.000',
        calidad: 'measured',
        potrero: 'Potrero 1',
      },
      { tipo: 'arete', dia, animalId: A, arete: 'MX-A2', chip: false },
      {
        tipo: 'pesaje',
        dia,
        animalId: B,
        arete: 'MX-B',
        kilos: '280.000',
        calidad: 'measured',
        potrero: 'Potrero 1',
      },
    ]

    const plan = planearCapturaManual(escenario, eventos)
    const sesiones = plan.comandos.filter(
      (comando): comando is Extract<ComandoCaptura, { tipo: 'pesaje' }> =>
        comando.tipo === 'pesaje',
    )
    expect(sesiones).toHaveLength(2)
    expect(new Set(sesiones.map((comando) => comando.cuerpo.id)).size).toBe(2)

    const servidor = await levantar()
    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })

    expect(resultado.errores).toEqual([])
    expect(servidor.resumen().sesiones).toBe(2)
  })
})

describe('captura manual: nacimientos y aretes', () => {
  it('captura los partos de cria-extensiva y los aretes posteriores sin errores', async () => {
    const escenario = crearEscenario({
      tipoRancho: 'cria-extensiva',
      cabezas: 12,
      dias: 365,
      semilla: 21,
      captura: SIN_OLVIDO_NI_ERROR,
    })
    const plan = planDe(escenario)

    expect(plan.resumen.porTipo.nacimiento).toBeGreaterThan(0)
    expect(plan.resumen.porTipo.marca).toBeGreaterThan(0)
    // La cría extensiva también pesa: revisión periódica del hato adulto y
    // pesaje al destete.
    expect(plan.resumen.pesajesVerdad).toBeGreaterThan(0)

    const servidor = await levantar()
    const resultado = await ejecutarPlanContraRancho(plan, {
      baseUrl: servidor.url,
      credenciales: CREDENCIALES,
      intentos: 1,
      esperaBaseMs: 0,
    })

    expect(resultado.errores).toEqual([])
    expect(servidor.resumen().nacimientos).toBe(plan.resumen.porTipo.nacimiento)
  })
})

describe('captura manual: faltantes', () => {
  it('un faltante del conteo no se manda como baja confirmada', () => {
    const escenario = validarEscenario({
      id: 'captura-faltante',
      descripcion: 'Escenario sintético con faltantes.',
      tipoRancho: 'cria-extensiva',
      cabezas: 3,
      hectareas: 100,
      potreros: 1,
      conectividad: 'sin-internet',
      equipos: [],
      dias: 1,
      semilla: 5,
      parametros: {
        torosPorHato: 0,
        probabilidadPrenezInicial: 0,
        probabilidadMuerteVacaPorDia: 0,
        probabilidadMuerteToroPorDia: 0,
        probabilidadMuerteBecerroPorDia: 0,
        probabilidadMovimientoPorDia: 0,
        diasEntreConteos: 1,
        probabilidadFaltantePorConteo: 1,
      },
      captura: SIN_OLVIDO_NI_ERROR,
    })
    const plan = planDe(escenario)

    expect(plan.fueraDeAlcance.filter((evento) => evento.tipo === 'faltante')).toHaveLength(3)
    expect(
      plan.comandos.some(
        (comando) =>
          comando.tipo === 'salida' && comando.cuerpo.motivo === 'confirmed_missing',
      ),
    ).toBe(false)
  })
})
