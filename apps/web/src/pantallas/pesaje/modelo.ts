import type { RegistrarSesion } from '@rancho/api-contracts'

import type { BorradorDePesaje, CalidadBorrador, FilaBorrador } from '../../dominio/borrador'
import { diaCorto, diasEntre, diasLegibles, hoyEnElRancho, kilosLegibles } from '../../dominio/fechas'
import { categoria, tipoDeMarca } from '../../dominio/etiquetas'
import { compararConElAnterior, revisarKilos, type ComparacionDePeso } from '../../dominio/kilos'
import { referenciaDePeso, type PesoFechado } from '../../dominio/referenciaDePeso'
import { nombreVisible } from '../../dominio/animal'
import type { Animal } from '../../dominio/tipos'

/**
 * Lo que la pantalla de pesaje calcula fuera de React: el cuerpo del comando,
 * las filas nuevas, los conteos y los textos de la diferencia.
 *
 * Todo es puro y no conoce la sesión HTTP. Lo derivado —la diferencia contra el
 * peso anterior— se calcula al vuelo y no se guarda.
 */

export const OPCIONES_DE_CALIDAD = [
  { valor: 'measured', texto: 'Báscula' },
  { valor: 'observed', texto: 'Visto' },
  { valor: 'declared', texto: 'Me lo dijeron' },
] as const

/**
 * El cuerpo de «registrar sesión», armado desde el borrador.
 *
 * Los kilos viajan tal como se escribieron, solo sin espacios: no se convierten
 * a `number` ni se reformatean. La API los vuelve a leer con aritmética entera.
 * Un hueco no lleva kilos ni calidad.
 */
export function cuerpoDeLaSesion(borrador: BorradorDePesaje): RegistrarSesion {
  const nota = borrador.nota.trim()
  const reportedBy = borrador.reportedBy.trim()

  return {
    commandId: borrador.commandId,
    id: borrador.sesionId,
    fecha: borrador.fecha,
    filas: borrador.filas.map((fila) =>
      fila.resultado === 'hueco'
        ? { id: fila.id, animalId: fila.animalId, resultado: 'hueco' }
        : {
            id: fila.id,
            animalId: fila.animalId,
            resultado: 'pesado',
            kilos: fila.kilos.trim(),
            calidad: fila.calidad,
            ...(fila.evidenciaId === null ? {} : { evidenciaId: fila.evidenciaId }),
          },
    ),
    ...(nota === '' ? {} : { nota }),
    ...(reportedBy === '' ? {} : { reportedBy }),
  }
}

/**
 * Un borrador nuevo. Los dos ids —la sesión y el comando— se generan aquí, una
 * sola vez, y viven en el borrador: mientras no se guarde con éxito, cualquier
 * reintento manda los mismos.
 *
 * `esperados` son los animales de la vuelta anterior. Se proponen como filas
 * vacías, listas para que el dueño escriba los kilos que le pasaron. La fecha
 * viene con hoy en el rancho y se puede cambiar.
 */
export function nuevoBorrador(cuentaId: string, esperados: readonly string[]): BorradorDePesaje {
  return {
    version: 2,
    cuentaId,
    fecha: hoyEnElRancho(),
    nota: '',
    reportedBy: '',
    sesionId: crypto.randomUUID(),
    commandId: crypto.randomUUID(),
    filas: esperados.map(filaNueva),
  }
}

export function filaNueva(animalId: string): FilaBorrador {
  return {
    id: crypto.randomUUID(),
    animalId,
    resultado: 'pesado',
    kilos: '',
    calidad: 'measured',
    evidenciaId: null,
  }
}

export function faltaFecha(fecha: string): boolean {
  return !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
}

export function datosDelAnimal(animal: Animal): string {
  const puesto = animal.marcas.find((marca) => marca.estado === 'active')
  const arete =
    puesto === undefined ? 'Sin arete puesto' : `${tipoDeMarca(puesto.tipo)} ${puesto.valor}`
  return `${arete} · ${categoria(animal.categoria)}`
}

export function nombreDe(animal: Animal | undefined): string {
  return animal === undefined ? 'Animal que ya no está en el hato' : nombreVisible(animal)
}

/** Los pesos de cada animal, en el orden en que llegaron (fecha, y luego registro). */
export function agruparPesos(
  pesos: readonly { animalId: string; fecha: string; kilos: string }[],
): ReadonlyMap<string, readonly PesoFechado[]> {
  const mapa = new Map<string, PesoFechado[]>()
  for (const peso of pesos) {
    const punto = { fecha: peso.fecha, kilos: peso.kilos }
    const lista = mapa.get(peso.animalId)
    if (lista === undefined) {
      mapa.set(peso.animalId, [punto])
    } else {
      lista.push(punto)
    }
  }
  return mapa
}

export function esPendiente(fila: FilaBorrador): boolean {
  return fila.resultado === 'pesado' && !revisarKilos(fila.kilos).ok
}

/** El siguiente que todavía no tiene kilos, después de `desdeId`, dando la vuelta. */
export function siguientePendiente(
  filas: readonly FilaBorrador[],
  desdeId: string,
): string | null {
  const indice = filas.findIndex((fila) => fila.id === desdeId)
  if (indice < 0) {
    return filas.find(esPendiente)?.id ?? null
  }
  for (let paso = 1; paso < filas.length; paso += 1) {
    const fila = filas[(indice + paso) % filas.length]
    if (fila !== undefined && esPendiente(fila)) {
      return fila.id
    }
  }
  return null
}

export function contarFilas(filas: readonly FilaBorrador[]): {
  pesados: number
  huecos: number
  faltan: number
} {
  let pesados = 0
  let huecos = 0
  let faltan = 0
  for (const fila of filas) {
    if (fila.resultado === 'hueco') {
      huecos += 1
    } else if (revisarKilos(fila.kilos).ok) {
      pesados += 1
    } else {
      faltan += 1
    }
  }
  return { pesados, huecos, faltan }
}

export function comparacionDe(
  fila: FilaBorrador,
  pesosPorAnimal: ReadonlyMap<string, readonly PesoFechado[]>,
  fecha: string,
): ComparacionDePeso | null {
  if (fila.resultado !== 'pesado' || !revisarKilos(fila.kilos).ok) {
    return null
  }
  const anterior = referenciaDePeso(pesosPorAnimal.get(fila.animalId) ?? [], fecha).anterior
  if (anterior === null) {
    return null
  }
  const dias = diasEntre(anterior.fecha, fecha)
  return compararConElAnterior(fila.kilos, anterior.kilos, dias ?? -1)
}

export function textoDeAntes(anterior: PesoFechado, fecha: string): string {
  const peso = `Antes: ${kilosLegibles(anterior.kilos)}`
  const dias = diasEntre(anterior.fecha, fecha)
  if (dias === null || dias < 0) {
    return peso
  }
  return `${peso} · ${diasLegibles(dias)}`
}

export function textoDeDespues(posterior: PesoFechado): string {
  return `Después: ${kilosLegibles(posterior.kilos)} el ${diaCorto(posterior.fecha)}`
}

export function textoDeLaComparacion(comparacion: ComparacionDePeso): string {
  if (comparacion.porDia === null) {
    return comparacion.diferencia
  }
  return `${comparacion.diferencia} · ${comparacion.porDia}`
}

export function esCalidad(valor: string): valor is CalidadBorrador {
  return valor === 'measured' || valor === 'observed' || valor === 'declared'
}
