import { SerialPortMock } from 'serialport'

import type { AparatoEmulado } from './aparato.ts'
import { opcionesDePuerto, type PuertoSerial } from './lector.ts'

/**
 * Un puerto serial falso con un indicador emulado del otro lado (R-54).
 *
 * El puerto es el de `@serialport/binding-mock`: `SerialPortMock` de
 * `serialport` es exactamente ese binding y se abre con las mismas opciones que
 * un puerto real, así que el lector no sabe que no hay cable. Lo que este
 * archivo agrega es el aparato: un reloj propio que, paso a paso, manda al
 * puerto lo que el indicador mandaría en ese instante y contesta lo que se le
 * pregunte.
 *
 * El reloj no usa `setTimeout` ni la hora del sistema: lo avanza la corrida con
 * `avanzarHasta(ms)` o `correr()`. Así la misma semilla da la misma lista de
 * bytes y la prueba no depende de que la máquina esté lenta o rápida.
 *
 * **Lo que el cable no llevó no se guarda.** Si en ese instante no hay nadie
 * escuchando (el puerto está cerrado porque el cable se cayó), la trama del
 * aparato se pierde, como se perdería en el campo. No se encola para
 * entregarla después: eso sería inventar un peso que llegó cuando no llegó.
 *
 * El puerto sí es un stream de verdad: `serialport` lo lee con su propio
 * bucle, así que después de emitir se espera un turno del bucle de eventos.
 * Esa espera es del transporte, no del aparato.
 */

export type RelojDeCorrida = {
  /** Avanza el aparato hasta `ms`, mandando lo que toque en cada paso. */
  readonly avanzarHasta: (hastaMs: number) => Promise<void>
  /** Corre la corrida completa con el paso del aparato. */
  readonly correr: (hastaMs?: number) => Promise<void>
  /** El instante en que va el aparato. */
  readonly ahoraMs: () => number
}

export type PuertoFalso = {
  readonly ruta: string
  readonly aparato: AparatoEmulado
  readonly reloj: RelojDeCorrida
  /** El puerto que se le pasa al lector con `fabricarPuerto`. */
  readonly fabricarPuerto: () => PuertoSerial
  /** Cierra el puerto como si se cayera el cable. El lector tiene que recuperarse. */
  readonly desconectar: () => Promise<void>
  /** Mete bytes crudos al puerto, como un corte a media trama. Solo para pruebas. */
  readonly inyectar: (bytes: Uint8Array) => void
  /** Las tramas que el aparato manda por su cuenta, en orden. */
  readonly mandados: () => readonly Uint8Array[]
  /** Las respuestas a preguntas, en orden. */
  readonly respuestas: () => readonly Uint8Array[]
  /** Los bytes que el lector escribió (las preguntas), en orden. */
  readonly escritos: () => readonly Uint8Array[]
}

/** Deja una vuelta al bucle de eventos: `serialport` resuelve en `nextTick`. */
export function dejarCorrer(): Promise<void> {
  return new Promise((resolver) => {
    setImmediate(resolver)
  })
}

/**
 * Crea un puerto falso con su aparato.
 *
 * El puerto queda creado en `SerialPortMock.binding` pero cerrado: lo abre el
 * lector con las opciones que pide el perfil.
 */
export function crearPuertoFalso(
  aparato: AparatoEmulado,
  opciones: { readonly ruta?: string } = {},
): PuertoFalso {
  const ruta = opciones.ruta ?? `/dev/mock-${aparato.estilo}`

  SerialPortMock.binding.reset()
  SerialPortMock.binding.createPort(ruta, { echo: false, record: true })

  const comunes = opcionesDePuerto(aparato.perfil, ruta)
  const mandados: Uint8Array[] = []
  const respuestas: Uint8Array[] = []
  const escritos: Uint8Array[] = []

  let ahoraMs = 0
  /** El siguiente instante que le toca al aparato. */
  let siguienteMs = 0
  /** La última instancia que se le entregó al lector y que llegó a abrir. */
  let instancia: SerialPortMock | null = null

  const emitir = (bytes: Uint8Array, clase: 'trama' | 'respuesta'): void => {
    if (clase === 'trama') {
      mandados.push(bytes)
    } else {
      respuestas.push(bytes)
    }

    const puerto = instancia
    if (puerto === null || !puerto.isOpen) {
      /** Nadie escucha: lo que el cable no llevó no se entrega después. */
      return
    }

    puerto.port?.emitData(Buffer.from(bytes))
  }

  const avanzarHasta = async (hastaMs: number): Promise<void> => {
    if (!Number.isInteger(hastaMs) || hastaMs < ahoraMs) {
      throw new RangeError(`No se puede avanzar el reloj de ${ahoraMs} a ${hastaMs} ms`)
    }

    while (siguienteMs <= hastaMs) {
      for (const trama of aparato.tramasEn(siguienteMs)) {
        emitir(trama, 'trama')
      }
      siguienteMs += aparato.pasoMs
    }

    ahoraMs = hastaMs
    await dejarCorrer()
  }

  const correr = async (hastaMs?: number): Promise<void> => {
    await avanzarHasta(hastaMs ?? aparato.duracionMs)
  }

  const fabricarPuerto = (): PuertoSerial => {
    const puerto = new SerialPortMock(comunes)

    puerto.on('open', () => {
      instancia = puerto
    })

    /**
     * El lector escribe la pregunta por aquí. `serialport` la guarda en el
     * puerto falso; el aparato contesta al instante en que va el reloj, como un
     * indicador de verdad: no espera a que llegue la pregunta al otro lado.
     */
    const escribirOriginal = puerto.write.bind(puerto)
    const escribir = (trozo: unknown, ...resto: unknown[]): boolean => {
      const bytes =
        trozo instanceof Uint8Array ? trozo : Buffer.isBuffer(trozo) ? new Uint8Array(trozo) : null
      if (bytes !== null && puerto.isOpen) {
        escritos.push(bytes)
        for (const respuesta of aparato.recibir(bytes, ahoraMs)) {
          emitir(respuesta, 'respuesta')
        }
      }
      return (escribirOriginal as (...argumentos: unknown[]) => boolean)(trozo, ...resto)
    }
    puerto.write = escribir as unknown as SerialPortMock['write']

    return puerto as unknown as PuertoSerial
  }

  const desconectar = async (): Promise<void> => {
    const puerto = instancia
    instancia = null
    if (puerto === null || !puerto.isOpen) {
      return
    }

    await new Promise<void>((resolver) => {
      puerto.close(() => {
        resolver()
      })
    })
    await dejarCorrer()
  }

  const inyectar = (bytes: Uint8Array): void => {
    emitir(bytes, 'trama')
  }

  return {
    ruta,
    aparato,
    mandados: () => [...mandados],
    respuestas: () => [...respuestas],
    escritos: () => [...escritos],
    fabricarPuerto,
    desconectar,
    inyectar,
    reloj: {
      avanzarHasta,
      correr,
      ahoraMs: () => ahoraMs,
    },
  }
}
