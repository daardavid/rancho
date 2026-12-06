import type { Escenario } from '../escenario/esquema.ts'
import { fraccion } from './determinista.ts'

/**
 * Trazo del rancho simulado para la vista 3D (R-51).
 *
 * Todo sale del escenario (hectáreas, potreros) y de un hash estable del id, no
 * de `Math.random()`: el mismo escenario dibuja siempre el mismo rancho. Nada
 * de esto es verdad del rancho; es el decorado donde se reproduce la verdad de
 * `verdad.jsonl`.
 *
 * Unidades de tres.js: 1 unidad ≈ 10 m. El origen queda al centro del terreno.
 */

export type Punto = { readonly x: number; readonly z: number }

/** Rectángulo en el plano del suelo, con el centro en `x`/`z`. */
export interface Rectangulo {
  readonly ancho: number
  readonly largo: number
  readonly x: number
  readonly z: number
}

export interface PotreroMundo {
  readonly id: string
  readonly rect: Rectangulo
  readonly bebedero: Punto
}

export interface EdificioMundo {
  readonly id: string
  readonly nombre: string
  readonly rect: Rectangulo
  readonly altura: number
  readonly color: number
}

export interface Mundo {
  readonly escenarioId: string
  readonly descripcion: string
  readonly tipoRancho: Escenario['tipoRancho']
  readonly hectareas: number
  readonly ancho: number
  readonly largo: number
  readonly altoCasco: number
  readonly potreros: readonly PotreroMundo[]
  readonly edificios: readonly EdificioMundo[]
  readonly corral: Rectangulo
  readonly manga: Rectangulo
  readonly bascula: Rectangulo
  /** Tamaño de una vaca, en unidades de la escena. */
  readonly tamanoVaca: number
}

const LADO_MINIMO = 90
const LADO_MAXIMO = 900

/** Lado del terreno cuadrado equivalente a las hectáreas del escenario. */
export function ladoTerreno(hectareas: number): number {
  const lado = Math.sqrt(Math.max(hectareas, 1)) * 9
  return Math.min(LADO_MAXIMO, Math.max(LADO_MINIMO, lado))
}

function rect(
  x: number,
  z: number,
  ancho: number,
  largo: number,
): Rectangulo {
  return { x, z, ancho, largo }
}

/** Un punto estable dentro del rectángulo, con margen para no pegarse a la cerca. */
export function puntoEnRectangulo(
  area: Rectangulo,
  clave: string,
  margen = 0.18,
): Punto {
  const interiorAncho = area.ancho * (1 - 2 * margen)
  const interiorLargo = area.largo * (1 - 2 * margen)
  return {
    x: area.x - interiorAncho / 2 + fraccion(`${clave}:x`) * interiorAncho,
    z: area.z - interiorLargo / 2 + fraccion(`${clave}:z`) * interiorLargo,
  }
}

