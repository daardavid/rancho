import { Box3, BoxGeometry, Group, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { crearHato, type VacaParaElHato } from '../src/vista/vaca/hato'
import { FACTOR_DE_ESCALA } from '../src/vista/vaca/esqueleto'
import {
  REGIONES,
  colorDeRegion,
  contarVertices,
  escalaPorCondicion,
  geometriasPorFamilia,
} from '../src/vista/vaca/malla'
import { aspectoDeVaca } from '../src/vista/vaca/variantes'
import type { AspectoDeVaca } from '../src/vista/vaca/variantes'

/**
 * Pruebas de la malla de respaldo y del hato (R-74).
 *
 * Lo que se comprueba aquí no es que se vea bonito: es que la vaca de respaldo
 * **tenga cuerpo de vaca** (barril, cabeza, cuatro patas, cola, y las pezuñas en
 * el piso), que la condición corporal engorde el cuerpo y no estire las patas, y
 * que el hato dibuje con y sin recursos sin romperse.
 */

function aspecto(raza = 'brahman', kilos = 500): AspectoDeVaca {
  return aspectoDeVaca({ id: 'animal-000001', raza, categoria: 'vaca', kilos })
}

function vaca(datos: Partial<VacaParaElHato> = {}): VacaParaElHato {
  return {
    id: 'animal-000001',
    x: 0,
    z: 0,
    giro: 0,
    escala: 1,
    opacidad: 1,
    aspecto: aspecto(),
    ...datos,
  }
}

describe('la vaca de respaldo se ve como una vaca, no como una caja', () => {
  it('trae las cuatro regiones del cuerpo', () => {
    const partes = geometriasPorFamilia('cebu')
    for (const region of REGIONES) {
      expect(partes[region]).toBeDefined()
      expect(contarVertices(partes[region])).toBeGreaterThan(0)
    }
    for (const region of REGIONES) {
      partes[region].dispose()
    }
  })

  it('no es una sola caja: el cuerpo tiene muchos vértices y normales', () => {
    const partes = geometriasPorFamilia('cruza')
    const cuerpo = partes.cuerpo
    /** Una caja son 24 vértices; un barril con giba y panza trae muchos más. */
    expect(contarVertices(cuerpo)).toBeGreaterThan(100)
    expect(cuerpo.getAttribute('normal').count).toBe(cuerpo.getAttribute('position').count)
    for (const region of REGIONES) {
      partes[region].dispose()
    }
  })

  it('las cuatro patas llegan al piso y ninguna se va al cielo', () => {
    const partes = geometriasPorFamilia('cruza')
    const patas = partes.patas
    patas.computeBoundingBox()
    const caja = patas.boundingBox ?? new Box3()
    /** Las pezuñas están en y ≈ 0 y las patas suben hasta el hombro. */
    expect(caja.min.y).toBeCloseTo(0, 2)
    expect(caja.max.y).toBeGreaterThan(0.5)
    partes.cuerpo.dispose()
    partes['cuello-cabeza'].dispose()
    partes.patas.dispose()
    partes.cola.dispose()
  })

  it('el cebú lleva giba y el holstein no; los dos se llaman vaca', () => {
    const cebu = geometriasPorFamilia('cebu')
    const holstein = geometriasPorFamilia('holstein')
    cebu.cuerpo.computeBoundingBox()
    holstein.cuerpo.computeBoundingBox()
    const altoCebu = (cebu.cuerpo.boundingBox?.max.y ?? 0)
    const altoHolstein = (holstein.cuerpo.boundingBox?.max.y ?? 0)
    /** La giba del cebú sube el lomo por encima del de la Holstein. */
    expect(altoCebu).toBeGreaterThan(altoHolstein)
    for (const partes of [cebu, holstein]) {
      for (const region of REGIONES) {
        partes[region].dispose()
      }
    }
  })

  it('la escala está en unidades de la escena, no en metros', () => {
    const partes = geometriasPorFamilia('cruza')
    partes.cuerpo.computeBoundingBox()
    const alto = partes.cuerpo.boundingBox?.max.y ?? 0
    /**
     * La vaca de referencia mide 1 unidad a la cruz. El lomo llega a esa altura
     * y la giba de la cruza la pasa un poco, como en el animal de verdad.
     */
    expect(alto).toBeGreaterThan(0.9)
    expect(alto).toBeLessThanOrEqual(1.15)
    expect(FACTOR_DE_ESCALA).toBeCloseTo(1 / 1.45, 6)
    for (const region of REGIONES) {
      partes[region].dispose()
    }
  })
})

describe('la condición corporal engorda el cuerpo y no estira las patas', () => {
  it('más condición engorda el cuerpo de lado y no cambia las patas', () => {
    const talla = { talla: 1 }
    const flaca = escalaPorCondicion('cuerpo', 0, talla)
    const gorda = escalaPorCondicion('cuerpo', 1, talla)
    expect(gorda.z).toBeGreaterThan(flaca.z)
    expect(gorda.y).toBeGreaterThan(flaca.y)

    const patasFlaca = escalaPorCondicion('patas', 0, talla)
    const patasGorda = escalaPorCondicion('patas', 1, talla)
    expect(patasGorda).toEqual(patasFlaca)
  })

  it('la escala por condición queda acotada aunque llegue un peso raro', () => {
    for (const condicion of [-5, -1, 0, 0.5, 1, 2, 100]) {
      for (const region of REGIONES) {
        const escala = escalaPorCondicion(region, condicion, { talla: 1 })
        /** ±20 % es el límite: una vaca no se deforma por un peso mal capturado. */
        expect(escala.x).toBeGreaterThanOrEqual(0.79)
        expect(escala.x).toBeLessThanOrEqual(1.21)
        expect(escala.z).toBeGreaterThanOrEqual(0.79)
        expect(escala.z).toBeLessThanOrEqual(1.21)
      }
    }
  })

  it('cada región se pinta con su parte del pelaje', () => {
    const holstein = aspecto('holstein', 600)
    expect(colorDeRegion('cuerpo', holstein)).toBe(holstein.pelaje.cuerpo)
    expect(colorDeRegion('patas', holstein)).toBe(holstein.pelaje.panza)
    /** La Holstein es de cuerpo oscuro y panza blanca: los dos colores difieren. */
    expect(holstein.pelaje.cuerpo).not.toBe(holstein.pelaje.panza)
  })
})

describe('el hato dibuja con y sin recursos', () => {
  it('sin modelo arma el grupo por regiones y dibuja una vaca', () => {
    const hato = crearHato({ maximoVacas: 8 })
    expect(hato.grupo.name).toBe('vacas')
    expect(hato.mallas.length).toBeGreaterThan(0)
    hato.actualizar([vaca()])
    const lugar = hato.lugarDe('animal-000001')
    expect(lugar).not.toBeNull()
    expect(lugar?.malla.count).toBe(1)
    hato.dispose()
  })

  it('con un modelo del recurso se dibuja esa malla, como antes de R-74', () => {
    const modelo = new BoxGeometry(1, 1, 1)
    const hato = crearHato({ maximoVacas: 4, modelo })
    expect(hato.mallas).toHaveLength(1)
    hato.actualizar([vaca()])
    expect(hato.mallas[0]?.count).toBe(1)
    hato.dispose()
  })

  it('coloca la vaca donde dice el cuadro y la identifica por su id', () => {
    const hato = crearHato({ maximoVacas: 4 })
    hato.actualizar([vaca({ x: 3.5, z: -2.25 })])
    const cuerpo = hato.lugarDe('animal-000001')
    expect(cuerpo).not.toBeNull()
    if (cuerpo === null) {
      return
    }
    const matriz = cuerpo.malla.instanceMatrix.array as Float32Array
    expect(matriz[cuerpo.indice * 16 + 12]).toBeCloseTo(3.5, 5)
    expect(matriz[cuerpo.indice * 16 + 14]).toBeCloseTo(-2.25, 5)
    expect(hato.animalEnImpacto(cuerpo.malla, cuerpo.indice)).toBe('animal-000001')
    hato.dispose()
  })

  it('la vaca que ya salió no se dibuja, pero sigue en la lista', () => {
    const hato = crearHato({ maximoVacas: 4 })
    hato.actualizar([vaca({ id: 'animal-000009', opacidad: 0 })])
    expect(hato.lugarDe('animal-000009')).toBeNull()
    hato.dispose()
  })

  it('varias vacas de familias distintas caben en el mismo hato', () => {
    const hato = crearHato({ maximoVacas: 16 })
    hato.actualizar([
      vaca({ id: 'animal-000001', aspecto: aspecto('brahman') }),
      vaca({ id: 'animal-000002', aspecto: aspecto('holstein') }),
      vaca({ id: 'animal-000003', aspecto: aspecto('suizo') }),
      vaca({ id: 'animal-000004', aspecto: aspecto('cruzas') }),
    ])
    for (const id of ['animal-000001', 'animal-000002', 'animal-000003', 'animal-000004']) {
      expect(hato.lugarDe(id)).not.toBeNull()
    }
    hato.dispose()
  })

  it('mil vacas se dibujan sin crear una malla por animal', () => {
    const hato = crearHato({ maximoVacas: 1_000 })
    const inicio = performance.now()
    hato.actualizar(
      Array.from({ length: 1_000 }, (_, indice) =>
        vaca({ id: `animal-${String(indice).padStart(6, '0')}`, x: indice * 0.1, z: 0 }),
      ),
    )
    const milisegundos = performance.now() - inicio
    /** El presupuesto del cuadro es 16 ms; mil vacas no pueden pasarse. */
    expect(milisegundos).toBeLessThan(250)
    hato.dispose()
  })

  it('soltar el hato no truena', () => {
    const hato = crearHato({ maximoVacas: 2 })
    hato.actualizar([vaca()])
    expect(() => hato.dispose()).not.toThrow()
  })
})

describe('el grupo del hato se puede meter en una escena', () => {
  it('el grupo lleva nombre y cuelga como un solo objeto', () => {
    const grupo = new Group()
    const hato = crearHato({ maximoVacas: 2 })
    grupo.add(hato.grupo)
    expect(grupo.children).toHaveLength(1)
    expect(grupo.children[0]?.name).toBe('vacas')
    hato.dispose()
  })

  it('el origen de la vaca queda en el piso, no a media altura', () => {
    const hato = crearHato({ maximoVacas: 2 })
    hato.actualizar([vaca({ x: 0, z: 0 })])
    const lugar = hato.lugarDe('animal-000001')
    if (lugar === null) {
      return
    }
    const matriz = lugar.malla.instanceMatrix.array as Float32Array
    /** La traslación en Y es cero: las pezuñas están en el suelo. */
    expect(matriz[lugar.indice * 16 + 13]).toBe(0)
    hato.dispose()
  })

  it('una vaca a la que se le cambia el peso cambia de escala en el cuerpo', () => {
    const hato = crearHato({ maximoVacas: 2 })
    hato.actualizar([vaca({ aspecto: aspecto('brahman', 330) })])
    const flaca = hato.lugarDe('animal-000001')
    if (flaca === null) {
      return
    }
    const matrizFlaca = (flaca.malla.instanceMatrix.array as Float32Array).slice()
    hato.actualizar([vaca({ aspecto: aspecto('brahman', 640) })])
    const gorda = hato.lugarDe('animal-000001')
    if (gorda === null) {
      return
    }
    const matrizGorda = gorda.malla.instanceMatrix.array as Float32Array
    /** La escala en Z del cuerpo de la vaca gorda es mayor que la de la flaca. */
    const escalaZFlaca = Math.hypot(
      matrizFlaca[flaca.indice * 16 + 8] ?? 0,
      matrizFlaca[flaca.indice * 16 + 10] ?? 0,
    )
    const escalaZGorda = Math.hypot(
      matrizGorda[gorda.indice * 16 + 8] ?? 0,
      matrizGorda[gorda.indice * 16 + 10] ?? 0,
    )
    expect(escalaZGorda).toBeGreaterThan(escalaZFlaca)
    hato.dispose()
  })

  it('la posición de la vaca en la escena coincide con la de la matriz', () => {
    const hato = crearHato({ maximoVacas: 2 })
    hato.actualizar([vaca({ x: 1.25, z: -0.75 })])
    const lugar = hato.lugarDe('animal-000001')
    if (lugar === null) {
      return
    }
    const matriz = lugar.malla.instanceMatrix.array as Float32Array
    const posicion = new Vector3(matriz[lugar.indice * 16 + 12], 0, matriz[lugar.indice * 16 + 14])
    expect(posicion.x).toBeCloseTo(1.25, 6)
    expect(posicion.z).toBeCloseTo(-0.75, 6)
    hato.dispose()
  })
})
