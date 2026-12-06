import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { Corrida } from './corrida.ts'
import { colorDeVaca, type VacaDibujada } from './escena-plan.ts'
import type { Mundo, Rectangulo } from './mundo.ts'

/**
 * La escena 3D del rancho simulado (R-51).
 *
 * Arma el decorado desde el `Mundo` del escenario (terreno, potreros, cercas,
 * casco, corral, manga, báscula y bebederos) y dibuja las vacas con
 * `InstancedMesh`, así que 1,000 vacas cuestan unos cuantos trazos y no 1,000
 * objetos. El potrero de cada vaca y si pasó por la báscula salen de la verdad;
 * el metro exacto es presentación estable (ver `escena-plan.ts`).
 *
 * No crea `WebGLRenderer` ni toca el DOM: se puede armar y probar en Node. Si
 * no hay `document` (Node), la báscula se queda sin letrero y nada más falla.
 */

export interface EscenaRancho {
  readonly escena: Scene
  readonly mundo: Mundo
  /** Número máximo de vacas que se dibujan a la vez. */
  readonly maximoVacas: number
  /** Coloca las vacas del cuadro; recibe también la opacidad ya resuelta. */
  actualizarVacas(vacas: readonly VacaDibujada[]): void
  /** Cambia el número del indicador de la báscula. */
  actualizarBascula(texto: string): void
  /** Id del animal en la instancia tocada, o `null`. */
  animalEnInstancia(indice: number): string | null
  /** Malla instanciada donde se hace el toque, para el raycaster. */
  readonly mallaVacas: InstancedMesh
  /** Centro y radio del rancho, para encuadrar la cámara. */
  readonly centro: Vector3
  readonly radio: number
}

const COLOR_PASTO = 0x6f8f4a
const COLOR_POTRERO = [0x7d9b52, 0x86a35a, 0x74934c, 0x8aa85d] as const
const COLOR_CERCA = 0x8a6f4b
const COLOR_MANGA = 0x9c8b74
const COLOR_BASCULA = 0x4a4f52
const COLOR_AGUA = 0x4d7fa6

/**
 * Geometría de una vaca simple, armada con cajas y fusionada en una sola
 * geometría para que un `InstancedMesh` dibuje el hato completo.
 *
 * Queda de 1 unidad de alto, mirando hacia +X, con las patas en y = 0.
 */
export function geometriaVaca(): BufferGeometry {
  const piezas: BufferGeometry[] = []
  const caja = (
    ancho: number,
    alto: number,
    fondo: number,
    x: number,
    y: number,
    z: number,
  ): void => {
    const geometria = new BoxGeometry(ancho, alto, fondo)
    geometria.translate(x, y, z)
    piezas.push(geometria)
  }

  caja(1.55, 0.8, 0.72, 0, 0.92, 0) // cuerpo
  caja(0.42, 0.4, 0.36, 0.92, 1.1, 0) // cabeza
  caja(0.16, 0.16, 0.5, 0.98, 1.05, 0) // hocico y cuernos
  caja(0.12, 0.5, 0.12, 0.5, 0.32, 0.24) // patas
  caja(0.12, 0.5, 0.12, 0.5, 0.32, -0.24)
  caja(0.12, 0.5, 0.12, -0.5, 0.32, 0.24)
  caja(0.12, 0.5, 0.12, -0.5, 0.32, -0.24)
  caja(0.1, 0.55, 0.1, -0.8, 1.0, 0) // cola

  const fusionada = mergeGeometries(piezas, false)
  for (const pieza of piezas) {
    pieza.dispose()
  }
  if (fusionada === null) {
    return new BoxGeometry(1.55, 0.8, 0.72)
  }
  fusionada.computeVertexNormals()
  return fusionada
}

/** Un terreno plano con el pasto del rancho, del tamaño del escenario. */
function terreno(mundo: Mundo): Mesh {
  const forma = new PlaneGeometry(mundo.ancho * 1.35, mundo.largo * 1.5)
  forma.rotateX(-Math.PI / 2)
  const malla = new Mesh(
    forma,
    new MeshLambertMaterial({ color: new Color(COLOR_PASTO) }),
  )
  malla.name = 'terreno'
  malla.position.y = -0.05
  return malla
}

/** El pasto de un potrero, un poco distinto del vecino para que se distingan. */
function pastoDePotrero(area: Rectangulo, indice: number): Mesh {
  const forma = new PlaneGeometry(area.ancho, area.largo)
  forma.rotateX(-Math.PI / 2)
  const malla = new Mesh(
    forma,
    new MeshLambertMaterial({
      color: new Color(COLOR_POTRERO[indice % COLOR_POTRERO.length] ?? COLOR_POTRERO[0]),
    }),
  )
  malla.name = 'pasto-potrero'
  malla.position.set(area.x, 0, area.z)
  return malla
}