/** Traza potreros, casco, corral, manga, báscula y bebederos de un escenario. */
export function construirMundo(escenario: Escenario): Mundo {
  const lado = ladoTerreno(escenario.hectareas)
  const ancho = lado
  const largo = lado * 0.78
  const altoCasco = Math.max(16, largo * 0.17)

  const potreros = trazarPotreros(escenario, ancho, largo, altoCasco)

  // La vaca se dibuja más grande de lo que sería a escala: en un potrero de
  // 60 ha una vaca real ocupa menos de un píxel y no se podría tocar. Pero en
  // un corral con 100 cabezas una vaca del 16 % del potrero tapa a las vecinas
  // y todo se ve como un montón. El tamaño baja con la densidad del hato: se
  // toma como referencia el potrero más chico y cuántas cabezas le tocan.
  const menorLadoPotrero = potreros.reduce(
    (menor, potrero) => Math.min(menor, potrero.rect.ancho, potrero.rect.largo),
    Math.min(ancho, largo),
  )
  const cabezasPorPotrero =
    escenario.potreros > 0 ? escenario.cabezas / escenario.potreros : escenario.cabezas
  const densidad = Math.max(1, Math.sqrt(cabezasPorPotrero / 4))
  const tamanoVaca = Math.min(14, Math.max(1.2, (menorLadoPotrero * 0.16) / densidad))

  const xCasa = -ancho / 2 + ancho * 0.14
  const xBodega = -ancho / 2 + ancho * 0.33
  const edificios: readonly EdificioMundo[] = [
    {
      id: 'casa',
      nombre: 'Casa',
      rect: rect(xCasa, -largo / 2 + altoCasco * 0.46, ancho * 0.14, altoCasco * 0.44),
      altura: Math.max(3.2, ancho * 0.035),
      color: 0xe8dcc6,
    },
    {
      id: 'bodega',
      nombre: 'Bodega',
      rect: rect(xBodega, -largo / 2 + altoCasco * 0.5, ancho * 0.11, altoCasco * 0.36),
      altura: Math.max(2.6, ancho * 0.028),
      color: 0xd6c9ae,
    },
  ]

  const corral = rect(
    ancho / 2 - ancho * 0.19,
    -largo / 2 + altoCasco * 0.5,
    ancho * 0.26,
    altoCasco * 0.62,
  )
  const manga = rect(
    ancho / 2 - ancho * 0.4,
    -largo / 2 + altoCasco * 0.5,
    ancho * 0.2,
    Math.max(3, altoCasco * 0.15),
  )
  const bascula = rect(manga.x, manga.z, manga.ancho * 0.42, manga.largo * 0.92)

  return {
    escenarioId: escenario.id,
    descripcion: escenario.descripcion ?? '',
    tipoRancho: escenario.tipoRancho,
    hectareas: escenario.hectareas,
    ancho,
    largo,
    altoCasco,
    potreros,
    edificios,
    corral,
    manga,
    bascula,
    tamanoVaca,
  }
}

function trazarPotreros(
  escenario: Escenario,
  ancho: number,
  largo: number,
  altoCasco: number,
): readonly PotreroMundo[] {
  const cantidad = escenario.potreros
  if (cantidad <= 0) {
    return []
  }

  const columnas = Math.ceil(Math.sqrt(cantidad))
  const filas = Math.ceil(cantidad / columnas)
  const altoPotreros = largo - altoCasco
  const celdaAncho = ancho / columnas
  const celdaLargo = altoPotreros / filas
  const pasillo = Math.min(celdaAncho, celdaLargo) * 0.09
  const zInicio = -largo / 2 + altoCasco

  const potreros: PotreroMundo[] = []
  for (let i = 0; i < cantidad; i += 1) {
    const id = `P${i + 1}`
    const columna = i % columnas
    const fila = Math.floor(i / columnas)
    // Un poco de variedad estable en el tamaño: ningún potrero es idéntico.
    const holgura = 0.9 + fraccion(`${escenario.id}:${id}:tamano`) * 0.07
    const area = rect(
      -ancho / 2 + (columna + 0.5) * celdaAncho,
      zInicio + (fila + 0.5) * celdaLargo,
      Math.max(1, (celdaAncho - pasillo) * holgura),
      Math.max(1, (celdaLargo - pasillo) * holgura),
    )
    potreros.push({
      id,
      rect: area,
      bebedero: puntoEnRectangulo(area, `${escenario.id}:${id}:bebedero`, 0.16),
    })
  }
  return potreros
}

export function potreroPorId(mundo: Mundo, id: string): PotreroMundo | undefined {
  return mundo.potreros.find((potrero) => potrero.id === id)
}

/**
 * Dónde se ve un animal dentro de su potrero.
 *
 * La verdad dice en qué potrero está (`movimiento`), no en qué metro. El punto
 * exacto es presentación estable: mismo animal, mismo potrero, mismo lugar.
 * Un animal sin potrero conocido se dibuja junto al corral.
 */
export function posicionEnPotrero(
  mundo: Mundo,
  potreroId: string,
  animalId: string,
): Punto {
  const potrero = potreroPorId(mundo, potreroId)
  if (potrero === undefined) {
    return puntoEnRectangulo(mundo.corral, `sin-potrero:${animalId}`, 0.1)
  }
  return puntoEnRectangulo(potrero.rect, `${potreroId}:${animalId}`, 0.14)
}
