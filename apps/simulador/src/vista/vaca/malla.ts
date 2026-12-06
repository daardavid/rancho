import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { ESQUELETO_BASE, FACTOR_DE_ESCALA, PATAS, posicionesDeReposo, type NombreHueso } from './esqueleto.ts'
import { RASGOS_POR_FAMILIA, type AspectoDeVaca, type Familia } from './variantes.ts'

/**
 * La vaca de respaldo, hecha en código con el esqueleto base (R-74).
 *
 * Qué es y qué no es:
 * - Es **respaldo**. Si el taller de R-75 no generó ninguna vaca, o si el
 *   paquete de Quaternius de R-73 no está, la vista dibuja esto. La vista nunca
 *   se queda sin vacas.
 * - Tiene que **verse como una vaca, no como una caja**: barril, cruz, giba,
 *   cuello, cabeza con hocico, orejas, cuernos, cola y cuatro patas con sus
 *   articulaciones, todas colgadas de los huesos del esqueleto base.
 * - Es **presentación**. La forma no es verdad del rancho; lo que sí sale de la
 *   verdad son la raza (que elige la familia) y el peso del día (que elige la
 *   condición corporal).
 *
 * Se dibuja por **regiones**, cada una con su propio `InstancedMesh`: así la
 * panza engorda con la condición corporal sin estirar las patas, y la cabeza y
 * la cola quedan separadas para que el movimiento de R-76 las mueva solas. Un
 * hato de mil cabezas sigue costando cuatro trazos.
 *
 * Las medidas se escriben en metros sobre la vaca de referencia y se pasan a
 * unidades de la escena con `FACTOR_DE_ESCALA`, el mismo factor del esqueleto,
 * así el hueso y la malla que cuelga de él van siempre juntos.
 */

/** Las regiones del cuerpo que se dibujan y escalan por separado. */
export const REGIONES = ['cuerpo', 'cuello-cabeza', 'patas', 'cola'] as const

export type Region = (typeof REGIONES)[number]

/** Metros a unidades de la escena. */
function u(metros: number): number {
  return metros * FACTOR_DE_ESCALA
}

/** Posición de reposo de cada hueso, en unidades de la escena, calculada una vez. */
const HUESOS = posicionesDeReposo(ESQUELETO_BASE)

function hueso(nombre: NombreHueso): readonly [number, number, number] {
  const punto = HUESOS.get(nombre)
  if (punto === undefined) {
    throw new RangeError(`La malla de la vaca pide el hueso «${nombre}», que no existe.`)
  }
  return [u(punto[0]), u(punto[1]), u(punto[2])]
}

function vectorDeHueso(nombre: NombreHueso): Vector3 {
  const punto = hueso(nombre)
  return new Vector3(punto[0], punto[1], punto[2])
}

/**
 * Un tramo de cilindro entre dos puntos del esqueleto, con radio en cada punta.
 *
 * Se usa para las patas, el cuello y la cola: son los tramos que el movimiento
 * de R-76 va a doblar, y nacen justo en los huesos que va a mover.
 */
function tramo(
  desde: readonly [number, number, number],
  hasta: readonly [number, number, number],
  radioA: number,
  radioB: number,
  lados = 8,
): BufferGeometry {
  const inicio = new Vector3(desde[0], desde[1], desde[2])
  const fin = new Vector3(hasta[0], hasta[1], hasta[2])
  const largo = inicio.distanceTo(fin)
  if (largo < 1e-4) {
    throw new RangeError('Un tramo de la vaca no puede medir cero.')
  }
  const cilindro = new CylinderGeometry(u(radioB), u(radioA), largo, lados, 1)
  /** El cilindro nace parado en `y`: se lleva a la dirección del hueso. */
  const direccion = fin.clone().sub(inicio).normalize()
  const giro = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direccion)
  cilindro.applyQuaternion(giro)
  const medio = inicio.clone().add(fin).multiplyScalar(0.5)
  cilindro.translate(medio.x, medio.y, medio.z)
  return cilindro
}

