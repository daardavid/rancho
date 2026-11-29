import { useState } from 'react'

import { coincide, nombreVisible, normalizar } from '../dominio/animal'
import { MOTIVOS_DE_LA_MADRE, opcionesElegibles, tipoDeMarca, categoria } from '../dominio/etiquetas'
import type { Animal } from '../dominio/tipos'
import { Miniatura } from '../ui/Miniatura'
import { CampoDeTexto } from '../ui/Campos'
import { Pildoras } from '../ui/Pildoras'
import { Segmentado } from '../ui/Segmentado'
import {
  padreSinElegir,
  type EstadoDePadre,
  type MotivoDePadre,
} from './padre'

/**
 * Elegir al padre: un macho del hato, un toro de fuera o «No sé».
 *
 * La certeza no viene marcada. «Inferido: único toro» es un atajo y solo
 * aparece cuando hay un solo toro activo. El toro de fuera es un texto: no
 * crea un animal.
 */

const OPCIONES_DE_MOTIVO = opcionesElegibles(MOTIVOS_DE_LA_MADRE)
const CERTEZA_DEL_PADRE = [
  { valor: 'observed', texto: 'Lo vi' },
  { valor: 'inferred', texto: 'Inferido' },
  { valor: 'unknown', texto: 'No sé' },
]

