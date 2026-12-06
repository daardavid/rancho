import type { FilaBorrador } from '../../dominio/borrador'
import { BarraDeAvance } from '../../ui/BarraDeAvance'
import { contarFilas } from './modelo'

/**
 * El resumen de la vuelta: cuántos van pesados, cuántos no se pesaron y cuántos
 * faltan. Recibe las filas y solo pinta.
 */
export function ResumenDeLaSesion({ filas }: { readonly filas: readonly FilaBorrador[] }) {
  const { pesados, huecos, faltan } = contarFilas(filas)
  const detalle = detalleDeAvance(huecos, faltan)

  return (
    <div className="pesaje__avance">
      <BarraDeAvance
        texto={`${String(pesados)} de ${String(filas.length)} pesados`}
        {...(detalle === undefined ? {} : { detalle })}
        pesados={pesados}
        sinPeso={huecos}
        total={filas.length}
      />
    </div>
  )
}

function detalleDeAvance(huecos: number, faltan: number): string | undefined {
  const partes: string[] = []
  if (huecos === 1) {
    partes.push('1 no se pesó')
  } else if (huecos > 1) {
    partes.push(`${String(huecos)} no se pesaron`)
  }
  if (faltan === 1) {
    partes.push('1 falta')
  } else if (faltan > 1) {
    partes.push(`${String(faltan)} faltan`)
  }
  if (partes.length === 0) {
    return undefined
  }
  return partes.join(' · ')
}
