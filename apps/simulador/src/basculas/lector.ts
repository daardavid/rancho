import {
  comandoDePeticion,
  crearInterprete,
  type Descarte,
  type LecturaDePeso,
  type PerfilValidado,
} from '@rancho/captura'
import { SerialPort } from 'serialport'

import { gramosDeKilosTexto, textoDeGramos } from './kilos.ts'

/**
 * Lector de un puerto serial (R-54).
 *
 * Abre el puerto que el perfil describe, entrega lo que llega al intérprete de
 * `@rancho/captura` y reparte el resultado en eventos: lecturas de peso,
 * descartes y cambios de conexión. En un indicador de pregunta y respuesta,
 * manda la pregunta del perfil al abrir y cada `cadaMs`.
 *
 * El lector no rellena huecos. Si el cable se cae a media trama, lo cortado
 * sale como `incompleto` y nunca como peso; al volver el cable se abre otra vez
 * y solo se entrega un peso si el indicador lo volvió a mandar.
 *
 * ### Un peso, una lectura
 *
 * Un indicador de flujo manda el mismo peso congelado diez veces por segundo.
 * Entregar las diez llenaría la pantalla de pesos repetidos del mismo pesaje.
 * El lector entrega **una** lectura por peso: un número que cambia más que la
 * resolución del indicador es un pesaje nuevo, y el mismo número repetido no
 * se vuelve a entregar.
 *
 * ### Un salto grande se marca
 *
 * El lector no puede saber cuántos animales hay encima ni quién se subió. Lo
 * que sí ve es el peso. Si un peso salta más que `saltoMaximoGramos` desde la
 * última lectura entregada, se entrega **marcado** con el aviso
 * `salto-de-peso`: puede ser el mismo animal que se acomodó, otro animal que
 * se cambió por ése, o un segundo animal que se subió encima. Quien vaya a
 * anotar tiene que confirmarlo en vez de guardar el peso de dos animales como
 * si fuera de uno. El salto nunca se calla.
 *
 * `saltoMaximoGramos` y `resolucionGramos` son **supuestos del laboratorio**,
 * no verdad del rancho: se configuran por corrida y el reporte los nombra.
 */

export type EstadoDeConexion = 'abierta' | 'desconectada' | 'reconectada' | 'reintentando' | 'cerrada'

/** Lo que el lector le advierte a quien va a anotar el peso. */
export type AvisoDeLectura = {
  readonly codigo: 'salto-de-peso'
  readonly detalle: string
  /** El peso de la lectura anterior entregada, en kilos. */
  readonly kilosAnteriores: string
}

export type EventoDelLector =
  | { readonly tipo: 'conexion'; readonly estado: EstadoDeConexion; readonly detalle: string }
  | {
      readonly tipo: 'lectura'
      readonly lectura: LecturaDePeso
      /** Vacío cuando el peso se puede anotar sin más preguntas. */
      readonly avisos: readonly AvisoDeLectura[]
    }
  | { readonly tipo: 'descarte'; readonly descarte: Descarte }

export type ReglasDelLector = {
  /** Salto de peso estable que ya no se toma por el mismo animal. Supuesto del laboratorio. */
  readonly saltoMaximoGramos?: number
  /** Resolución del indicador; un cambio menor no es otro escalón. Supuesto del laboratorio. */
  readonly resolucionGramos?: number
}

/** Temporizador inyectable: las pruebas lo manejan para no esperar en tiempo real. */
export type Temporizador = {
  readonly cada: (ms: number, accion: () => void) => () => void
  readonly despues: (ms: number, accion: () => void) => () => void
}

export const TEMPORIZADOR_REAL: Temporizador = {
  cada(ms, accion) {
    const identificador = setInterval(accion, ms)
    return () => clearInterval(identificador)
  },
  despues(ms, accion) {
    const identificador = setTimeout(accion, ms)
    return () => clearTimeout(identificador)
  },
}

/**
 * El puerto que el lector abre. Se inyecta para que la prueba use
 * `SerialPortMock` de `@serialport/binding-mock` y para que un puente futuro
 * pueda dar otro transporte sin tocar el lector.
 */
export type FabricarPuerto = (opciones: OpcionesDePuerto) => PuertoSerial

