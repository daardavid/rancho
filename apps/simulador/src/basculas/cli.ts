import process from 'node:process'

import {
  crearAparatoEmulado,
  crearLectorDeBascula,
  crearPuertoFalso,
  dejarCorrer,
  ESTILOS_DE_BASCULA,
  perfilDeEstilo,
  type EstiloDeBascula,
  type Temporizador,
} from './index.ts'

/**
 * `npm run sim:bascula -- [--estilo flujo-continuo] [--peso 352.4] [--semilla 7]`
 *
 * Pasa un animal por un indicador emulado y cuenta qué entregó el lector. El
 * puerto es el falso de `@serialport/binding-mock`: no hay cable ni aparato.
 * Sirve para ver con los ojos lo que las pruebas afirman.
 */

/**
 * Temporizador de mano: los vencimientos se piden con `dispararVencidas`. El
 * comando no se queda esperando medio segundo a que la máquina lo despierte,
 * y la corrida sale igual en cualquier computadora.
 */
type TemporizadorDeMano = Temporizador & { readonly dispararVencidas: (hastaMs: number) => void }

function crearTemporizadorDeMano(): TemporizadorDeMano {
  const tareas: { ms: number; accion: () => void; vivo: boolean }[] = []
  const periodicas: { ms: number; accion: () => void; vivo: boolean; proxima: number }[] = []
  let ahora = 0

  return {
    cada(ms, accion) {
      const entrada = { ms, accion, vivo: true, proxima: ahora + ms }
      periodicas.push(entrada)
      return () => {
        entrada.vivo = false
      }
    },
    despues(ms, accion) {
      const tarea = { ms: ahora + ms, accion, vivo: true }
      tareas.push(tarea)
      return () => {
        tarea.vivo = false
      }
    },
    dispararVencidas(hastaMs) {
      ahora = hastaMs
      for (const tarea of tareas) {
        if (tarea.vivo && tarea.ms <= ahora) {
          tarea.vivo = false
          tarea.accion()
        }
      }
      for (const entrada of periodicas) {
        while (entrada.vivo && entrada.proxima <= ahora) {
          entrada.proxima += entrada.ms
          entrada.accion()
        }
      }
    },
  }
}

type Opciones = {
  estilo: EstiloDeBascula
  peso: string
  semilla: number
  graduacion: number
}

function leerArgumentos(argumentos: readonly string[]): Opciones {
  const opciones: Opciones = {
    estilo: 'flujo-continuo',
    peso: '352.4',
    semilla: 7,
    graduacion: 100,
  }

  for (let indice = 0; indice < argumentos.length; indice += 1) {
    const nombre = argumentos[indice]
    const valor = argumentos[indice + 1]

    switch (nombre) {
      case '--estilo': {
        if (valor === undefined || !(ESTILOS_DE_BASCULA as readonly string[]).includes(valor)) {
          throw new RangeError(`--estilo tiene que ser uno de: ${ESTILOS_DE_BASCULA.join(', ')}`)
        }
        opciones.estilo = valor as EstiloDeBascula
        indice += 1
        break
      }
      case '--peso': {
        if (valor === undefined) {
          throw new RangeError('--peso necesita un valor en kilos, por ejemplo 352.4')
        }
        opciones.peso = valor
        indice += 1
        break
      }
      case '--semilla': {
        opciones.semilla = Number(valor)
        indice += 1
        break
      }
      case '--graduacion': {
        opciones.graduacion = Number(valor)
        indice += 1
        break
      }
      default:
        throw new RangeError(`No conozco el argumento «${nombre ?? ''}»`)
    }
  }

  return opciones
}

async function main(): Promise<void> {
  const opciones = leerArgumentos(process.argv.slice(2))

  const aparato = crearAparatoEmulado({
    estilo: opciones.estilo,
    semilla: opciones.semilla,
    peso: opciones.peso,
    graduacionGramos: opciones.graduacion,
    subidaMs: 200,
    asentamientoMs: 250,
    duracionMs: 2200,
    probabilidadDeBasura: 0.1,
    desconexion: { enMs: 900, duracionMs: 400 },
  })

  const puerto = crearPuertoFalso(aparato)
  const temporizador = crearTemporizadorDeMano()
  const lector = crearLectorDeBascula({
    perfil: perfilDeEstilo(opciones.estilo),
    ruta: puerto.ruta,
    referenciaInstrumento: puerto.ruta,
    reloj: () => new Date('2026-05-01T16:00:00.000Z'),
    fabricarPuerto: puerto.fabricarPuerto,
    temporizador,
    reintentoMs: 50,
    reintentosMaximos: 20,
  })

  await lector.abrir()
  await dejarCorrer()

  /**
   * La corrida avanza en bloques de 100 ms para que las preguntas periódicas
   * del estilo que contesta salgan a su tiempo. La espera del reintento no se
   * duerme de verdad: se le pide al temporizador que venza, para que el
   * comando termine rápido.
   */
  const avanzar = async (hastaMs: number): Promise<void> => {
    while (puerto.reloj.ahoraMs() < hastaMs) {
      const siguiente = Math.min(puerto.reloj.ahoraMs() + 100, hastaMs)
      await puerto.reloj.avanzarHasta(siguiente)
      temporizador.dispararVencidas(siguiente)
    }
  }

  await avanzar(900)
  await puerto.desconectar()
  await avanzar(1400)
  temporizador.dispararVencidas(1400)
  await dejarCorrer()
  await dejarCorrer()
  await avanzar(2200)
  await lector.cerrar()

  console.log(`Estilo: ${opciones.estilo} — peso del animal: ${opciones.peso} kg`)
  console.log('')

  for (const evento of lector.eventos()) {
    switch (evento.tipo) {
      case 'conexion':
        console.log(`conexión  ${evento.estado}: ${evento.detalle}`)
        break
      case 'lectura':
        console.log(
          `LECTURA   ${evento.lectura.kilos} kg (${evento.lectura.tipoDePeso ?? 'sin neto o bruto'}, ${evento.lectura.calidad})` +
            (evento.avisos.length === 0
              ? ''
              : ` — ${evento.avisos.map((aviso) => aviso.detalle).join(' ')}`),
        )
        break
      case 'descarte':
        console.log(`descart   ${evento.descarte.motivo}: ${evento.descarte.detalle}`)
        break
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
