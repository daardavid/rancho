import { useState } from 'react'

import type { CalidadBorrador, FilaBorrador } from '../../dominio/borrador'
import { calidad } from '../../dominio/etiquetas'
import { diasEntre } from '../../dominio/fechas'
import { compararConElAnterior, revisarKilos, type ComparacionDePeso } from '../../dominio/kilos'
import { referenciaDePeso, type PesoFechado } from '../../dominio/referenciaDePeso'
import type { Animal } from '../../dominio/tipos'
import { CampoDeKilos } from '../../ui/CampoDeKilos'
import { IconoAbajo } from '../../ui/iconos'
import { Segmentado } from '../../ui/Segmentado'
import {
  esCalidad,
  nombreDe,
  OPCIONES_DE_CALIDAD,
  textoDeAntes,
  textoDeDespues,
  textoDeLaComparacion,
} from './modelo'

/**
 * La fila del animal que está en la báscula: kilos, calidad, la diferencia
 * contra su peso anterior y los botones para seguir o marcarlo como hueco.
 *
 * Recibe la fila y el animal ya cargados; avisa cada cambio al contenedor.
 */
export function TarjetaDePeso({
  fila,
  animal,
  pesos,
  fecha,
  intentado,
  ancla,
  alCambiar,
  alQuitar,
  alHueco,
  alSiguiente,
  alAbrirFoto,
}: {
  readonly fila: FilaBorrador
  readonly animal: Animal | undefined
  readonly pesos: readonly PesoFechado[]
  readonly fecha: string
  readonly intentado: boolean
  readonly ancla: (nodo: HTMLDivElement | null) => void
  readonly alCambiar: (cambios: Partial<FilaBorrador>) => void
  readonly alQuitar: () => void
  readonly alHueco: () => void
  readonly alSiguiente: () => void
  readonly alAbrirFoto: () => void
}) {
  const nombre = nombreDe(animal)
  const revision = revisarKilos(fila.kilos)
  const error =
    intentado && fila.resultado === 'pesado' && !revision.ok ? revision.motivo : undefined
  const referencia = referenciaDePeso(pesos, fecha)
  const anterior = referencia.anterior
  const dias = anterior === null ? null : diasEntre(anterior.fecha, fecha)
  const comparacion =
    fila.resultado === 'pesado' && revision.ok && anterior !== null
      ? compararConElAnterior(fila.kilos, anterior.kilos, dias ?? -1)
      : null

  return (
    <>
      <div className="pesaje__animal">
        <span className="pesaje__nombre">{nombre}</span>
        <button type="button" className="enlace" onClick={alQuitar}>
          Quitar
        </button>
      </div>
      {anterior === null ? null : <p className="pesaje__antes">{textoDeAntes(anterior, fecha)}</p>}
      {referencia.posterior === null ? null : (
        <p className="pesaje__antes">{textoDeDespues(referencia.posterior)}</p>
      )}

      {fila.resultado === 'hueco' ? (
        <div className="renglon__hueco">
          <p className="renglon__hueco-texto">No se pesó.</p>
          <button
            type="button"
            className="enlace"
            onClick={() => {
              alCambiar({ resultado: 'pesado' })
            }}
          >
            Sí se pesó
          </button>
        </div>
      ) : (
        <>
          <CampoDeKilos
            key={`kilos-${fila.id}`}
            etiqueta={`Kilos de ${nombre}`}
            valor={fila.kilos}
            enfocar
            {...(error === undefined ? {} : { error })}
            alCambiar={(kilos) => {
              alCambiar({ kilos })
            }}
            alTomarFoto={alAbrirFoto}
          />
          <div ref={ancla} />
          <SelectorDeCalidad
            key={`calidad-${fila.id}`}
            valor={fila.calidad}
            comparacion={comparacion}
            alElegir={(elegida) => {
              alCambiar({ calidad: elegida })
            }}
          />
          <div className="pesaje__acciones">
            <button type="button" className="pesaje__no" onClick={alHueco}>
              No se pesó
            </button>
            <button type="button" className="pesaje__siguiente" onClick={alSiguiente}>
              Siguiente
            </button>
          </div>
        </>
      )}
    </>
  )
}

function SelectorDeCalidad({
  valor,
  comparacion,
  alElegir,
}: {
  readonly valor: CalidadBorrador
  readonly comparacion: ComparacionDePeso | null
  readonly alElegir: (calidad: CalidadBorrador) => void
}) {
  const [abierta, setAbierta] = useState(false)

  return (
    <div className="pesaje__meta">
      <div className="pesaje__diferencia">
        {comparacion === null ? (
          <span />
        ) : (
          <span className="pesaje__pill">{textoDeLaComparacion(comparacion)}</span>
        )}
        <button
          type="button"
          className="pesaje__calidad"
          aria-expanded={abierta}
          onClick={() => {
            setAbierta((actual) => !actual)
          }}
        >
          {calidad(valor)}
          <IconoAbajo tamano={12} />
        </button>
      </div>
      {abierta ? (
        <Segmentado
          etiqueta="¿Cómo se obtuvo?"
          opciones={OPCIONES_DE_CALIDAD}
          valor={valor}
          alElegir={(elegida) => {
            if (esCalidad(elegida)) {
              alElegir(elegida)
            }
          }}
        />
      ) : null}
    </div>
  )
}