/** Una esfera aplastada: barriles, cabezas y gibas. */
function bola(
  centro: readonly [number, number, number],
  radioX: number,
  radioY: number,
  radioZ: number,
  segmentos = 14,
): BufferGeometry {
  const esfera = new SphereGeometry(1, segmentos, Math.max(6, Math.round(segmentos * 0.7)))
  esfera.scale(u(radioX), u(radioY), u(radioZ))
  esfera.translate(centro[0], centro[1], centro[2])
  return esfera
}

/** Una caja: pezuñas y hocico. */
function caja(
  ancho: number,
  alto: number,
  fondo: number,
  centro: readonly [number, number, number],
): BufferGeometry {
  const cubo = new BoxGeometry(u(ancho), u(alto), u(fondo))
  cubo.translate(centro[0], centro[1], centro[2])
  return cubo
}

/**
 * Un cuerno: cono curveado hacia arriba y hacia afuera.
 *
 * Los cuernos son malla, no huesos: la familia decide si los lleva y qué tan
 * largos son. No se animan por separado.
 */
function cuerno(lado: -1 | 1, largo: number): BufferGeometry {
  const base = vectorDeHueso('cabeza')
  const cono = new ConeGeometry(u(largo * 0.16), u(largo), 6)
  /** Nace en el origen apuntando a +Y; se acuesta hacia arriba y afuera. */
  cono.rotateZ(Math.PI * 0.5)
  cono.rotateX(lado * 0.35)
  cono.translate(base.x - u(0.04), base.y + u(0.13), base.z + lado * u(0.07))
  return cono
}

/** Una oreja: cono aplastado que sale del lado de la cabeza. */
function oreja(lado: -1 | 1, largo: number): BufferGeometry {
  const base = vectorDeHueso('cabeza')
  const cono = new ConeGeometry(u(0.05), u(largo), 5)
  cono.scale(1, 1, 0.35)
  cono.rotateZ(Math.PI * 0.5)
  cono.rotateY(lado * -0.5)
  cono.translate(base.x - u(0.02), base.y + u(0.05), base.z + lado * u(0.14))
  return cono
}

/** La giba del cebú: un montón sobre la cruz, más alto en el Brahman. */
function giba(alto: number): BufferGeometry {
  const cruz = vectorDeHueso('columna-toracica')
  return bola([cruz.x - u(0.02), cruz.y + u(alto * 0.45), cruz.z], 0.26, alto, 0.2, 10)
}

/** Fusiona los pedazos de una región en una sola geometría, con sus normales. */
function fusionar(pedazos: readonly BufferGeometry[]): BufferGeometry {
  const conNormales = pedazos.map((pieza) => {
    /** Fusionar exige la misma firma de atributos en todas las piezas. */
    for (const nombre of Object.keys(pieza.attributes)) {
      if (nombre !== 'position' && nombre !== 'normal') {
        pieza.deleteAttribute(nombre)
      }
    }
    if (!pieza.hasAttribute('normal')) {
      pieza.computeVertexNormals()
    }
    return pieza
  })

  const fusionada = mergeGeometries(conNormales, false)
  for (const pieza of conNormales) {
    pieza.dispose()
  }
  if (fusionada === null) {
    throw new RangeError('No se pudo fusionar una región de la vaca.')
  }
  fusionada.computeBoundingSphere()
  return fusionada
}