export type OpcionesDePuerto = {
  readonly path: string
  readonly baudRate: number
  readonly dataBits: 7 | 8
  readonly stopBits: 1 | 2
  readonly parity: 'none' | 'even' | 'odd'
  readonly autoOpen: false
}

/** Lo que el lector necesita de un puerto; `SerialPort` lo cumple. */
export type PuertoSerial = {
  readonly isOpen: boolean
  readonly open: (callback: (error: Error | null) => void) => void
  readonly close: (callback?: (error: Error | null) => void) => void
  readonly write: (datos: Buffer) => boolean
  readonly on: {
    (evento: 'data', escucha: (datos: Buffer) => void): unknown
    (evento: 'close', escucha: (error?: Error) => void): unknown
    (evento: 'error', escucha: (error: Error) => void): unknown
    (evento: 'open', escucha: () => void): unknown
  }
  readonly removeAllListeners: (evento?: string) => unknown
}

export type OpcionesDelLector = {
  readonly perfil: PerfilValidado
  /** Puerto del sistema, por ejemplo `COM3`. */
  readonly ruta: string
  /** Referencia opaca del aparato; no dice marca ni modelo. */
  readonly referenciaInstrumento: string
  /** Hora de cada lectura. Se inyecta para que la corrida sea reproducible. */
  readonly reloj: () => Date
  /** Cómo se abre el puerto. Por omisión, `SerialPort` de `serialport`. */
  readonly fabricarPuerto?: FabricarPuerto
  readonly reglas?: ReglasDelLector
  readonly temporizador?: Temporizador
  /** Espera entre intentos de reconexión. */
  readonly reintentoMs?: number
  /** Intentos de reconexión antes de dejar el puerto cerrado. */
  readonly reintentosMaximos?: number
}

export type LectorDeBascula = {
  readonly abrir: () => Promise<void>
  readonly cerrar: () => Promise<void>
  /** Lo que el lector ha entregado, en orden. */
  readonly eventos: () => readonly EventoDelLector[]
  readonly estado: () => EstadoDeConexion
  /** Manda la pregunta del perfil ahora. No hace nada si el perfil no se pregunta. */
  readonly preguntar: () => void
}

const SALTO_MAXIMO_POR_OMISION = 30_000
const RESOLUCION_POR_OMISION = 1_000
const REINTENTO_POR_OMISION = 500
const REINTENTOS_POR_OMISION = 5

/** Las opciones con las que `serialport` abre el puerto de un perfil. */
export function opcionesDePuerto(perfil: PerfilValidado, ruta: string): OpcionesDePuerto {
  if (perfil.conexion.tipo !== 'serial') {
    throw new RangeError(
      `El estilo «${perfil.id}» no se conecta por puerto serial: es ${perfil.conexion.tipo}. Abrir ese cable es de otra tarea.`,
    )
  }

  return {
    path: ruta,
    baudRate: perfil.conexion.baudRate,
    dataBits: perfil.conexion.dataBits,
    stopBits: perfil.conexion.stopBits,
    parity: perfil.conexion.paridad,
    autoOpen: false,
  }
}

/** Abre un `SerialPort` de verdad con las opciones del perfil. */
export const fabricarPuertoReal: FabricarPuerto = (opciones) => new SerialPort(opciones)

function distancia(a: bigint, b: bigint): bigint {
  return a >= b ? a - b : b - a
}