/** Postes y travesaños de una cerca alrededor de un rectángulo, en una geometría. */
function cercaDeRectangulo(area: Rectangulo, piezas: BufferGeometry[]): void {
  const alto = 1.1
  const grosor = 0.16
  const esquinas: [number, number][] = [
    [area.x - area.ancho / 2, area.z - area.largo / 2],
    [area.x + area.ancho / 2, area.z - area.largo / 2],
    [area.x + area.ancho / 2, area.z + area.largo / 2],
    [area.x - area.ancho / 2, area.z + area.largo / 2],
  ]

  for (let i = 0; i < 4; i += 1) {
    const desde = esquinas[i]
    const hasta = esquinas[(i + 1) % 4]
    if (desde === undefined || hasta === undefined) {
      continue
    }
    const dx = hasta[0] - desde[0]
    const dz = hasta[1] - desde[1]
    const largo = Math.hypot(dx, dz)
    if (largo < 0.001) {
      continue
    }
    const angulo = Math.atan2(dz, dx)

    // Dos travesaños a media altura.
    for (const altura of [alto * 0.45, alto * 0.85]) {
      const travesano = new BoxGeometry(largo, 0.1, 0.08)
      travesano.rotateY(-angulo)
      travesano.translate(
        desde[0] + dx / 2,
        altura,
        desde[1] + dz / 2,
      )
      piezas.push(travesano)
    }

    // Un poste cada 3 unidades, sin pasarse del vértice.
    const postes = Math.max(2, Math.round(largo / 3))
    for (let p = 0; p <= postes; p += 1) {
      const t = p / postes
      const poste = new BoxGeometry(grosor, alto, grosor)
      poste.translate(desde[0] + dx * t, alto / 2, desde[1] + dz * t)
      piezas.push(poste)
    }
  }
}

function cercaDeAreas(areas: readonly Rectangulo[]): Mesh {
  const piezas: BufferGeometry[] = []
  for (const area of areas) {
    cercaDeRectangulo(area, piezas)
  }
  const fusionada = mergeGeometries(piezas, false)
  for (const pieza of piezas) {
    pieza.dispose()
  }
  const malla = new Mesh(
    fusionada ?? new BoxGeometry(0.1, 0.1, 0.1),
    new MeshLambertMaterial({ color: new Color(COLOR_CERCA) }),
  )
  malla.name = 'cercas'
  return malla
}

/** El casco del rancho: las construcciones del escenario. */
function edificios(mundo: Mundo): Group {
  const grupo = new Group()
  grupo.name = 'casco'
  for (const edificio of mundo.edificios) {
    const cuerpo = new Mesh(
      new BoxGeometry(edificio.rect.ancho, edificio.altura, edificio.rect.largo),
      new MeshLambertMaterial({ color: new Color(edificio.color) }),
    )
    cuerpo.name = `edificio-${edificio.id}`
    cuerpo.position.set(
      edificio.rect.x,
      edificio.altura / 2,
      edificio.rect.z,
    )

    const techo = new Mesh(
      new ConeGeometry(
        Math.max(edificio.rect.ancho, edificio.rect.largo) * 0.76,
        edificio.altura * 0.7,
        4,
      ),
      new MeshLambertMaterial({ color: new Color(0x9a5f4a) }),
    )
    techo.rotation.y = Math.PI / 4
    techo.position.set(edificio.rect.x, edificio.altura + edificio.altura * 0.3, edificio.rect.z)

    grupo.add(cuerpo, techo)
  }
  return grupo
}

