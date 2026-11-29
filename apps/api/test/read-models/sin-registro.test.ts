import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { inicioSchema } from '@rancho/api-contracts'

import { sembrarRancho } from '../../src/infrastructure/db/semilla'
import { crearGrowth } from '../../src/modules/growth'
import { crearHerd } from '../../src/modules/herd'
import { crearJournal } from '../../src/modules/journal'
import { crearModelosDePresencia, type VistaDeInicio } from '../../src/read-models'
import { recordedBySchema } from '../../src/shared-kernel/actores'
import { nuevoId, ranchIdSchema, type RanchId } from '../../src/shared-kernel/ids'
import { abrirBaseDePruebas } from '../db/base-de-pruebas'

/**
 * «Sin ningún registro» con un rancho sintético.
 *
 * Hoy está fijo en 2026-11-24. Las altas se retrasan al 2026-01-01 para que
 * no tapen el hecho que se quiere leer: en la vida real el alta es el día en
 * que se anotó, y aquí se fija para que el último registro sea el que dice
 * la prueba.
 */

type Base = Awaited<ReturnType<typeof abrirBaseDePruebas>>['db']

const recordedBy = recordedBySchema.parse('22222222-2222-4222-8222-222222222222')
const HOY = '2026-11-24'
const ALTA = '2026-01-01T18:00:00.000Z'

let db: Base
let cerrar: () => Promise<void> = async () => {}
let ranchId: RanchId
let herd: ReturnType<typeof crearHerd>
let growth: ReturnType<typeof crearGrowth>
let modelos: ReturnType<typeof crearModelosDePresencia>

const ids = {
  soloAlta: nuevoId(),
  peso10: nuevoId(),
  peso4: nuevoId(),
  movido: nuevoId(),
  sanidad: nuevoId(),
  prenez: nuevoId(),
  toro: nuevoId(),
  cria: nuevoId(),
  foto: nuevoId(),
  corregido: nuevoId(),
  suelto: nuevoId(),
  destetado: nuevoId(),
  hueco: nuevoId(),
  salio: nuevoId(),
  potrero: nuevoId(),
}