/** El barril del cuerpo, la cruz y la panza. */
function regionCuerpo(familia: Familia): BufferGeometry {
  const rasgos = RASGOS_POR_FAMILIA[familia]
  const pelvis = vectorDeHueso('pelvis')
  const cruz = vectorDeHueso('columna-toracica')
  const medioX = (pelvis.x + cruz.x) / 2
  const medioLargo = Math.abs(cruz.x - pelvis.x) / 2
  const pedazos: BufferGeometry[] = [
    /** El barril: más largo que alto, un poco más angosto que ancho. */
    bola([medioX, u(1.02), u(0)], medioLargo * 1.28, 0.42, 0.34 * rasgos.ancho, 16),
    /** La grupa y el pecho redondean las puntas del barril. */
    bola([pelvis.x - u(0.02), u(1.02), u(0)], 0.3, 0.4, 0.33 * rasgos.ancho, 12),
    bola([cruz.x - u(0.06), u(1.0), u(0)], 0.28, 0.42, 0.32 * rasgos.ancho, 12),
    /** La panza cuelga entre las patas: es lo que se ve flaco o gordo. */
    bola([medioX, u(0.74), u(0)], medioLargo * 0.9, 0.16, 0.28 * rasgos.ancho, 10),
  ]
  if (rasgos.giba > 0) {
    pedazos.push(giba(rasgos.giba))
  }
  return fusionar(pedazos)
}

/** El cuello, la cabeza, el hocico, las orejas y los cuernos. */
function regionCuelloCabeza(familia: Familia): BufferGeometry {
  const rasgos = RASGOS_POR_FAMILIA[familia]
  const cruz = vectorDeHueso('columna-toracica')
  const cabeza = vectorDeHueso('cabeza')
  const mandibula = vectorDeHueso('mandibula')
  const pedazos: BufferGeometry[] = [
    /**
     * El cuello en dos tramos, para que se vea la curva y no un tubo recto.
     * Se abre en la cruz y adelgaza hacia la nuca.
     */
    tramo(
      [cruz.x + u(0.02), cruz.y - u(0.06), cruz.z],
      [cruz.x + u(0.2), cruz.y + u(0.02), cruz.z],
      0.23 * rasgos.cuello,
      0.19 * rasgos.cuello,
      9,
    ),
    tramo(
      [cruz.x + u(0.2), cruz.y + u(0.02), cruz.z],
      [cabeza.x - u(0.08), cabeza.y, cabeza.z],
      0.19 * rasgos.cuello,
      0.15,
      9,
    ),
    /** La cabeza y la frente. */
    bola([cabeza.x, cabeza.y, cabeza.z], 0.2, 0.15, 0.13, 12),
    /** El hocico, un poco más angosto y abajo. */
    caja(0.24, 0.15, 0.18, [mandibula.x, mandibula.y, mandibula.z]),
    oreja(-1, 0.2 * rasgos.orejas),
    oreja(1, 0.2 * rasgos.orejas),
  ]
  /** La papada del cebú: un pliegue colgando bajo la garganta. */
  if (familia === 'cebu') {
    pedazos.push(bola([cruz.x + u(0.14), cruz.y - u(0.3), cruz.z], 0.16, 0.16, 0.1, 8))
  }
  if (rasgos.cuernos) {
    pedazos.push(cuerno(-1, 0.26), cuerno(1, 0.26))
  }
  return fusionar(pedazos)
}

/** Las cuatro patas, del hombro o la cadera a la pezuña. */
function regionPatas(): BufferGeometry {
  const pedazos: BufferGeometry[] = []
  for (const pata of PATAS) {
    const hombro = hueso(pata.pata)
    const segunda = hueso(pata.segunda)
    const cana = hueso(pata.cana)
    const pezuna = hueso(pata.pezuna)

    /** Muslo o brazo, más grueso arriba. */
    pedazos.push(tramo(hombro, segunda, 0.11, 0.075, 8))
    /** Antebrazo o caña. */
    pedazos.push(tramo(segunda, cana, 0.07, 0.045, 7))
    /** La cuartilla, delgadita junto a la pezuña. */
    pedazos.push(tramo(cana, pezuna, 0.045, 0.038, 7))
    /** La pezuña, pegada al piso. */
    pedazos.push(caja(0.11, 0.07, 0.1, [pezuna[0], u(0.035), pezuna[2]]))
  }
  return fusionar(pedazos)
}

