import type { FilaBorrador } from '../../dominio/borrador'
import { FotoDeLaBascula } from '../../ui/FotoDeLaBascula'

/** Id estable del campo de foto de una fila. */
export function idDeLaFoto(filaId: string): string {
  return `foto-${filaId}`
}

/** Abre la cámara de una fila sin que la pieza conozca la subida. */
export function abrirFoto(filaId: string): void {
  const campo = document.getElementById(idDeLaFoto(filaId))
  if (campo instanceof HTMLInputElement) {
    campo.click()
  }
}

/**
 * Las fotos de la báscula de la vuelta. Cada fila pesada conserva su input
 * montado aunque pase a segundo plano, para que una subida en curso no se
 * pierda. Recibe las filas y avisa cuando cambia la evidencia o hay una subida.
 */
export function FotosDeLaSesion({
  filas,
  activaId,
  ancla,
  alCambiar,
  alOcuparse,
}: {
  readonly filas: readonly FilaBorrador[]
  readonly activaId: string | null
  readonly ancla: HTMLDivElement | null
  readonly alCambiar: (filaId: string, evidenciaId: string | null) => void
  readonly alOcuparse: (ocupada: boolean) => void
}) {
  return (
    <div className="pesaje__fotos">
      {filas.map((fila) =>
        fila.resultado === 'pesado' ? (
          <FotoDeLaBascula
            key={fila.id}
            evidenciaId={fila.evidenciaId}
            idDelCampo={idDeLaFoto(fila.id)}
            ancla={fila.id === activaId ? ancla : null}
            alCambiar={(evidenciaId) => {
              alCambiar(fila.id, evidenciaId)
            }}
            alOcuparse={alOcuparse}
          />
        ) : null,
      )}
    </div>
  )
}