beforeAll(async () => {
  const base = await abrirBaseDePruebas()
  db = base.db
  cerrar = base.cerrar
  const sembrado = await sembrarRancho(db, 'Rancho de prueba')
  ranchId = ranchIdSchema.parse(sembrado.id)
  herd = crearHerd(db)
  growth = crearGrowth(db, herd)
  modelos = crearModelosDePresencia(db)

  await animal(ids.soloAlta, 'Solo alta', 'cow')
  await animal(ids.peso10, 'Peso de hace 10', 'cow')
  await animal(ids.peso4, 'Peso reciente', 'cow')
  await animal(ids.movido, 'Movido', 'cow')
  await animal(ids.sanidad, 'Nota sin ver', 'cow')
  await animal(ids.prenez, 'Palpada sin ver', 'cow', 'female')
  await animal(ids.toro, 'Toro', 'bull', 'male')
  await animal(ids.foto, 'Con foto', 'cow')
  await animal(ids.corregido, 'Corregido', 'cow')
  await animal(ids.suelto, 'Peso suelto', 'calf')
  await animal(ids.destetado, 'Destetado', 'calf')
  await animal(ids.hueco, 'Con hueco', 'calf')
  await animal(ids.salio, 'Ya salió', 'bull', 'male')

  await pesar(ids.peso10, '2026-11-14')
  await pesar(ids.peso4, '2026-11-20')
  await pesar(ids.movido, '2026-06-01')
  await pesar(ids.corregido, '2026-06-01')
  await pesar(ids.hueco, '2026-06-01')
  await pesar(ids.salio, '2026-06-01')
  await growth.registrar({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    id: nuevoId(),
    fecha: '2026-11-20',
    filas: [{ id: nuevoId(), animalId: ids.hueco, resultado: 'hueco' }],
  })

  await herd.registrarPotrero({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    id: ids.potrero,
    nombre: 'Potrero norte',
  })
  await herd.asignarLugar({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    potreroId: ids.potrero,
    desde: '2026-11-12',
    animales: [{ animalId: ids.movido, asignacionId: nuevoId() }],
  })

  await herd.anotarSalud({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    tipo: 'vacuna',
    detalle: 'Se la pusieron sin verla',
    fecha: '2026-11-04',
    vioAlAnimal: false,
    animales: [{ animalId: ids.sanidad, notaId: nuevoId() }],
  })
  await herd.anotarDiagnostico({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    fecha: '2026-11-08',
    resultado: 'no_se',
    vioAlAnimal: false,
    animales: [{ animalId: ids.prenez, diagnosticoId: nuevoId() }],
  })
  await herd.registrarNacimiento({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    id: ids.cria,
    filiacionId: nuevoId(),
    nombre: 'Cría del toro',
    sexo: 'female',
    fechaNacimiento: '2026-11-09',
    precisionFecha: 'exact',
    madre: { certeza: 'unknown', animalId: null, motivo: null },
    padre: { certeza: 'inferred', animalId: ids.toro, motivo: 'otro', externo: null },
  })

  await herd.registrarSalida({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    animalId: ids.salio,
    version: 1,
    motivo: 'sale',
    fecha: '2026-11-01',
  })

  await db.execute(sql`
    UPDATE herd.animal
    SET recorded_at = ${ALTA}::timestamptz
    WHERE ranch_id = ${ranchId}
  `)

  await db.execute(sql`
    INSERT INTO herd.animal_photo (
      id, ranch_id, animal_id, evidence_id, thumbnail_evidence_id,
      version, recorded_by, recorded_at
    ) VALUES (
      ${nuevoId()}, ${ranchId}, ${ids.foto}, ${nuevoId()}, ${nuevoId()},
      1, ${recordedBy}, '2026-11-16T18:00:00.000Z'::timestamptz
    )
  `)
  await db.execute(sql`
    INSERT INTO herd.animal_correction (
      id, ranch_id, animal_id, field, previous_value, reason, corrected_by, corrected_at
    ) VALUES (
      ${nuevoId()}, ${ranchId}, ${ids.corregido}, 'nombre', 'Otro',
      'se anotó mal', ${recordedBy}, '2026-11-14T18:00:00.000Z'::timestamptz
    )
  `)
  const sesionSuelta = nuevoId()
  await db.execute(sql`
    INSERT INTO growth.weighing_session (
      id, ranch_id, weighed_on, recorded_by, recorded_at, command_id, kind
    ) VALUES (
      ${sesionSuelta}, ${ranchId}, '2026-11-13'::date, ${recordedBy},
      '2026-11-13T18:00:00.000Z'::timestamptz, ${nuevoId()}, 'suelto'
    )
  `)
  await db.execute(sql`
    INSERT INTO growth.weighing_line (
      id, ranch_id, session_id, animal_id, position, result, kilos, quality, version
    ) VALUES (
      ${nuevoId()}, ${ranchId}, ${sesionSuelta}, ${ids.suelto}, 0,
      'weighed', '180.000', 'declared', 1
    )
  `)
  await db.execute(sql`
    INSERT INTO herd.weaning (
      id, ranch_id, animal_id, occurred_on, date_precision, version, recorded_by, recorded_at
    ) VALUES (
      ${nuevoId()}, ${ranchId}, ${ids.destetado}, NULL, NULL, 1, ${recordedBy},
      '2026-11-10T18:00:00.000Z'::timestamptz
    )
  `)
}, 60_000)

afterAll(async () => {
  await cerrar()
})

