import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'

import { guardarBorrador, leerBorrador, type BorradorDePesaje } from '../../dominio/borrador'
import { nuevoBorrador } from './modelo'

/**
 * El estado del borrador de pesaje: lo guardado en el celular, lo que el dueño
 * ha tocado y la propuesta de la vuelta anterior.
 *
 * Recibe los datos ya cargados —no consulta la API— para que la pieza se pueda
 * reusar desde otra pantalla. A cada cambio guarda en `localStorage`, que es lo
 * que salva la captura si el celular se apaga o se cierra la pestaña.
 */
export function useBorradorDePesaje({
  cuentaId,
  esperados,
  hatoCargando,
  hatoListo,
  hatoVacio,
  vueltaCargando,
  vueltaConError,
}: {
  readonly cuentaId: string
  readonly esperados: readonly string[]
  readonly hatoCargando: boolean
  readonly hatoListo: boolean
  readonly hatoVacio: boolean
  readonly vueltaCargando: boolean
  readonly vueltaConError: boolean
}): {
  readonly borrador: BorradorDePesaje | null
  readonly cambiar: Dispatch<SetStateAction<BorradorDePesaje | null>>
} {
  /**
   * Lo que había guardado en el celular al abrir la pantalla, si algo había.
   * Se recalcula solo cuando cambia la cuenta.
   */
  const guardado = useMemo(() => leerBorrador(cuentaId), [cuentaId])
  /** Lo que el dueño ha tocado en esta visita. `null` es «todavía no toca nada». */
  const [cambiado, setCambiado] = useState<BorradorDePesaje | null>(null)

  /**
   * La propuesta se arma una sola vez, cuando ya se sabe qué animales había en
   * la vuelta anterior. Sin vuelta anterior no se propone a nadie: el rancho no
   * ha pesado todavía y no se inventa qué animales se esperaban.
   *
   * `useMemo` y no un efecto: los ids se generan aquí y no pueden cambiar en
   * cada repintado, o un reintento mandaría otro comando.
   */
  const propuesto = useMemo(() => {
    // Sin cuenta no se propone nada: un borrador con `cuentaId` vacío no sería
    // de nadie y, al guardarse, pisaría el de la cuenta que sí estaba.
    if (cuentaId === '' || guardado !== null || hatoCargando || vueltaCargando) {
      return null
    }
    // Con el hato vacío no hay vuelta que proponer. Si se armara un borrador
    // con cero filas, el efecto de abajo lo guardaría en el celular y días
    // después —ya con animales— el dueño cargaría esa vuelta vieja y vacía.
    if (hatoListo && hatoVacio) {
      return null
    }
    return nuevoBorrador(cuentaId, vueltaConError ? [] : esperados)
  }, [
    guardado,
    cuentaId,
    hatoCargando,
    hatoListo,
    hatoVacio,
    vueltaCargando,
    vueltaConError,
    esperados,
  ])

  // Un borrador guardado manda sobre la propuesta: es lo último que el dueño
  // escribió, posiblemente a media captura.
  const borrador = cambiado ?? guardado ?? propuesto

  // A cada cambio se guarda el borrador. Es barato y es lo que salva la captura
  // si el celular se apaga o el dueño cierra la pestaña sin querer.
  useEffect(() => {
    // Un borrador sin cuenta no se guarda: todavía no se sabe de quién es, y
    // lo que hubiera en el celular no se toca hasta saberlo.
    if (borrador !== null && borrador.cuentaId !== '') {
      guardarBorrador(borrador)
    }
  }, [borrador])

  return { borrador, cambiar: setCambiado }
}