/** La cola: tres tramos que bajan de la grupa, con el mechón en la punta. */
function regionCola(): BufferGeometry {
  const uno = hueso('cola-1')
  const dos = hueso('cola-2')
  const tres = hueso('cola-3')
  return fusionar([
    tramo(uno, dos, 0.045, 0.035, 6),
    tramo(dos, tres, 0.035, 0.025, 6),
    bola([tres[0] - u(0.02), tres[1] - u(0.04), tres[2]], 0.045, 0.09, 0.045, 8),
  ])
}

/**
 * La geometría de cada región para una familia de vaca.
 *
 * Se arma una vez por familia y se reutiliza para todas las vacas de esa
 * familia: la diferencia entre dos vacas del mismo hato la ponen el color de la
 * instancia y la escala por condición corporal, no una malla nueva.
 */
export function geometriasPorFamilia(familia: Familia): Readonly<Record<Region, BufferGeometry>> {
  return {
    cuerpo: regionCuerpo(familia),
    'cuello-cabeza': regionCuelloCabeza(familia),
    patas: regionPatas(),
    cola: regionCola(),
  }
}

/** La escala de una región del cuerpo. */
export interface EscalaDeRegion {
  readonly x: number
  readonly y: number
  readonly z: number
}

/**
 * Escala de cada región según la condición corporal.
 *
 * La condición va de 0 (flaca) a 1 (gorda) y **no estira las patas**: la panza
 * engorda y el lomo sube tantito, pero las pezuñas se quedan en el piso. Se
 * acota a ±20 % para que una vaca con un peso raro no se deforme.
 */
export function escalaPorCondicion(
  region: Region,
  condicion: number,
  aspecto: Pick<AspectoDeVaca, 'talla'>,
): EscalaDeRegion {
  const c = Math.min(1, Math.max(0, condicion))
  /** -1 en flaca, 0 en media, +1 en gorda. */
  const lado = (c - 0.5) * 2
  const talla = aspecto.talla
  switch (region) {
    case 'cuerpo':
      return {
        x: talla * (1 + lado * 0.04),
        y: talla * (1 + lado * 0.06),
        z: talla * (1 + lado * 0.16),
      }
    case 'cuello-cabeza':
      return { x: talla, y: talla * (1 + lado * 0.02), z: talla }
    case 'patas':
    case 'cola':
    default:
      return { x: talla, y: talla, z: talla }
  }
}

/** El color con el que se pinta cada región, según el pelaje del animal. */
export function colorDeRegion(region: Region, aspecto: Pick<AspectoDeVaca, 'pelaje'>): number {
  switch (region) {
    case 'cuerpo':
      return aspecto.pelaje.cuerpo
    case 'cuello-cabeza':
      return aspecto.pelaje.cabeza
    case 'patas':
      return aspecto.pelaje.panza
    case 'cola':
    default:
      return aspecto.pelaje.cabeza
  }
}

/**
 * Escribe la matriz de una instancia: traslación, giro en Y y escala por región.
 *
 * Es la misma cuenta para las cuatro regiones; solo cambia la escala. La vaca
 * mira hacia +X, como la colocan `escena3d.ts` y `escena-jornada.ts`.
 */
export function escribirMatrizDeRegion(
  destino: Float32Array,
  indice: number,
  x: number,
  z: number,
  giro: number,
  escala: EscalaDeRegion,
): void {
  const cos = Math.cos(giro)
  const sen = Math.sin(giro)
  const base = indice * 16
  destino[base + 0] = cos * escala.x
  destino[base + 1] = 0
  destino[base + 2] = -sen * escala.x
  destino[base + 3] = 0
  destino[base + 4] = 0
  destino[base + 5] = escala.y
  destino[base + 6] = 0
  destino[base + 7] = 0
  destino[base + 8] = sen * escala.z
  destino[base + 9] = 0
  destino[base + 10] = cos * escala.z
  destino[base + 11] = 0
  destino[base + 12] = x
  destino[base + 13] = 0
  destino[base + 14] = z
  destino[base + 15] = 1
}

/** Cuántos vértices tiene una región. Sirve para probar que la vaca tiene volumen. */
export function contarVertices(geometria: BufferGeometry): number {
  return geometria.getAttribute('position').count
}
