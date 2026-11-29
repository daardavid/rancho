import { sql, type SQL } from 'drizzle-orm'

import type { EjecutorSql } from '../infrastructure/db/filas'
import { filasDe } from '../infrastructure/db/filas'
import type { RanchId } from '../shared-kernel/ids'

/**
 * «Sin ningún registro» no es «sin verse».
 *
 * Cuenta cualquier hecho anotado sobre el animal: alta, peso de vuelta o
 * suelto, nacimiento (cría, madre o padre), nota de sanidad, destete,
 * diagnóstico de preñez, movimiento de potrero, foto y corrección. Un hueco
 * de pesaje no es un hecho: es la ausencia del peso. Una asignación de
 * potrero sí cuenta aquí, aunque no cuente como haberlo visto.
 *
 * La fecha es la del hecho. Si el hecho no tiene día (un nacimiento en «No
 * sé», un destete sin fecha, una foto, una corrección), cuenta el día en que
 * se anotó, en `America/Mexico_City`. Si el mismo día hay dos, gana el que se
 * registró después.
 *
 * El límite lo pone el dueño. Sin límite esta consulta no arma lista: quien
 * llama no debe pedirla.
 */

export type OrigenDeRegistro =
  | 'alta'
  | 'peso'
  | 'nacimiento'
  | 'sanidad'
  | 'destete'
  | 'prenez'
  | 'potrero'
  | 'foto'
  | 'correccion'

export type AnimalSinRegistro = {
  readonly animalId: string
  readonly nombre: string | null
  readonly categoria: 'calf' | 'cow' | 'bull' | 'other' | 'unknown'
  readonly dias: number
  readonly origen: OrigenDeRegistro
}

const ORIGENES: readonly OrigenDeRegistro[] = [
  'alta',
  'peso',
  'nacimiento',
  'sanidad',
  'destete',
  'prenez',
  'potrero',
  'foto',
  'correccion',
]

const CATEGORIAS = ['calf', 'cow', 'bull', 'other', 'unknown'] as const
const ZONA_DEL_RANCHO = 'America/Mexico_City'

type FilaDeLimite = {
  days: unknown
}

type FilaSinRegistro = {
  animal_id: string
  nombre: string | null
  categoria: string
  origen: string
  dias: unknown
}

/**
 * El número vigente, o `null` si el dueño no puso límite (no hay fila, o la
 * vació). Cero es un límite puesto, no la ausencia de uno.
 */
export async function limiteDeDiasSinRegistro(db: EjecutorSql, ranchId: RanchId): Promise<number | null> {
  const filas = filasDe<FilaDeLimite>(
    await db.execute(sql`
      SELECT days
      FROM journal.record_silence_limit
      WHERE ranch_id = ${ranchId}
    `),
  )
  const fila = filas[0]
  if (fila === undefined || fila.days === null) {
    return null
  }
  return entero(fila.days)
}

/**
 * Activos cuyo último registro lleva más días que `limite`, del que más
 * lleva al que menos. Un dado de baja no entra. `limite` ya lo eligió el dueño.
 */
export async function animalesSinRegistro(
  db: EjecutorSql,
  ranchId: RanchId,
  hoy: string,
  limite: number,
): Promise<AnimalSinRegistro[]> {
  const filas = filasDe<FilaSinRegistro>(
    await db.execute(sql`
      WITH ultimo AS (
        ${ultimoRegistro(ranchId)}
      )
      SELECT
        animal.id AS animal_id,
        animal.name AS nombre,
        animal.category AS categoria,
        ultimo.origen,
        (${hoy}::date - ultimo.fecha)::int AS dias
      FROM herd.animal animal
      JOIN ultimo ON ultimo.animal_id = animal.id
      WHERE animal.ranch_id = ${ranchId}
        AND animal.active
        AND (${hoy}::date - ultimo.fecha) > ${limite}
      ORDER BY dias DESC, animal.name NULLS LAST, animal.id
    `),
  )
  return filas.map((fila) => ({
    animalId: fila.animal_id,
    nombre: fila.nombre,
    categoria: categoria(fila.categoria),
    dias: entero(fila.dias),
    origen: origen(fila.origen),
  }))
}

/**
 * Una fila por animal: el hecho más reciente. La alta está siempre, así que
 * un animal sin otra anotación igual tiene fecha: el día en que se dio de alta.
 *
 * `fecha` nula en el hecho se resuelve al día de `registrado_en` antes de
 * ordenar. Si se ordenara la fecha cruda, una corrección (sin día propio)
 * perdería contra un peso viejo.
 */
