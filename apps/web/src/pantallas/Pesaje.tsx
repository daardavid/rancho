import { useMemo } from 'react'

import { useHato } from '../api/hato'
import { usePesosConocidos, useUltimaSesion } from '../api/pesajes'
import { useSesion } from '../api/sesion'
import { irA } from '../ruta'
import { AvisoDeError, BotonGrande, Cargando } from '../ui/Avisos'
import { EncabezadoDelRancho } from './EncabezadoDelRancho'
import { EditorDeSesion } from './pesaje/EditorDeSesion'
import { agruparPesos } from './pesaje/modelo'
import { useBorradorDePesaje } from './pesaje/useBorradorDePesaje'
import { TarjetaDelPrimerAnimal } from './TarjetaDelPrimerAnimal'

/**
 * Una vuelta por la báscula, de un animal a la vez
 * ([Pesaje](../../../../../docs/design/maqueta/Pesaje.dc.html)).
 *
 * La sesión ya viene armada con los de la vuelta anterior como esperados,
 * porque casi siempre son los mismos. El dueño escribe los kilos del que está
 * en la báscula, toma la foto con un toque y pasa al siguiente. Los ya
 * capturados quedan abajo, para reabrirlos si hay que corregir.
 *
 * Dos cosas se cuidan aquí porque cuestan caro si se pierden:
 *
 * 1. **Nada escrito se pierde al recargar.** El borrador vive en el celular
 *    con el id de la sesión y el id del comando ya generados.
 * 2. **Un reintento no duplica.** Esos dos ids se generan una vez y no cambian
 *    aunque se caiga la señal o se recargue: la API devuelve la sesión que ya
 *    guardó en vez de crear otra.
 *
 * Esta pantalla solo carga los datos y decide qué se pinta. El formulario y sus
 * piezas viven en `pantallas/pesaje/`.
 */
export function Pesaje() {
  const hato = useHato()
  const ultima = useUltimaSesion()
  const conocidos = usePesosConocidos()
  const sesion = useSesion()

  /**
   * Quién está capturando. `App` solo pinta esta pantalla con la sesión ya
   * resuelta, así que aquí se sabe; la cadena vacía es solo un respaldo y no
   * coincide con ningún borrador.
   */
  const cuentaId = sesion.data?.cuentaId ?? ''

  const idsActivos = useMemo(
    () => new Set((hato.data?.animales ?? []).map((animal) => animal.id)),
    [hato.data],
  )

  const esperados = useMemo(() => {
    if (ultima.data === null || ultima.data === undefined) {
      return []
    }
    // Quien ya salió del hato no entra a la vuelta nueva.
    return ultima.data.filas.map((fila) => fila.animalId).filter((id) => idsActivos.has(id))
  }, [ultima.data, idsActivos])

  const pesosPorAnimal = useMemo(
    () => agruparPesos(conocidos.data?.pesos ?? []),
    [conocidos.data],
  )

  const { borrador, cambiar } = useBorradorDePesaje({
    cuentaId,
    esperados,
    hatoCargando: hato.isPending,
    hatoListo: hato.isSuccess,
    hatoVacio: (hato.data?.animales.length ?? 0) === 0,
    vueltaCargando: ultima.isPending,
    vueltaConError: ultima.isError,
  })

  if (hato.isError) {
    return (
      <main className="pantalla">
        <AvisoDeError error={hato.error} />
        <BotonGrande alTocar={() => void hato.refetch()}>Volver a intentar</BotonGrande>
        <BotonGrande
          secundario
          alTocar={() => {
            irA({ nombre: 'hato' })
          }}
        >
          Regresar al hato
        </BotonGrande>
      </main>
    )
  }

  const animales = hato.data?.animales ?? []

  // Con el hato vacío no hay nada que pesar: se manda a dar de alta primero, en
  // vez de ofrecer «Agregar otro animal» y un «Guardar pesaje (0)» que no
  // guardaría nada. Va antes del borrador porque sin animales tampoco hay
  // borrador que armar. Lo que hubiera guardado no se toca: si el hato se vació
  // a media captura, lo escrito sigue en este celular.
  if (hato.isSuccess && animales.length === 0) {
    return (
      <main className="pantalla pantalla--hato">
        <EncabezadoDelRancho titulo="Pesaje" subtitulo="Todavía no hay animales en el hato" />
        <TarjetaDelPrimerAnimal />
      </main>
    )
  }

  if (borrador === null) {
    return (
      <main className="pantalla">
        <Cargando que="Armando la sesión de pesaje…" />
      </main>
    )
  }

  const porAnimal = new Map(animales.map((animal) => [animal.id, animal]))

  // Una fila esperada cuyo animal ya no está en el hato no se propone, pero
  // tampoco se borra a escondidas: se enseña sin nombre para que el dueño
  // decida qué hacer con ella.
  return (
    <EditorDeSesion
      borrador={borrador}
      cuentaId={cuentaId}
      animales={animales}
      porAnimal={porAnimal}
      pesosPorAnimal={pesosPorAnimal}
      sinHistoria={conocidos.isError}
      huboVueltaAnterior={ultima.data !== null && ultima.data !== undefined}
      alCambiar={cambiar}
    />
  )
}
