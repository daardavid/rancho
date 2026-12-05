import { fechaDelPesaje } from '../../dominio/fechas'
import { IconoAbajo } from '../../ui/iconos'

/** El día del pesaje en el encabezado: se ve como texto y se cambia con un toque. */
export function FechaDelPesaje({
  valor,
  alCambiar,
}: {
  readonly valor: string
  readonly alCambiar: (fecha: string) => void
}) {
  return (
    <div className="pesaje__fecha">
      <span aria-hidden="true">{fechaDelPesaje(valor)}</span>
      <IconoAbajo tamano={14} />
      <input
        className="pesaje__fecha-input"
        type="date"
        aria-label="¿Cuándo se pesó?"
        value={valor}
        onChange={(evento) => {
          alCambiar(evento.target.value)
        }}
      />
    </div>
  )
}
