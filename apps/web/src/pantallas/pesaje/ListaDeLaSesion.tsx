import type { FilaBorrador } from '../../dominio/borrador'
import { kilosLegibles } from '../../dominio/fechas'
import { revisarKilos, type ComparacionDePeso } from '../../dominio/kilos'
import type { PesoFechado } from '../../dominio/referenciaDePeso'
import type { Animal } from '../../dominio/tipos'
import { IconoCerrar, IconoPalomita, IconoReloj } from '../../ui/iconos'
import { comparacionDe, nombreDe } from './modelo'

/**
 * Los renglones de la vuelta que no están en turno. Se tocan para reabrirlos y
 * corregir lo capturado. Reciben los animales y los pesos ya cargados.
 */
export function ListaDeLaSesion({
  filas,
  porAnimal,
  pesosPorAnimal,
  fecha,
  alAbrir,
}: {
  readonly filas: readonly FilaBorrador[]
  readonly porAnimal: ReadonlyMap<string, Animal>
  readonly pesosPorAnimal: ReadonlyMap<string, readonly PesoFechado[]>
  readonly fecha: string
  readonly alAbrir: (id: string) => void
}) {
  if (filas.length === 0) {
    return null
  }

  return (
    <ul className="pesaje__lista">
      {filas.map((fila) => (
        <li key={fila.id}>
          <FilaCompacta
            fila={fila}
            animal={porAnimal.get(fila.animalId)}
            comparacion={comparacionDe(fila, pesosPorAnimal, fecha)}
            alAbrir={() => {
              alAbrir(fila.id)
            }}
          />
        </li>
      ))}
    </ul>
  )
}

function FilaCompacta({
  fila,
  animal,
  comparacion,
  alAbrir,
}: {
  readonly fila: FilaBorrador
  readonly animal: Animal | undefined
  readonly comparacion: ComparacionDePeso | null
  readonly alAbrir: () => void
}) {
  const nombre = nombreDe(animal)
  const pesado = fila.resultado === 'pesado' && revisarKilos(fila.kilos).ok
  const hueco = fila.resultado === 'hueco'
  const estado = hueco ? 'No se pesó' : pesado ? (comparacion?.diferencia ?? '') : 'Falta'
  const peso = pesado ? kilosLegibles(fila.kilos) : ''
  const tono = hueco ? 'hueco' : pesado ? 'pesado' : 'falta'

  return (
    <button
      type="button"
      className={
        tono === 'falta'
          ? 'pesaje__fila pesaje__fila--falta pesaje__renglon'
          : 'pesaje__fila pesaje__renglon'
      }
      onClick={alAbrir}
    >
      <span className={`pesaje__icono pesaje__icono--${tono}`} aria-hidden="true">
        {tono === 'pesado' ? (
          <IconoPalomita />
        ) : tono === 'hueco' ? (
          <IconoCerrar tamano={16} />
        ) : (
          <IconoReloj />
        )}
      </span>
      <span className="pesaje__fila-nombre">{nombre}</span>
      {estado === '' ? null : <span className="pesaje__fila-estado">{estado}</span>}
      {peso === '' ? null : <span className="pesaje__fila-peso">{peso}</span>}
    </button>
  )
}