/** La manga, la báscula y el corral: donde se pesa. */
function areaDeTrabajo(mundo: Mundo): Group {
  const grupo = new Group()
  grupo.name = 'trabajo'

  // Corral: piso de tierra y su cerca.
  const pisoCorral = new Mesh(
    new PlaneGeometry(mundo.corral.ancho, mundo.corral.largo),
    new MeshLambertMaterial({ color: new Color(0xa89170) }),
  )
  pisoCorral.rotation.x = -Math.PI / 2
  pisoCorral.position.set(mundo.corral.x, 0.02, mundo.corral.z)
  pisoCorral.name = 'piso-corral'
  grupo.add(pisoCorral)

  // Manga: piso y barrotes a los lados.
  const pisoManga = new Mesh(
    new PlaneGeometry(mundo.manga.ancho, mundo.manga.largo),
    new MeshLambertMaterial({ color: new Color(COLOR_MANGA) }),
  )
  pisoManga.rotation.x = -Math.PI / 2
  pisoManga.position.set(mundo.manga.x, 0.03, mundo.manga.z)
  pisoManga.name = 'piso-manga'

  const barrotes: BufferGeometry[] = []
  for (const lado of [-1, 1]) {
    const barrote = new BoxGeometry(mundo.manga.ancho, 0.12, 0.12)
    barrote.translate(
      mundo.manga.x,
      1.0,
      mundo.manga.z + (lado * mundo.manga.largo) / 2,
    )
    barrotes.push(barrote)
    const poste = new BoxGeometry(0.16, 1.2, 0.16)
    poste.translate(
      mundo.manga.x - mundo.manga.ancho / 2,
      0.6,
      mundo.manga.z + (lado * mundo.manga.largo) / 2,
    )
    barrotes.push(poste)
    const posteFin = new BoxGeometry(0.16, 1.2, 0.16)
    posteFin.translate(
      mundo.manga.x + mundo.manga.ancho / 2,
      0.6,
      mundo.manga.z + (lado * mundo.manga.largo) / 2,
    )
    barrotes.push(posteFin)
  }
  const manga = new Mesh(
    mergeGeometries(barrotes, false) ?? new BoxGeometry(0.1, 0.1, 0.1),
    new MeshLambertMaterial({ color: new Color(COLOR_CERCA) }),
  )
  for (const barrote of barrotes) {
    barrote.dispose()
  }
  manga.name = 'manga'
  grupo.add(pisoManga, manga)

  // Báscula: plataforma y poste del indicador.
  const plataforma = new Mesh(
    new BoxGeometry(mundo.bascula.ancho, 0.22, mundo.bascula.largo),
    new MeshStandardMaterial({ color: new Color(COLOR_BASCULA), metalness: 0.4, roughness: 0.6 }),
  )
  plataforma.position.set(mundo.bascula.x, 0.14, mundo.bascula.z)
  plataforma.name = 'bascula'

  const poste = new Mesh(
    new CylinderGeometry(0.09, 0.09, 2.1, 8),
    new MeshStandardMaterial({ color: new Color(0x6b7075) }),
  )
  poste.position.set(
    mundo.bascula.x + mundo.bascula.ancho / 2 + 0.4,
    1.05,
    mundo.bascula.z,
  )
  poste.name = 'poste-bascula'
  grupo.add(plataforma, poste)

  return grupo
}

/**
 * Letrero con texto para el indicador de la báscula.
 *
 * En Node no hay `document`, así que devuelve `null` y la escena se queda sin
 * letrero. En el navegador usa un canvas como textura.
 */
function crearLetrero(texto: string, anchoMundo: number): Sprite | null {
  if (typeof document === 'undefined') {
    return null
  }
  const lienzo = document.createElement('canvas')
  lienzo.width = 512
  lienzo.height = 128
  const contexto = lienzo.getContext('2d')
  if (contexto === null) {
    return null
  }
  contexto.fillStyle = '#101a14'
  contexto.fillRect(0, 0, lienzo.width, lienzo.height)
  contexto.fillStyle = '#7ef7a8'
  contexto.font = 'bold 72px monospace'
  contexto.textAlign = 'center'
  contexto.textBaseline = 'middle'
  contexto.fillText(texto, lienzo.width / 2, lienzo.height / 2)

  const textura = new CanvasTexture(lienzo)
  textura.colorSpace = SRGBColorSpace
  const sprite = new Sprite(new SpriteMaterial({ map: textura, depthTest: false }))
  sprite.name = 'indicador-bascula'
  sprite.scale.set(anchoMundo, anchoMundo / 4, 1)
  return sprite
}

/** Un bebedero por potrero: un círculo de agua con su borde. */
function bebederos(mundo: Mundo): Group {
  const grupo = new Group()
  grupo.name = 'bebederos'
  const radio = Math.max(0.8, Math.min(mundo.ancho, mundo.largo) * 0.011)
  for (const potrero of mundo.potreros) {
    const agua = new Mesh(
      new CylinderGeometry(radio, radio, 0.12, 14),
      new MeshLambertMaterial({ color: new Color(COLOR_AGUA) }),
    )
    agua.position.set(potrero.bebedero.x, 0.08, potrero.bebedero.z)
    agua.name = `bebedero-${potrero.id}`
    grupo.add(agua)
  }
  return grupo
}

export interface OpcionesEscena {
  /**
   * Geometría de vaca de un recurso descargado (R-52). Si no viene, se usa la
   * figura simple armada con cajas.
   */
  readonly geometriaVaca?: BufferGeometry | undefined
}

/**
 * Arma la escena completa del escenario.
 *
 * Solo decorado más la malla instanciada de vacas. `maximoVacas` se calcula con
 * los animales de la corrida (o 1,000 si viene más chica) para que las
 * instancias alcancen siempre.
 */
