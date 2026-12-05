import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

import type { BorradorDePesaje, FilaBorrador } from '../../dominio/borrador'
import { esPendiente, filaNueva, siguientePendiente } from './modelo'

/**
 * El turno de captura dentro de una vuelta: cuál animal está en la báscula,
 * cuál sigue y qué pasa cuando se quita, se marca como hueco o se agrega.
 *
 * Recibe el borrador y avisa los cambios; no conoce la sesión HTTP ni guarda
 * nada por su cuenta.
 */
export function useCapturaDeLaSesion({
  borrador,
  alCambiar,
}: {
  readonly borrador: BorradorDePesaje
  readonly alCambiar: Dispatch<SetStateAction<BorradorDePesaje | null>>
}) {
  const [elegida, setElegida] = useState<string | null>(null)
  const [cerrada, setCerrada] = useState(false)

  const filas = borrador.filas
  // El turno se queda en el animal que se está escribiendo. Si solo se
  // derivara del primer pendiente, el primer kilo válido lo sacaría de la
  // tarjeta y el siguiente dígito caería en otro becerro.
  const turnoVigente = elegida !== null && filas.some((fila) => fila.id === elegida)
  const activaId = cerrada ? null : turnoVigente ? elegida : (filas.find(esPendiente)?.id ?? null)
  if (!cerrada && activaId !== elegida) {
    setElegida(activaId)
  }
  const activa = activaId === null ? undefined : filas.find((fila) => fila.id === activaId)
  const resto = filas.filter((fila) => fila.id !== activaId)

  // La foto termina de subir después de que el dueño ya siguió capturando.
  // El cambio se aplica al borrador de ahora: si se usara el de cuando se
  // eligió el archivo, se borrarían los kilos escritos mientras tanto.
  const borradorVigente = useRef(borrador)
  useEffect(() => {
    borradorVigente.current = borrador
  }, [borrador])

  const cambiarFila = (id: string, cambios: Partial<FilaBorrador>): void => {
    alCambiar((actual) => {
      const base = actual ?? borradorVigente.current
      return {
        ...base,
        filas: base.filas.map((fila) => {
          if (fila.id !== id) {
            return fila
          }
          // Una foto que llega tarde no revive un renglón quitado ni un hueco.
          if ('evidenciaId' in cambios && fila.resultado !== 'pesado') {
            return fila
          }
          return { ...fila, ...cambios }
        }),
      }
    })
  }

  const quitarFila = (id: string): void => {
    const quedan = filas.filter((fila) => fila.id !== id)
    const proxima = quedan.find(esPendiente)?.id ?? null
    setElegida(proxima)
    setCerrada(proxima === null)
    alCambiar((actual) => {
      const base = actual ?? borradorVigente.current
      return { ...base, filas: base.filas.filter((fila) => fila.id !== id) }
    })
  }

  /**
   * Agrega varios de un solo toque. El turno se queda en el primero nuevo
   * —no en el último—, que es el orden en que pasan por la manga.
   */
  const agregarAnimales = (animalIds: readonly string[]): void => {
    const enLaSesion = new Set(filas.map((fila) => fila.animalId))
    const nuevos = animalIds.filter((animalId) => !enLaSesion.has(animalId)).map(filaNueva)
    if (nuevos.length === 0) {
      return
    }
    setCerrada(false)
    setElegida(nuevos[0]?.id ?? null)
    alCambiar((actual) => {
      const base = actual ?? borradorVigente.current
      return { ...base, filas: [...base.filas, ...nuevos] }
    })
  }

  const marcarHueco = (id: string): void => {
    const comoQuedaran = filas.map((fila) =>
      fila.id === id ? { ...fila, resultado: 'hueco' as const, kilos: '', evidenciaId: null } : fila,
    )
    const proxima = siguientePendiente(comoQuedaran, id)
    setElegida(proxima)
    setCerrada(proxima === null)
    alCambiar((actual) => {
      const base = actual ?? borradorVigente.current
      return {
        ...base,
        filas: base.filas.map((fila) =>
          fila.id === id ? { ...fila, resultado: 'hueco', kilos: '', evidenciaId: null } : fila,
        ),
      }
    })
  }

  const alSiguiente = (): void => {
    if (activaId === null) {
      return
    }
    const actual = filas.find((fila) => fila.id === activaId)
    const proxima = siguientePendiente(filas, activaId)
    if (proxima !== null) {
      setCerrada(false)
      setElegida(proxima)
      return
    }
    if (actual !== undefined && !esPendiente(actual)) {
      setCerrada(true)
      setElegida(null)
    }
  }

  const abrir = (id: string): void => {
    setCerrada(false)
    setElegida(id)
  }

  /** Deja el turno limpio después de tirar la vuelta a medias. */
  const reiniciarTurno = (): void => {
    setElegida(null)
    setCerrada(false)
  }

  return {
    activaId,
    activa,
    resto,
    cambiarFila,
    quitarFila,
    marcarHueco,
    alSiguiente,
    abrir,
    agregarAnimales,
    reiniciarTurno,
  }
}