export function crearLectorDeBascula(opciones: OpcionesDelLector): LectorDeBascula {
  const perfil = opciones.perfil
  const reglas = opciones.reglas ?? {}
  const temporizador = opciones.temporizador ?? TEMPORIZADOR_REAL
  const fabricarPuerto = opciones.fabricarPuerto ?? fabricarPuertoReal
  const saltoMaximo = BigInt(reglas.saltoMaximoGramos ?? SALTO_MAXIMO_POR_OMISION)
  const resolucion = BigInt(reglas.resolucionGramos ?? RESOLUCION_POR_OMISION)
  const reintentoMs = opciones.reintentoMs ?? REINTENTO_POR_OMISION
  const reintentosMaximos = opciones.reintentosMaximos ?? REINTENTOS_POR_OMISION

  if (saltoMaximo <= 0n) {
    throw new RangeError('saltoMaximoGramos tiene que ser mayor que cero')
  }
  if (resolucion <= 0n) {
    throw new RangeError('resolucionGramos tiene que ser mayor que cero')
  }

  const comun = opcionesDePuerto(perfil, opciones.ruta)
  const interprete = crearInterprete(perfil, {
    referenciaInstrumento: opciones.referenciaInstrumento,
    reloj: opciones.reloj,
  })
  const bytesDePregunta = comandoDePeticion(perfil)
  const cadaMsDePregunta =
    perfil.formato.peticion.tipo === 'comando' ? perfil.formato.peticion.cadaMs : undefined

  const eventos: EventoDelLector[] = []
  let puerto: PuertoSerial | null = null
  let estadoActual: EstadoDeConexion = 'cerrada'
  let cerradoPorNosotros = false
  let reintentos = 0
  let yaHuboPrimeraApertura = false
  let detenerPreguntas: (() => void) | null = null
  let detenerReintento: (() => void) | null = null

  /** Gramos de la última lectura entregada. */
  let ultimoEntregado: bigint | null = null

  const emitir = (evento: EventoDelLector): void => {
    eventos.push(evento)
  }

  const cambiarEstado = (estado: EstadoDeConexion, detalle: string): void => {
    estadoActual = estado
    emitir({ tipo: 'conexion', estado, detalle })
  }

  const procesarDescarte = (descarte: Descarte): void => {
    emitir({ tipo: 'descarte', descarte })
  }

  const procesarLectura = (lectura: LecturaDePeso): void => {
    const gramos = gramosDeKilosTexto(lectura.kilos)

    /**
     * Un indicador de flujo repite el mismo peso congelado diez veces por
     * segundo. Ese número ya se entregó: volver a entregarlo llenaría la
     * pantalla de lecturas del mismo pesaje. Solo un peso distinto —más que la
     * resolución del indicador— es un pesaje nuevo.
     *
     * La regla mira el número y no el orden de los mensajes, para que un lote
     * que trae varias tramas juntas dé el mismo resultado que si hubieran
     * llegado de una en una. Dos pesajes del mismo animal con el mismo número
     * dentro de una conexión se ven como uno: para volver a pesarlo se abre
     * otra sesión, que es como lo cuenta el rancho.
     */
    if (ultimoEntregado !== null && distancia(gramos, ultimoEntregado) <= resolucion) {
      return
    }

    const avisos: AvisoDeLectura[] = []
    if (ultimoEntregado !== null && distancia(gramos, ultimoEntregado) > saltoMaximo) {
      avisos.push({
        codigo: 'salto-de-peso',
        detalle:
          'El peso saltó más de lo que sube un animal desde la lectura anterior. Puede haber un segundo animal encima: confírmalo antes de anotarlo.',
        kilosAnteriores: textoDeGramos(ultimoEntregado, 3),
      })
    }

    ultimoEntregado = gramos
    emitir({ tipo: 'lectura', lectura, avisos })
  }

  const procesar = (resultado: {
    readonly lecturas: readonly LecturaDePeso[]
    readonly descartes: readonly Descarte[]
  }): void => {
    for (const lectura of resultado.lecturas) {
      procesarLectura(lectura)
    }
    for (const descarte of resultado.descartes) {
      procesarDescarte(descarte)
    }
  }

  const preguntar = (): void => {
    const actual = puerto
    if (bytesDePregunta === null || actual === null || !actual.isOpen) {
      return
    }
    actual.write(Buffer.from(bytesDePregunta))
  }

  const programarPreguntas = (): void => {
    if (bytesDePregunta === null || cadaMsDePregunta === undefined) {
      return
    }
    detenerPreguntas = temporizador.cada(cadaMsDePregunta, preguntar)
  }

  const soltarPuerto = (actual: PuertoSerial): void => {
    /** Un puerto cerrado puede emitir `error` sin quien lo escuche, y eso tumba el proceso. */
    actual.on('error', () => {})
    actual.removeAllListeners('data')
    actual.removeAllListeners('close')
    actual.removeAllListeners('open')
  }

  const programarReintento = (): void => {
    if (cerradoPorNosotros) {
      return
    }
    if (reintentos >= reintentosMaximos) {
      cambiarEstado(
        'cerrada',
        `El puerto no volvió después de ${reintentos} intentos. Revisa el cable.`,
      )
      return
    }
    reintentos += 1
    cambiarEstado('reintentando', `Se intenta abrir el puerto otra vez (intento ${reintentos}).`)
    detenerReintento = temporizador.despues(reintentoMs, () => {
      detenerReintento = null
      void intentarAbrir().catch(() => {
        programarReintento()
      })
    })
  }

  const alPerderElPuerto = (actual: PuertoSerial, error?: Error): void => {
    /** Lo que quedó a media trama no es un peso. */
    procesar(interprete.terminar())
    soltarPuerto(actual)
    puerto = null
    detenerPreguntas?.()
    detenerPreguntas = null

    if (cerradoPorNosotros) {
      cambiarEstado('cerrada', 'El puerto se cerró cuando se pidió.')
      return
    }

    /**
     * El cable que vuelve es otra conexión: el mismo número es un pesaje nuevo
     * y se entrega otra vez. Si no, el animal pesado después del corte se
     * perdería en silencio.
     */
    ultimoEntregado = null

    const motivo = error instanceof Error ? error.message : null
    cambiarEstado(
      'desconectada',
      motivo === null || motivo.length === 0
        ? 'Se perdió el puerto y no dijo por qué. Lo cortado no se entrega como peso.'
        : `Se perdió el puerto (${motivo}). Lo cortado no se entrega como peso.`,
    )
    programarReintento()
  }

  const conectar = (nuevo: PuertoSerial): void => {
    puerto = nuevo

    nuevo.on('data', (trozo: Buffer) => {
      procesar(interprete.empujar(new Uint8Array(trozo)))
    })

    nuevo.on('close', (error?: Error) => {
      alPerderElPuerto(nuevo, error)
    })

    nuevo.on('error', (error: Error) => {
      emitir({
        tipo: 'conexion',
        estado: estadoActual,
        detalle: `El puerto avisó un error: ${error.message}`,
      })
    })
  }

  /**
   * Un intento de apertura. El primer intento de la corrida rechaza para que
   * quien llamó a `abrir` sepa que el puerto no existía; un reintento no
   * rechaza: ya se avisó por eventos y se sigue esperando.
   */
  const intentarAbrir = (): Promise<void> =>
    new Promise((resolver, rechazar) => {
      detenerReintento?.()
      detenerReintento = null

      const nuevo = fabricarPuerto(comun)
      conectar(nuevo)

      nuevo.open((error) => {
        if (error !== null) {
          soltarPuerto(nuevo)
          puerto = null
          rechazar(error)
          return
        }

        if (yaHuboPrimeraApertura) {
          cambiarEstado('reconectada', 'El puerto volvió; se escucha otra vez.')
        } else {
          cambiarEstado('abierta', 'El puerto quedó abierto.')
          yaHuboPrimeraApertura = true
        }
        reintentos = 0
        preguntar()
        programarPreguntas()
        resolver()
      })
    })

  return {
    abrir: async () => {
      cerradoPorNosotros = false
      reintentos = 0
      try {
        await intentarAbrir()
      } catch (error) {
        const motivo = error instanceof Error ? error.message : String(error)
        cambiarEstado('desconectada', `No abrió el puerto (${motivo}).`)
        programarReintento()
        throw error
      }
    },

    cerrar: async () => {
      cerradoPorNosotros = true
      detenerPreguntas?.()
      detenerPreguntas = null
      detenerReintento?.()
      detenerReintento = null

      const actual = puerto
      if (actual === null) {
        return
      }

      procesar(interprete.terminar())

      if (actual.isOpen) {
        await new Promise<void>((resolver) => {
          actual.close(() => {
            resolver()
          })
        })
      }

      soltarPuerto(actual)
      puerto = null
      if (estadoActual !== 'cerrada') {
        cambiarEstado('cerrada', 'El puerto se cerró cuando se pidió.')
      }
    },

    eventos: () => [...eventos],

    estado: () => estadoActual,

    preguntar,
  }
}