describe('días sin ningún registro', () => {
  it('el último registro toma cualquier hecho, el movimiento cuenta y la baja no entra', async () => {
    const sinLimite = await modelos.inicio(ranchId, { hoy: HOY })
    expect(sinLimite.paraRevisar.limiteDeDiasSinRegistro).toBeNull()
    expect(sinLimite.paraRevisar.sinRegistro).toEqual([])
    expect(inicioSchema.parse(sinLimite).paraRevisar.sinRegistro).toEqual([])

    const journal = crearJournal(db, herd)
    await journal.ponerLimite({
      commandId: nuevoId(),
      ranchId,
      recordedBy,
      dias: 7,
      version: null,
    })

    const vista = await modelos.inicio(ranchId, { hoy: HOY })
    expect(inicioSchema.parse(vista)).toEqual(vista)
    expect(vista.paraRevisar.limiteDeDiasSinRegistro).toBe(7)

    const lista = vista.paraRevisar.sinRegistro
    const idsEnLista = lista.map((animal) => animal.animalId)
    expect(idsEnLista).not.toContain(ids.salio)
    expect(idsEnLista).not.toContain(ids.peso4)

    const dias = lista.map((animal) => animal.dias)
    expect(dias).toEqual([...dias].sort((a, b) => b - a))
    for (const animal of lista) {
      expect(animal.dias).toBeGreaterThan(7)
    }

    expect(de(lista, ids.soloAlta)).toMatchObject({
      origen: 'alta',
      dias: diasEntre('2026-01-01', HOY),
    })
    expect(de(lista, ids.peso10)).toMatchObject({ origen: 'peso', dias: 10 })
    expect(de(lista, ids.suelto)).toMatchObject({ origen: 'peso', dias: 11 })
    expect(de(lista, ids.sanidad)).toMatchObject({
      origen: 'sanidad',
      dias: diasEntre('2026-11-04', HOY),
    })
    expect(de(lista, ids.prenez)).toMatchObject({ origen: 'prenez', dias: 16 })
    expect(de(lista, ids.toro)).toMatchObject({ origen: 'nacimiento', dias: 15 })
    expect(de(lista, ids.cria)).toMatchObject({ origen: 'nacimiento', dias: 15 })
    expect(de(lista, ids.destetado)).toMatchObject({ origen: 'destete', dias: 14 })
    expect(de(lista, ids.foto)).toMatchObject({ origen: 'foto', dias: 8 })
    expect(de(lista, ids.corregido)).toMatchObject({ origen: 'correccion', dias: 10 })
    // El hueco del 20 de noviembre no es un registro: sigue contando el peso de junio.
    expect(de(lista, ids.hueco)).toMatchObject({
      origen: 'peso',
      dias: diasEntre('2026-06-01', HOY),
    })

    // El movimiento cuenta aquí y no cuenta como haberlo visto.
    expect(de(lista, ids.movido)).toMatchObject({ origen: 'potrero', dias: 12 })
    const visto = await modelos.ultimaObservacion(ranchId, ids.movido, HOY)
    expect(visto?.observacion?.origen).toBe('pesaje')
    expect(visto?.observacion?.fecha).toBe('2026-06-01')
    expect((await modelos.ultimaObservacion(ranchId, ids.sanidad, HOY))?.observacion).toBeNull()
  })
})

function de(lista: VistaDeInicio['paraRevisar']['sinRegistro'], id: string) {
  const animal = lista.find((candidato) => candidato.animalId === id)
  expect(animal, id).toBeDefined()
  return animal
}

function diasEntre(desde: string, hasta: string): number {
  const [anioA, mesA, diaA] = desde.split('-').map(Number)
  const [anioB, mesB, diaB] = hasta.split('-').map(Number)
  const inicio = Date.UTC(anioA ?? 0, (mesA ?? 1) - 1, diaA ?? 1)
  const fin = Date.UTC(anioB ?? 0, (mesB ?? 1) - 1, diaB ?? 1)
  return (fin - inicio) / 86_400_000
}

async function animal(
  id: string,
  nombre: string,
  categoria: 'calf' | 'cow' | 'bull',
  sexo?: 'female' | 'male',
): Promise<void> {
  await herd.registrar({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    id,
    nombre,
    categoria,
    ...(sexo === undefined ? {} : { sexo }),
  })
}

async function pesar(animalId: string, fecha: string): Promise<void> {
  await growth.registrar({
    commandId: nuevoId(),
    ranchId,
    recordedBy,
    id: nuevoId(),
    fecha,
    filas: [
      {
        id: nuevoId(),
        animalId,
        resultado: 'pesado',
        kilos: '320.000',
        calidad: 'measured',
      },
    ],
  })
}