export function ElegirPadre({
  candidatos,
  toroUnico,
  estado,
  nombreRespaldo,
  alCambiar,
}: {
  readonly candidatos: readonly Animal[]
  readonly toroUnico: Animal | undefined
  readonly estado: EstadoDePadre
  readonly nombreRespaldo: string | null
  readonly alCambiar: (estado: EstadoDePadre) => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const elegido = candidatos.find((animal) => animal.id === estado.animalId) ?? null
  const limpio = normalizar(busqueda)
  const encontradas = limpio === '' ? [] : candidatos.filter((animal) => coincide(animal, limpio))
  const nombreDelToro = toroUnico === undefined ? '' : nombreVisible(toroUnico)
  const muestraBuscador = estado.animalId === null && !estado.modoExterno
  const atajoMarcado =
    toroUnico !== undefined && estado.animalId === toroUnico.id && estado.certeza === 'unico_toro'
  let certezaVisible: string = estado.certeza
  if (atajoMarcado) {
    certezaVisible = ''
  } else if (estado.certeza === 'unico_toro') {
    certezaVisible = 'inferred'
  }

  return (
    <div className="campo">
      <p className="campo__etiqueta" id="padre-etiqueta">
        Padre
      </p>
      <p className="campo__ayuda">
        Se busca por nombre, seña o arete. Salen los machos activos y los de sexo «No sé». Un toro
        de fuera se escribe: no entra al hato y no tiene ficha.
      </p>

      {muestraBuscador ? (
        <>
          <BuscarPadre
            valor={busqueda}
            alCambiar={setBusqueda}
            encontradas={encontradas}
            alElegir={(id) => {
              setBusqueda('')
              alCambiar({
                animalId: id,
                modoExterno: false,
                nombreExterno: '',
                notaExterna: '',
                certeza: '',
                motivo: '',
              })
            }}
          />
          {limpio !== '' && encontradas.length === 0 ? (
            <p className="campo__ayuda" role="status">
              Ningún macho activo coincide. Revisa cómo se escribe, anota un toro de fuera o déjalo
              en «No sé».
            </p>
          ) : null}
          <button
            type="button"
            className="enlace"
            onClick={() => {
              alCambiar({
                ...padreSinElegir,
                modoExterno: true,
              })
            }}
          >
            Toro de fuera
          </button>
        </>
      ) : null}

      {estado.animalId !== null && !estado.modoExterno ? (
        <div className="eleccion">
          <span className="eleccion__quien">
            {elegido === null ? null : <Miniatura id={elegido.foto?.miniaturaId} />}
            <span className="eleccion__nombre">
              {elegido === null ? (nombreRespaldo ?? 'Sin nombre o seña') : nombreVisible(elegido)}
            </span>
          </span>
          <button
            type="button"
            className="enlace"
            onClick={() => {
              alCambiar(padreSinElegir)
            }}
          >
            Quitar
          </button>
        </div>
      ) : null}

      {estado.modoExterno ? (
        <>
          <CampoDeTexto
            etiqueta="Nombre o seña del toro"
            valor={estado.nombreExterno}
            alCambiar={(nombreExterno) => {
              alCambiar({ ...estado, nombreExterno, animalId: null })
            }}
            marcador="Moro"
          />
          <CampoDeTexto
            etiqueta="Nota del toro"
            valor={estado.notaExterna}
            alCambiar={(notaExterna) => {
              alCambiar({ ...estado, notaExterna })
            }}
            marcador="Prestado de don X"
            ayuda="Si hace falta. Por ejemplo, de quién está prestado."
            maxLength={2000}
          />
          <button
            type="button"
            className="enlace"
            onClick={() => {
              alCambiar(padreSinElegir)
            }}
          >
            Quitar toro de fuera
          </button>
        </>
      ) : null}

      {toroUnico === undefined ? null : (
        <>
          <button
            type="button"
            className="enlace"
            aria-pressed={atajoMarcado}
            onClick={() => {
              alCambiar({
                animalId: toroUnico.id,
                modoExterno: false,
                nombreExterno: '',
                notaExterna: '',
                certeza: 'unico_toro',
                motivo: '',
              })
            }}
          >
            {`Inferido: único toro (${nombreDelToro})`}
          </button>
          <p className="campo__ayuda">
            «Inferido: único toro» no lo marca como padre seguro. Hay un solo toro activo:{' '}
            {nombreDelToro}.
          </p>
        </>
      )}

      {estado.certeza === 'unico_toro' && !atajoMarcado ? (
        <p className="campo__ayuda">Quedó inferido: único toro.</p>
      ) : null}

      <Segmentado
        etiqueta="Certeza del padre"
        opciones={CERTEZA_DEL_PADRE}
        valor={certezaVisible}
        alElegir={(valor) => {
          const certeza = valor as 'observed' | 'inferred' | 'unknown'
          if (certeza === 'unknown') {
            alCambiar({ ...padreSinElegir, certeza: 'unknown' })
            return
          }
          alCambiar({
            ...estado,
            certeza,
            motivo: certeza === 'inferred' ? estado.motivo : '',
          })
        }}
      />
      {estado.certeza === 'inferred' ? (
        <Pildoras
          etiqueta="Por qué queda inferido"
          opciones={OPCIONES_DE_MOTIVO}
          valor={estado.motivo}
          alElegir={(valor) => {
            alCambiar({ ...estado, motivo: valor as MotivoDePadre })
          }}
        />
      ) : null}
    </div>
  )
}

function BuscarPadre({
  valor,
  alCambiar,
  encontradas,
  alElegir,
}: {
  readonly valor: string
  readonly alCambiar: (valor: string) => void
  readonly encontradas: readonly Animal[]
  readonly alElegir: (id: string) => void
}) {
  return (
    <div className="madre__buscador">
      <CampoDeTexto
        etiqueta="Buscar el padre"
        valor={valor}
        alCambiar={alCambiar}
        ayuda="Por nombre, seña o arete."
      />
      {encontradas.length === 0 ? null : (
        <ul className="pesaje__lista">
          {encontradas.map((animal) => (
            <li key={animal.id}>
              <button
                type="button"
                className="pesaje__sugerido"
                onClick={() => {
                  alElegir(animal.id)
                }}
              >
                <Miniatura id={animal.foto?.miniaturaId} />
                <span className="pesaje__sugerido-texto">
                  <span className="pesaje__sugerido-nombre">{nombreVisible(animal)}</span>
                  <span className="pesaje__sugerido-datos">{datosDelPadre(animal)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function datosDelPadre(animal: Animal): string {
  const puesto = animal.marcas.find((marca) => marca.estado === 'active')
  const arete =
    puesto === undefined ? 'Sin arete puesto' : `${tipoDeMarca(puesto.tipo)} ${puesto.valor}`
  return `${arete} · ${categoria(animal.categoria)}`
}