export function construirEscena(
  mundo: Mundo,
  corrida?: Corrida,
  opciones: OpcionesEscena = {},
): EscenaRancho {
  const escena = new Scene()
  escena.name = `rancho-${mundo.escenarioId}`
  escena.add(terreno(mundo))

  const pastos = new Group()
  pastos.name = 'potreros'
  mundo.potreros.forEach((potrero, indice) => {
    pastos.add(pastoDePotrero(potrero.rect, indice))
  })
  escena.add(pastos)

  const cercas = cercaDeAreas([
    ...mundo.potreros.map((potrero) => potrero.rect),
    mundo.corral,
  ])
  escena.add(cercas)
  escena.add(edificios(mundo))
  escena.add(areaDeTrabajo(mundo))
  escena.add(bebederos(mundo))

  const maximoVacas = Math.max(1, corrida?.animales.size ?? 0, 1_000)
  const mallaVacas = new InstancedMesh(
    opciones.geometriaVaca ?? geometriaVaca(),
    new MeshLambertMaterial(),
    maximoVacas,
  )
  mallaVacas.name = 'vacas'
  mallaVacas.count = 0
  mallaVacas.frustumCulled = false
  escena.add(mallaVacas)

  const ids: (string | null)[] = new Array<string | null>(maximoVacas).fill(null)
  const colores = new Color()

  const letrero = crearLetrero('—', Math.max(4, mundo.ancho * 0.05))
  if (letrero !== null) {
    letrero.position.set(
      mundo.bascula.x + mundo.bascula.ancho / 2 + 0.4,
      2.5,
      mundo.bascula.z,
    )
    escena.add(letrero)
  }

  return {
    escena,
    mundo,
    maximoVacas,
    mallaVacas,
    centro: new Vector3(0, 0, 0),
    radio: Math.max(mundo.ancho, mundo.largo) * 0.72,

    actualizarVacas(vacas) {
      const total = Math.min(vacas.length, maximoVacas)
      const matriz = mallaVacas.instanceMatrix.array as Float32Array
      for (let i = 0; i < total; i += 1) {
        const vaca = vacas[i]
        if (vaca === undefined) {
          continue
        }
        ids[i] = vaca.id
        const escala = mundo.tamanoVaca * (0.75 + vaca.talla * 0.5)
        escribirMatrizDeVaca(matriz, i, vaca.x, vaca.z, vaca.giro, escala)
        colores.setHex(colorDeVaca(vaca.id))
        mallaVacas.setColorAt(i, colores)
      }
      for (let i = total; i < maximoVacas; i += 1) {
        ids[i] = null
      }
      mallaVacas.count = total
      mallaVacas.instanceMatrix.needsUpdate = true
      if (mallaVacas.instanceColor !== null) {
        mallaVacas.instanceColor.needsUpdate = true
      }
      // El raycaster de `InstancedMesh` guarda una esfera que envuelve todas
      // las instancias. Si las vacas se movieron, esa esfera vieja puede dejar
      // fuera a las que cambiaron de potrero y el toque ya no las encuentra.
      // Se invalida aquí y three la recalcula en el siguiente toque.
      mallaVacas.boundingSphere = null
    },

    actualizarBascula(texto) {
      if (letrero === null) {
        return
      }
      const nuevo = crearLetrero(texto, Math.max(4, mundo.ancho * 0.05))
      if (nuevo === null) {
        return
      }
      nuevo.position.copy(letrero.position)
      const material = letrero.material
      letrero.material = nuevo.material
      letrero.material.needsUpdate = true
      material.map?.dispose()
      material.dispose()
    },

    animalEnInstancia(indice) {
      if (indice < 0 || indice >= ids.length) {
        return null
      }
      return ids[indice] ?? null
    },
  }
}

/** Escribe en la matriz de instancia: traslación, giro en Y y escala uniforme. */
export function escribirMatrizDeVaca(
  destino: Float32Array,
  indice: number,
  x: number,
  z: number,
  giro: number,
  escala: number,
): void {
  const cos = Math.cos(giro)
  const sen = Math.sin(giro)
  const base = indice * 16
  destino[base + 0] = cos * escala
  destino[base + 1] = 0
  destino[base + 2] = -sen * escala
  destino[base + 3] = 0
  destino[base + 4] = 0
  destino[base + 5] = escala
  destino[base + 6] = 0
  destino[base + 7] = 0
  destino[base + 8] = sen * escala
  destino[base + 9] = 0
  destino[base + 10] = cos * escala
  destino[base + 11] = 0
  destino[base + 12] = x
  destino[base + 13] = 0
  destino[base + 14] = z
  destino[base + 15] = 1
}

/** Marca de selección sobre la vaca tocada: un aro en el piso. */
export function anilloSeleccion(radio: number): Mesh {
  const anillo = new Mesh(
    new CircleGeometry(radio, 24),
    new MeshStandardMaterial({
      color: new Color(0xffd166),
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
    }),
  )
  anillo.rotation.x = -Math.PI / 2
  anillo.position.y = 0.06
  anillo.name = 'seleccion'
  return anillo
}
