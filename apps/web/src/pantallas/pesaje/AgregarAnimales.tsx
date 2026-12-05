import { useMemo, useState } from 'react'

import { coincide, normalizar, nombreVisible } from '../../dominio/animal'
import type { FilaBorrador } from '../../dominio/borrador'
import type { Animal } from '../../dominio/tipos'
import { BotonSecundario } from '../../ui/Botones'
import { CampoDeTexto } from '../../ui/Campos'
import { IconoMas } from '../../ui/iconos'
import { Miniatura } from '../../ui/Miniatura'
import { datosDelAnimal } from './modelo'

/**
 * El panel de «Agregar otro animal»: el atajo de los becerros activos y la
 * búsqueda que deja marcar varios y agregarlos de un solo toque.
 *
 * Recibe el hato y las filas de la sesión; avisa qué animales agregar. Marcar
 * no toca la sesión, así que desmarcar nunca borra kilos ya escritos.
 */
export function AgregarAnimales({
  animales,
  filas,
  alAgregar,
}: {
  readonly animales: readonly Animal[]
  readonly filas: readonly FilaBorrador[]
  readonly alAgregar: (animalIds: readonly string[]) => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [marcados, setMarcados] = useState<readonly string[]>([])

  const sugeridos = useMemo(() => {
    const enLaSesion = new Set(filas.map((fila) => fila.animalId))
    const limpio = normalizar(busqueda)
    return animales.filter(
      (animal) => !enLaSesion.has(animal.id) && (limpio === '' || coincide(animal, limpio)),
    )
  }, [animales, filas, busqueda])

  /**
   * Los becerros activos que todavía no están en la sesión.
   *
   * Es el atajo de la vuelta de la manga: el hato trae solo activos, así que un
   * becerro dado de baja no puede aparecer aquí. Lo dice la categoría, no la
   * edad: una cría con categoría «No sé» no se agrega por este botón.
   */
  const becerrosFuera = useMemo(() => {
    const enLaSesion = new Set(filas.map((fila) => fila.animalId))
    return animales.filter((animal) => animal.categoria === 'calf' && !enLaSesion.has(animal.id))
  }, [animales, filas])

  const agregar = (animalIds: readonly string[]): void => {
    alAgregar(animalIds)
    setBusqueda('')
    setBuscando(false)
    setMarcados([])
  }

  return (
    <>
      <button
        type="button"
        className="pesaje__agregar"
        onClick={() => {
          setBuscando((actual) => !actual)
          // Cerrar la lista descarta lo marcado: no se agrega a escondidas lo
          // que se marcó antes de cerrarla.
          setMarcados([])
          setBusqueda('')
        }}
      >
        <IconoMas tamano={18} />
        Agregar otro animal
      </button>

      {buscando ? (
        <div className="pesaje__extra">
          {becerrosFuera.length === 0 ? null : (
            <BotonSecundario
              alTocar={() => {
                agregar(becerrosFuera.map((animal) => animal.id))
              }}
            >
              {becerrosFuera.length === 1
                ? 'Agregar el becerro activo'
                : `Agregar los ${String(becerrosFuera.length)} becerros activos`}
            </BotonSecundario>
          )}
          <CampoDeTexto
            etiqueta="Buscar"
            valor={busqueda}
            alCambiar={setBusqueda}
            ayuda="Por nombre, seña o arete. Marca los que quieras y agrégalos de una vez."
          />
          {sugeridos.length === 0 ? (
            <p className="campo__ayuda">
              {animales.length === 0
                ? 'Todavía no hay animales en el hato. Dalos de alta primero.'
                : 'Ningún animal coincide o ya está en la sesión.'}
            </p>
          ) : (
            <ul className="pesaje__lista">
              {sugeridos.map((animal) => {
                const marcado = marcados.includes(animal.id)
                const nombre = nombreVisible(animal)
                return (
                  <li key={animal.id}>
                    <label
                      className={
                        marcado
                          ? 'pesaje__sugerido pesaje__sugerido--marcado'
                          : 'pesaje__sugerido'
                      }
                    >
                      <input
                        type="checkbox"
                        className="pesaje__sugerido-casilla"
                        checked={marcado}
                        aria-label={`Elegir a ${nombre}`}
                        onChange={(evento) => {
                          setMarcados((actuales) =>
                            evento.target.checked
                              ? [...actuales, animal.id]
                              : actuales.filter((id) => id !== animal.id),
                          )
                        }}
                      />
                      <Miniatura id={animal.foto?.miniaturaId} />
                      <span className="pesaje__sugerido-texto">
                        <span className="pesaje__sugerido-nombre">{nombre}</span>
                        <span className="pesaje__sugerido-datos">{datosDelAnimal(animal)}</span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          {/* Un solo animal se agrega con su casilla y «Agregar»; el atajo de
              «Agregar todos los becerros» está arriba, siempre visible. */}
          <BotonSecundario
            alTocar={() => {
              agregar(marcados)
            }}
            deshabilitado={marcados.length === 0}
          >
            {marcados.length === 0
              ? 'Agregar los marcados'
              : marcados.length === 1
                ? 'Agregar 1 animal'
                : `Agregar ${String(marcados.length)} animales`}
          </BotonSecundario>
        </div>
      ) : null}
    </>
  )
}