function ultimoRegistro(ranchId: RanchId): SQL {
  return sql`
    SELECT DISTINCT ON (animal_id)
      animal_id,
      fecha,
      origen,
      origen_id
    FROM (
      SELECT
        animal_id,
        COALESCE(fecha, (timezone(${ZONA_DEL_RANCHO}, registrado_en))::date) AS fecha,
        origen,
        origen_id,
        registrado_en
      FROM (
      SELECT
        animal.id AS animal_id,
        NULL::date AS fecha,
        'alta' AS origen,
        animal.id AS origen_id,
        animal.recorded_at AS registrado_en
      FROM herd.animal animal
      WHERE animal.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        linea.animal_id,
        sesion.weighed_on,
        'peso',
        linea.id,
        sesion.recorded_at
      FROM growth.weighing_line linea
      JOIN growth.weighing_session sesion
        ON sesion.id = linea.session_id AND sesion.ranch_id = linea.ranch_id
      WHERE linea.ranch_id = ${ranchId}
        AND linea.result = 'weighed'
      UNION ALL
      SELECT
        filiacion.offspring_id,
        filiacion.birth_date,
        'nacimiento',
        filiacion.id,
        filiacion.recorded_at
      FROM herd.parentage_record filiacion
      WHERE filiacion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        filiacion.dam_id,
        filiacion.birth_date,
        'nacimiento',
        filiacion.id,
        filiacion.recorded_at
      FROM herd.parentage_record filiacion
      WHERE filiacion.ranch_id = ${ranchId}
        AND filiacion.dam_id IS NOT NULL
      UNION ALL
      SELECT
        filiacion.sire_id,
        filiacion.birth_date,
        'nacimiento',
        filiacion.id,
        filiacion.recorded_at
      FROM herd.parentage_record filiacion
      WHERE filiacion.ranch_id = ${ranchId}
        AND filiacion.sire_id IS NOT NULL
      UNION ALL
      SELECT
        nota.animal_id,
        nota.occurred_on,
        'sanidad',
        nota.id,
        nota.recorded_at
      FROM herd.health_event nota
      WHERE nota.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        destete.animal_id,
        destete.occurred_on,
        'destete',
        destete.id,
        destete.recorded_at
      FROM herd.weaning destete
      WHERE destete.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        diagnostico.animal_id,
        diagnostico.occurred_on,
        'prenez',
        diagnostico.id,
        diagnostico.recorded_at
      FROM herd.pregnancy_check diagnostico
      WHERE diagnostico.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        lugar.animal_id,
        lugar.valid_from,
        'potrero',
        lugar.id,
        lugar.recorded_at
      FROM herd.location_assignment lugar
      WHERE lugar.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        foto.animal_id,
        NULL::date,
        'foto',
        foto.id,
        foto.recorded_at
      FROM herd.animal_photo foto
      WHERE foto.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        correccion.animal_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.animal_correction correccion
      WHERE correccion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        correccion.animal_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.animal_exit_correction correccion
      WHERE correccion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        filiacion.offspring_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.parentage_correction correccion
      JOIN herd.parentage_record filiacion
        ON filiacion.id = correccion.parentage_id
      WHERE correccion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        correccion.previous_dam_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.parentage_correction correccion
      WHERE correccion.ranch_id = ${ranchId}
        AND correccion.previous_dam_id IS NOT NULL
      UNION ALL
      SELECT
        correccion.previous_sire_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.parentage_correction correccion
      WHERE correccion.ranch_id = ${ranchId}
        AND correccion.previous_sire_id IS NOT NULL
      UNION ALL
      SELECT
        nota.animal_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.health_event_correction correccion
      JOIN herd.health_event nota ON nota.id = correccion.health_event_id
      WHERE correccion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        diagnostico.animal_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.pregnancy_check_correction correccion
      JOIN herd.pregnancy_check diagnostico
        ON diagnostico.id = correccion.pregnancy_check_id
      WHERE correccion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        destete.animal_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM herd.weaning_correction correccion
      JOIN herd.weaning destete ON destete.id = correccion.weaning_id
      WHERE correccion.ranch_id = ${ranchId}
      UNION ALL
      SELECT
        linea.animal_id,
        NULL::date,
        'correccion',
        correccion.id,
        correccion.corrected_at
      FROM growth.weight_correction correccion
      JOIN growth.weighing_line linea
        ON linea.id = correccion.line_id AND linea.ranch_id = correccion.ranch_id
      WHERE correccion.ranch_id = ${ranchId}
      ) fuentes
    ) resuelto
    ORDER BY animal_id, fecha DESC, registrado_en DESC, origen_id DESC
  `
}

function categoria(valor: string): AnimalSinRegistro['categoria'] {
  const encontrada = CATEGORIAS.find((candidata) => candidata === valor)
  if (encontrada === undefined) {
    throw new Error(`La base devolvió una categoría que no se puede leer: ${valor}`)
  }
  return encontrada
}

function origen(valor: string): OrigenDeRegistro {
  const encontrado = ORIGENES.find((candidato) => candidato === valor)
  if (encontrado === undefined) {
    throw new Error(`La base devolvió un origen que no se puede leer: ${valor}`)
  }
  return encontrado
}

function entero(valor: unknown): number {
  if (typeof valor === 'number' && Number.isInteger(valor)) {
    return valor
  }
  if (typeof valor === 'string' && /^-?\d+$/.test(valor)) {
    return Number(valor)
  }
  throw new Error('La base devolvió un entero que no se puede leer.')
}
