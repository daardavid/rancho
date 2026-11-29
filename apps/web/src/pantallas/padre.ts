/**
 * El padre que se está eligiendo, antes de mandarlo.
 *
 * La certeza empieza en blanco: no se inventa. «No sé» es una elección.
 * Un toro de fuera es texto, no un animal del hato.
 */

export type MotivoDePadre = 'parto_visto' | 'dicho_de_trabajador' | 'otro'
export type CertezaDePadre = '' | 'observed' | 'inferred' | 'unknown' | 'unico_toro'

export type EstadoDePadre = {
  readonly animalId: string | null
  readonly modoExterno: boolean
  readonly nombreExterno: string
  readonly notaExterna: string
  readonly certeza: CertezaDePadre
  readonly motivo: MotivoDePadre | ''
}

export type LadoDePadre = {
  readonly certeza: 'observed' | 'inferred' | 'unknown'
  readonly animalId: string | null
  readonly motivo: 'parto_visto' | 'dicho_de_trabajador' | 'unico_toro' | 'otro' | null
  readonly externo: { readonly nombre: string; readonly nota: string | null } | null
}

export const padreSinElegir: EstadoDePadre = {
  animalId: null,
  modoExterno: false,
  nombreExterno: '',
  notaExterna: '',
  certeza: '',
  motivo: '',
}

/**
 * Arma el padre del comando. Sin elección, queda en «No sé»: la certeza no se
 * inventa. Si ya hay un padre y falta la certeza, se pide.
 */
export function ladoDePadreElegido(estado: EstadoDePadre): LadoDePadre | string {
  if (estado.certeza === 'unknown') {
    return { certeza: 'unknown', animalId: null, motivo: null, externo: null }
  }
  if (estado.certeza === 'unico_toro') {
    if (estado.animalId === null) {
      return 'Elige al único toro o di la certeza del padre.'
    }
    return { certeza: 'inferred', animalId: estado.animalId, motivo: 'unico_toro', externo: null }
  }

  const nombre = estado.nombreExterno.trim()
  const hayExterno = estado.modoExterno && nombre !== ''
  const hayHato = estado.animalId !== null && !estado.modoExterno

  if (estado.modoExterno && nombre === '') {
    return 'Escribe el nombre o la seña del toro de fuera, o quítalo.'
  }
  if (!hayExterno && !hayHato) {
    if (estado.certeza === 'observed' || estado.certeza === 'inferred') {
      return 'Elige al padre o anota el toro de fuera.'
    }
    return { certeza: 'unknown', animalId: null, motivo: null, externo: null }
  }
  if (estado.certeza === '') {
    return 'Di si viste al padre, si lo inferiste o si no sabes.'
  }
  if (estado.certeza === 'inferred' && estado.motivo === '') {
    return 'Di por qué el padre queda inferido.'
  }

  const nota = estado.notaExterna.trim()
  const motivo = estado.certeza === 'inferred' && estado.motivo !== '' ? estado.motivo : null
  if (hayExterno) {
    return {
      certeza: estado.certeza,
      animalId: null,
      motivo,
      externo: { nombre, nota: nota === '' ? null : nota },
    }
  }
  return {
    certeza: estado.certeza,
    animalId: estado.animalId,
    motivo,
    externo: null,
  }
}
