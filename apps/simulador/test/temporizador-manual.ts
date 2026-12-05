import type { Temporizador } from '../src/basculas/lector'

type Tarea = { readonly ms: number; readonly accion: () => void; vivo: boolean }

/**
 * Temporizador de prueba: no dispara solo. La prueba avanza el reloj a mano y
 * pide que se disparen las tareas vencidas. Así una reconexión o una pregunta
 * periódica no dependen de que la máquina esté lenta.
 */
export type TemporizadorManual = Temporizador & {
  readonly dispararVencidas: (hastaMs: number) => void
  readonly pendientes: () => number
}

export function crearTemporizadorManual(): TemporizadorManual {
  const cadaUna: { ms: number; accion: () => void; vivo: boolean; proxima: number }[] = []
  const despuesUna: Tarea[] = []
  let ahora = 0

  return {
    cada(ms, accion) {
      const entrada = { ms, accion, vivo: true, proxima: ahora + ms }
      cadaUna.push(entrada)
      return () => {
        entrada.vivo = false
      }
    },

    despues(ms, accion) {
      const tarea: Tarea = { ms: ahora + ms, accion, vivo: true }
      despuesUna.push(tarea)
      return () => {
        tarea.vivo = false
      }
    },

    dispararVencidas(hastaMs) {
      ahora = hastaMs

      for (const tarea of despuesUna) {
        if (tarea.vivo && tarea.ms <= ahora) {
          tarea.vivo = false
          tarea.accion()
        }
      }

      for (const entrada of cadaUna) {
        while (entrada.vivo && entrada.proxima <= ahora) {
          entrada.proxima += entrada.ms
          entrada.accion()
        }
      }
    },

    pendientes() {
      return despuesUna.filter((tarea) => tarea.vivo).length
    },
  }
}
