import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Intersection,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  Texture,
  UnsignedByteType,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { ImagenEnGris } from '../pantalla/tipos'
import { escribirMatrizDeVaca, geometriaVaca } from './escena3d.ts'
import type { MundoDeJornada, PuntoJornada, RectanguloJornada, VacaDibujadaJornada } from './jornada.ts'
import {
  ajustesDeCalidad,
  CALIDAD_POR_OMISION,
  type CalidadJornada,
  type PapelDeTextura,
} from './materiales.ts'
import { colorDeVaca } from './pelaje.ts'
import { luzDelSol, type LuzDelSol } from './sol.ts'
import type { BancoDeVacasAnimadas } from './vacas-animadas.ts'

/**
 * La escena a ras de suelo de la jornada de pesaje (R-68, R-73).
 *
 * Corral de espera, callejón, manga, plataforma de la báscula, su indicador y
 * la puerta de salida, en metros. Las vacas caminan en fila, se detienen en la
 * báscula y salen. El indicador es una caja con su pantalla, y en esa pantalla
 * va la foto del emulador de R-57: lo que se ve es lo mismo que leería la cámara
 * del celular.
 *
 * Desde R-73 la escena se ve como un rancho de verdad y con recursos de verdad:
 * el pasto, la tierra, la madera y el metal llevan su textura de Poly Haven, el
 * sol y el cielo siguen la hora del día y las vacas usan el modelo de Quaternius
 * con su animación de caminar. Los recursos **son opcionales**: lo que falte cae
 * en un color plano con un aviso y la escena se arma igual
 * ([ADR-022](../../../../../docs/architecture/adr/ADR-022-modo-jornada.md)).
 *
 * Qué pasa aquí y qué no:
 * - Este archivo solo **dibuja**. Dónde está cada vaca en cada instante, qué
 *   número muestra el indicador y qué hora del sol toca salen de `jornada.ts`,
 *   del emulador de sesión y de `sol.ts`.
 * - No crea `WebGLRenderer` ni toca el DOM, así que se puede armar en Node. Las
 *   texturas y el cielo se reciben ya cargados; la capa que sí toca el navegador
 *   es `vista/jornada-mando.ts`.
 */

export interface EscenaJornada {
  readonly escena: Scene
  readonly mundo: MundoDeJornada
  /** Coloca las vacas del instante; la opacidad ya viene resuelta. */
  actualizarVacas(vacas: readonly VacaDibujadaJornada[]): void
  /** Pinta la foto del indicador. Devuelve `false` si no hubo nada que cambiar. */
  actualizarIndicador(imagen: ImagenEnGris): void
  /** Pone el sol, el cielo y el ambiente de la hora que corre. */
  actualizarSol(luz: LuzDelSol): void
  /** Lo que la escena no pudo vestir con recursos, para avisarlo sin romper nada. */
  readonly avisosDeRecursos: readonly string[]
  /** Cámara baja, mirando a la báscula desde el corral. */
  encuadrar(camara: { position: Vector3; lookAt(x: number, y: number, z: number): void }): void
  readonly mallaVacas: InstancedMesh
  readonly maximoVacas: number
  /** Las vacas que van con el modelo animado; vacío si no hay modelo. */
  readonly bancoDeVacas: BancoDeVacasAnimadas | null
  /**
   * El id de la vaca que se dibujó en una instancia de `mallaVacas` este cuadro,
   * o `null` si esa instancia no tiene vaca (R-73).
   *
   * No es lo mismo que el índice de la lista: las vacas animadas y las que ya
   * salieron (opacidad 0) no ocupan instancia, así que el índice de la malla va
   * corrido respecto de `vacasEnJornada(...)`. El toque sobre una vaca tiene que
   * preguntar aquí en vez de usar el `instanceId` como índice.
   */
  vacaEnInstancia(indice: number): string | null
}

const COLOR_PASTO = 0x6f8f4a
const COLOR_TIERRA = 0xa89170
const COLOR_MADERA = 0x8a6f4b
const COLOR_METAL = 0x4a4f52
const COLOR_PISO_MANGA = 0x9c8b74
const COLOR_AGUA = 0x4d7fa6
const COLOR_CARCAZA_INDICADOR = 0x2b2f33
const COLOR_CIELO_POR_OMISION = 0xc9dcea

/** Alto del poste del indicador, en metros. */
const ALTO_POSTE_INDICADOR = 1.35

/** Ancho del panel del indicador, en metros (un indicador de báscula de verdad). */
const ANCHO_PANEL = 0.52

/** Fondo y alto de la caja del indicador: carcasa, bisel y pantalla. */
const FONDO_CAJA = 0.22
const ALTO_CAJA = ANCHO_PANEL * 0.42

/** Distancia a la que se pone el sol de la escena, en metros. */
const DISTANCIA_DEL_SOL = 30

/**
 * Vuelve repetible una textura, con su propia copia.
 *
 * Cada parte de la escena repite la textura un número distinto de veces (el
 * pasto del terreno no se repite igual que la tierra del corral ni que el metal de
 * la manga), y `repeat` vive en la textura, no en el material. Si se compartiera
 * el mismo objeto, la última repetición pedida pintaría todas las partes y el
 * pasto se estiraría como sábana. Por eso cada material recibe su copia; la foto
 * del archivo sí se comparte, que es lo caro.
 */
function repetir(textura: Texture, repeticion: number): Texture {
  const copia = textura.clone()
  copia.wrapS = RepeatWrapping
  copia.wrapT = RepeatWrapping
  copia.repeat.set(repeticion, repeticion)
  copia.needsUpdate = true
  return copia
}

/** Material de un piso: con su textura si hay, y de color plano si no. */
function materialDePiso(color: number, textura: Texture | null, repeticion: number): MeshLambertMaterial {
  if (textura === null) {
    return new MeshLambertMaterial({ color: new Color(color) })
  }
  return new MeshLambertMaterial({ color: new Color(0xffffff), map: repetir(textura, repeticion) })
}

/** Material de madera o metal: textura si hay, color plano si no. */
function materialDePieza(
  color: number,
  textura: Texture | null,
  repeticion: number,
  metal: boolean,
): MeshLambertMaterial | MeshStandardMaterial {
  if (textura === null) {
    return metal
      ? new MeshStandardMaterial({ color: new Color(color), metalness: 0.45, roughness: 0.55 })
      : new MeshLambertMaterial({ color: new Color(color) })
  }
  const mapa = repetir(textura, repeticion)
  return metal
    ? new MeshStandardMaterial({ color: new Color(0xffffff), map: mapa, metalness: 0.55, roughness: 0.45 })
    : new MeshLambertMaterial({ color: new Color(0xffffff), map: mapa })
}

/** Un piso de tierra del tamaño de un rectángulo, a la altura pedida. */
function piso(
  area: RectanguloJornada,
  material: MeshLambertMaterial,
  alto: number,
  nombre: string,
): Mesh {
  const forma = new PlaneGeometry(area.ancho, area.largo)
  forma.rotateX(-Math.PI / 2)
  const malla = new Mesh(forma, material)
  malla.name = nombre
  malla.position.set(area.x, alto, area.z)
  return malla
}

/**
 * Cerca de madera alrededor de un rectángulo: dos travesaños y postes cada 2 m.
 * Se fusiona en una sola geometría para que toda la cerca sea un trazo.
 */
function cerca(area: RectanguloJornada, piezas: BufferGeometry[], alto = 1.35): void {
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

    for (const altura of [alto * 0.42, alto * 0.8]) {
      const travesano = new BoxGeometry(largo, 0.09, 0.07)
      travesano.rotateY(-angulo)
      travesano.translate(desde[0] + dx / 2, altura, desde[1] + dz / 2)
      piezas.push(travesano)
    }

    const postes = Math.max(2, Math.round(largo / 2))
    for (let p = 0; p <= postes; p += 1) {
      const t = p / postes
      const poste = new BoxGeometry(0.12, alto, 0.12)
      poste.translate(desde[0] + dx * t, alto / 2, desde[1] + dz * t)
      piezas.push(poste)
    }
  }
}

/** Los barrotes laterales de la manga y el callejón, sin cerca en las puntas. */
function barrotesLaterales(
  area: RectanguloJornada,
  piezas: BufferGeometry[],
  alto = 1.45,
): void {
  for (const lado of [-1, 1]) {
    const z = area.z + (lado * area.largo) / 2
    for (const altura of [alto * 0.35, alto * 0.62, alto * 0.88]) {
      const barrote = new BoxGeometry(area.ancho, 0.07, 0.07)
      barrote.translate(area.x, altura, z)
      piezas.push(barrote)
    }
    const postes = Math.max(2, Math.round(area.ancho / 1.8))
    for (let p = 0; p <= postes; p += 1) {
      const x = area.x - area.ancho / 2 + (p / postes) * area.ancho
      const poste = new BoxGeometry(0.13, alto, 0.13)
      poste.translate(x, alto / 2, z)
      piezas.push(poste)
    }
  }
}

/** Una pieza metálica sencilla, como la estructura de la báscula. */
function metal(
  geometria: BufferGeometry,
  x: number,
  y: number,
  z: number,
  nombre: string,
  material: MeshLambertMaterial | MeshStandardMaterial,
): Mesh {
  const malla = new Mesh(geometria, material)
  malla.name = nombre
  malla.position.set(x, y, z)
  return malla
}

/**
 * El indicador: una caja con su pantalla, como un indicador comercial.
 *
 * La caja lleva la carcasa y el bisel; la pantalla es un plano con la foto del
 * emulador de pantalla de R-57 como textura. No copia ninguna marca: es una caja
 * oscura con su pantalla verde, que es lo que se ve en cualquier manga.
 *
 * La pantalla queda **en el plano del grupo**, y la carcasa va detrás. Así el
 * lugar del vidrio no se mueve ni un centímetro respecto de R-68, y la
 * calibración del celular (R-69), que se calcula proyectando las esquinas del
 * panel, sigue cuadrando con lo que la cámara ve: si la pantalla se fuera
 * adelante, la región de los dígitos quedaría corrida contra el vidrio real.
 */
function cajaDelIndicador(): { grupo: Group; malla: Mesh; textura: DataTexture } {
  const grupo = new Group()
  grupo.name = 'indicador'

  const textura = new DataTexture(new Uint8Array(4 * 4), 2, 2, RGBAFormat, UnsignedByteType)
  textura.needsUpdate = true

  const carcasa = new Mesh(
    new BoxGeometry(ANCHO_PANEL + 0.06, ALTO_CAJA + 0.07, FONDO_CAJA),
    new MeshStandardMaterial({ color: new Color(COLOR_CARCAZA_INDICADOR), metalness: 0.35, roughness: 0.6 }),
  )
  carcasa.name = 'carcasa-indicador'
  /** La caja va detrás del vidrio: la pantalla es su cara de adelante. */
  carcasa.position.z = -FONDO_CAJA / 2

  const malla = new Mesh(
    new PlaneGeometry(ANCHO_PANEL, ALTO_CAJA),
    new MeshBasicMaterial({ map: textura }),
  )
  malla.name = 'panel-indicador'
  malla.position.z = 0

  grupo.add(carcasa, malla)
  return { grupo, malla, textura }
}

/**
 * Copia la imagen en grises a la textura del panel.
 *
 * La imagen del emulador es un byte por píxel; la textura espera RGBA. Se
 * reutiliza el mismo arreglo cuando el tamaño no cambia, así el indicador no
 * crea una textura nueva en cada cuadro.
 *
 * Las filas se copian al revés: en una `DataTexture` la fila cero queda abajo
 * del plano, y la foto del indicador tiene su primera fila arriba. Sin esto los
 * dígitos se verían de cabeza.
 */
function escribirImagen(textura: DataTexture, imagen: ImagenEnGris): void {
  const necesarios = imagen.ancho * imagen.alto * 4
  const actual = textura.image.data as Uint8Array | undefined
  if (
    actual === undefined ||
    textura.image.width !== imagen.ancho ||
    textura.image.height !== imagen.alto ||
    actual.length !== necesarios
  ) {
    const datos = new Uint8Array(necesarios)
    textura.image = { data: datos, width: imagen.ancho, height: imagen.alto }
  }

  const datos = textura.image.data as Uint8Array
  for (let y = 0; y < imagen.alto; y += 1) {
    const origen = y * imagen.ancho
    const destino = (imagen.alto - 1 - y) * imagen.ancho
    for (let x = 0; x < imagen.ancho; x += 1) {
      const gris = imagen.pixeles[origen + x] ?? 0
      const base = (destino + x) * 4
      datos[base] = gris
      datos[base + 1] = gris
      datos[base + 2] = gris
      datos[base + 3] = 255
    }
  }
  textura.needsUpdate = true
}

/** El bebedero del corral: un círculo de agua, para que se vea que hay agua. */
function bebedero(area: RectanguloJornada): Mesh {
  const agua = new Mesh(
    new CylinderGeometry(0.4, 0.4, 0.14, 14),
    new MeshLambertMaterial({ color: new Color(COLOR_AGUA) }),
  )
  agua.name = 'bebedero'
  agua.position.set(area.x - area.ancho / 2 + 0.8, 0.07, area.z - area.largo / 2 + 0.8)
  return agua
}

/** La plataforma de la báscula, con su borde y el poste del indicador. */
function areaDeBascula(
  mundo: MundoDeJornada,
  materialDelMetal: MeshLambertMaterial | MeshStandardMaterial,
): Group {
  const grupo = new Group()
  grupo.name = 'bascula'

  const plataforma = metal(
    new BoxGeometry(mundo.bascula.ancho * 0.94, 0.14, mundo.bascula.largo * 0.9),
    mundo.bascula.x,
    0.1,
    mundo.bascula.z,
    'plataforma',
    materialDelMetal,
  )
  grupo.add(plataforma)

  /** Dos topes para que se vea de dónde a dónde se para la vaca. */
  for (const lado of [-1, 1]) {
    grupo.add(
      metal(
        new BoxGeometry(0.08, 0.22, mundo.bascula.largo * 0.9),
        mundo.bascula.x + lado * mundo.bascula.ancho * 0.45,
        0.11,
        mundo.bascula.z,
        `tope-${String(lado)}`,
        materialDelMetal,
      ),
    )
  }

  /** El poste del indicador, con el panel mirando al pasillo. */
  const poste = metal(
    new CylinderGeometry(0.045, 0.045, ALTO_POSTE_INDICADOR, 10),
    mundo.indicador.x,
    ALTO_POSTE_INDICADOR / 2,
    mundo.indicador.z,
    'poste-indicador',
    materialDelMetal,
  )
  grupo.add(poste)

  return grupo
}

/** La puerta de salida: dos postes altos, abiertos, al final de la manga. */
function puertaDeSalida(
  salida: PuntoJornada,
  ancho: number,
  materialDeMadera: MeshLambertMaterial | MeshStandardMaterial,
): Group {
  const grupo = new Group()
  grupo.name = 'salida'
  for (const lado of [-1, 1]) {
    const poste = new Mesh(new BoxGeometry(0.16, 1.7, 0.16), materialDeMadera)
    poste.position.set(salida.x, 0.85, salida.z + (lado * ancho) / 2)
    poste.name = `poste-salida-${String(lado)}`
    grupo.add(poste)
  }
  return grupo
}

/**
 * La vaca bajo el puntero de un rayo ya lanzado, o `null` si no hay ninguna (R-73).
 *
 * Hay dos maneras de dibujar una vaca y las dos se pueden tocar: la figura
 * fusionada de `mallaVacas` y el modelo animado del banco. Se lanzan los dos
 * rayos, se juntan los impactos por distancia y gana el más cercano a la cámara,
 * que es lo que el ojo ve. El `instanceId` de la malla **no** es el índice de la
 * lista de vacas del cuadro —las animadas y las que ya salieron no ocupan
 * instancia (R-73)—, así que se resuelve con `vacaEnInstancia`, y el del banco
 * subiendo por los padres hasta la raíz de su hueco.
 */
export function vacaBajoElPuntero(
  escena: EscenaJornada,
  raycaster: { intersectObject(objeto: Object3D, recursivo?: boolean): Intersection[] },
): string | null {
  const impactos: Intersection[] = [
    ...raycaster.intersectObject(escena.mallaVacas, false),
    ...(escena.bancoDeVacas === null
      ? []
      : raycaster.intersectObject(escena.bancoDeVacas.grupo, true)),
  ]
  /** El más cercano a la cámara primero: es el que tapa a los de atrás. */
  impactos.sort((uno, otro) => uno.distance - otro.distance)

  for (const impacto of impactos) {
    const indice = impacto.instanceId
    if (indice !== undefined) {
      const id = escena.vacaEnInstancia(indice)
      if (id !== null) {
        return id
      }
      continue
    }
    const id = escena.bancoDeVacas?.idDelObjeto(impacto.object) ?? null
    if (id !== null) {
      return id
    }
  }
  return null
}

export interface OpcionesEscenaJornada {
  /** Geometría de vaca de un recurso descargado (R-52); si no, la figura simple. */
  readonly geometriaVaca?: BufferGeometry | undefined
  /** El modelo animado de la vaca, si el recurso trae animación (R-73). */
  readonly bancoDeVacas?: BancoDeVacasAnimadas | null | undefined
  /** Cuántas vacas puede dibujar a la vez. Por omisión, las del día (más 8). */
  readonly maximoVacas?: number | undefined
  /** Cuánto detalle se pide (R-73). Por omisión, media. */
  readonly calidad?: CalidadJornada | undefined
  /** Las texturas ya cargadas; lo que falte va de color plano. */
  readonly texturas?: Partial<Record<PapelDeTextura, Texture | null>> | undefined
  /** El HDRI del cielo ya cargado; si no hay, el cielo va de un color. */
  readonly cielo?: Texture | null | undefined
  /** Lo que se avisa porque faltó un recurso; lo arma `materiales.ts`. */
  readonly avisosDeRecursos?: readonly string[] | undefined
}

/**
 * Arma la escena a ras de suelo de un día de pesaje.
 *
 * El número de vacas del día decide cuántas instancias se reservan: en un día de
 * 100 animales el corral se ve lleno y en uno de 4 se ve vacío, como en campo.
 */
export function construirEscenaJornada(
  mundo: MundoDeJornada,
  opciones: OpcionesEscenaJornada = {},
): EscenaJornada {
  const calidad = opciones.calidad ?? CALIDAD_POR_OMISION
  const ajustes = ajustesDeCalidad(calidad)
  const texturas = opciones.texturas ?? {}

  const escena = new Scene()
  escena.name = 'jornada'
  escena.background = new Color(COLOR_CIELO_POR_OMISION)
  escena.fog = new Fog(COLOR_CIELO_POR_OMISION, 18, 90)

  const pasto = new Mesh(
    new PlaneGeometry(60, 40),
    materialDePiso(COLOR_PASTO, texturas.pasto ?? null, ajustes.repeticionPasto),
  )
  pasto.name = 'terreno'
  pasto.rotation.x = -Math.PI / 2
  pasto.position.set(mundo.manga.x, -0.02, mundo.manga.z)
  escena.add(pasto)

  const materialDeTierra = materialDePiso(
    COLOR_TIERRA,
    texturas.tierra ?? null,
    ajustes.repeticionTierra,
  )
  escena.add(piso(mundo.corral, materialDeTierra, 0.005, 'piso-corral'))
  escena.add(piso(mundo.callejon, materialDeTierra, 0.01, 'piso-callejon'))
  escena.add(
    piso(
      mundo.manga,
      materialDePiso(
        COLOR_PISO_MANGA,
        texturas.tierra ?? null,
        ajustes.repeticionTierra * 0.4,
      ),
      0.012,
      'piso-manga',
    ),
  )
  escena.add(
    piso(
      mundo.bascula,
      materialDePiso(COLOR_METAL, texturas.metal ?? null, 1),
      0.016,
      'piso-bascula',
    ),
  )

  const piezas: BufferGeometry[] = []
  cerca(mundo.corral, piezas)
  /** El corral tiene una abertura al callejón: se quita el tramo de en medio. */
  barrotesLaterales(mundo.callejon, piezas, 1.2)
  barrotesLaterales(mundo.manga, piezas, 1.5)
  const cercaUnida = mergeGeometries(piezas, false)
  for (const pieza of piezas) {
    pieza.dispose()
  }
  const materialDeMadera = materialDePieza(
    COLOR_MADERA,
    texturas.madera ?? null,
    Math.max(1, ajustes.repeticionTierra),
    false,
  )
  const mallaCerca = new Mesh(cercaUnida ?? new BoxGeometry(0.1, 0.1, 0.1), materialDeMadera)
  mallaCerca.name = 'cercas'
  escena.add(mallaCerca)

  const materialDelMetal = materialDePieza(COLOR_METAL, texturas.metal ?? null, 2, true)

  escena.add(bebedero(mundo.corral))
  escena.add(areaDeBascula(mundo, materialDelMetal))
  escena.add(puertaDeSalida(mundo.salida, mundo.manga.largo, materialDeMadera))

  const indicador = cajaDelIndicador()
  indicador.grupo.position.set(
    mundo.indicador.x - 0.02,
    ALTO_POSTE_INDICADOR,
    mundo.indicador.z,
  )
  /** El panel mira al pasillo, que es de donde llega la vaca y la cámara. */
  indicador.grupo.rotation.y = 0
  escena.add(indicador.grupo)

  /**
   * La luz. Son tres: el ambiente que evita que lo negro quede negro, el
   * hemisferio que tiñe de cielo arriba y de tierra abajo, y el sol, que es el
   * que hace las sombras. `actualizarSol` los mueve con la hora del día.
   */
  const ambiente = new AmbientLight(0xffffff, 0.6)
  ambiente.name = 'luz-ambiente'
  const cieloDeLuz = new HemisphereLight(0xdff0ff, 0x6a5a3c, 0.85)
  cieloDeLuz.name = 'luz-cielo'
  const sol = new DirectionalLight(0xfff2d8, 1.7)
  sol.name = 'luz-sol'
  sol.castShadow = ajustes.sombras
  if (ajustes.sombras) {
    sol.shadow.mapSize.set(ajustes.mapaDeSombras, ajustes.mapaDeSombras)
    /** Una sombra suave, como la de un sol alto en un potrero abierto. */
    sol.shadow.radius = 3
    sol.shadow.bias = -0.0008
    const alcance = 16
    sol.shadow.camera.left = -alcance
    sol.shadow.camera.right = alcance
    sol.shadow.camera.top = alcance
    sol.shadow.camera.bottom = -alcance
    sol.shadow.camera.near = 0.5
    sol.shadow.camera.far = 120
  }
  escena.add(ambiente, cieloDeLuz, sol)

  const maximoVacas = Math.max(1, opciones.maximoVacas ?? mundo.lugaresDeEspera + 8)
  const mallaVacas = new InstancedMesh(
    opciones.geometriaVaca ?? geometriaVaca(),
    new MeshLambertMaterial(),
    maximoVacas,
  )
  mallaVacas.name = 'vacas'
  mallaVacas.count = 0
  mallaVacas.frustumCulled = false
  escena.add(mallaVacas)

  const bancoDeVacas = opciones.bancoDeVacas ?? null
  if (bancoDeVacas !== null) {
    escena.add(bancoDeVacas.grupo)
  }

  const color = new Color()
  const matriz = mallaVacas.instanceMatrix.array as Float32Array
  /**
   * Qué vaca hay en cada instancia de `mallaVacas` este cuadro. Se guarda al
   * escribir la matriz y lo consulta el toque: el índice de la malla no es el
   * índice de la lista porque las vacas animadas y las que salieron no ocupan
   * instancia (R-73).
   */
  const idsEnInstancia: (string | null)[] = Array.from<string | null>({ length: maximoVacas }).fill(null)

  const escenaArmada: EscenaJornada = {
    escena,
    mundo,
    mallaVacas,
    maximoVacas,
    bancoDeVacas,
    avisosDeRecursos: opciones.avisosDeRecursos ?? [],

    actualizarVacas(vacas) {
      /** Las que van con el modelo animado no se dibujan dos veces. */
      const animadas =
        bancoDeVacas === null
          ? new Set<string>()
          : bancoDeVacas.actualizar(vacas, mundo.altoVaca)

      let total = 0
      for (let i = 0; i < vacas.length && total < maximoVacas; i += 1) {
        const vaca = vacas[i]
        if (vaca === undefined || vaca.opacidad <= 0 || animadas.has(vaca.id)) {
          continue
        }
        /**
         * Una vaca que camina se mece un poco: sube y baja con su zancada. Es lo
         * que hace que una figura simple se vea caminando en vez de patinando.
         * Con el modelo animado la que camina es su propia animación.
         */
        const balanceo =
          ajustes.vacasAnimadas > 0 && vaca.caminando
            ? Math.sin(vaca.zancada * Math.PI * 2) * 0.02
            : 0
        escribirMatrizDeVaca(matriz, total, vaca.x, vaca.z, vaca.giro, mundo.altoVaca)
        /** El balanceo va en la altura de la matriz, no en el piso. */
        matriz[total * 16 + 13] = balanceo
        color.setHex(colorDeVaca(vaca.id))
        mallaVacas.setColorAt(total, color)
        idsEnInstancia[total] = vaca.id
        total += 1
      }
      /** Las instancias que sobraron no tienen vaca: no se pueden tocar. */
      for (let i = total; i < idsEnInstancia.length; i += 1) {
        idsEnInstancia[i] = null
      }
      mallaVacas.count = total
      mallaVacas.instanceMatrix.needsUpdate = true
      if (mallaVacas.instanceColor !== null) {
        mallaVacas.instanceColor.needsUpdate = true
      }
      /** El raycaster guarda una esfera vieja; se invalida al mover las vacas. */
      mallaVacas.boundingSphere = null
    },

    vacaEnInstancia(indice) {
      if (!Number.isInteger(indice) || indice < 0 || indice >= mallaVacas.count) {
        return null
      }
      return idsEnInstancia[indice] ?? null
    },

    actualizarIndicador(imagen) {
      escribirImagen(indicador.textura, imagen)
    },

    actualizarSol(luz) {
      ambiente.intensity = luz.ambiente
      cieloDeLuz.color.setHex(luz.colorDeCielo)
      cieloDeLuz.groundColor.setHex(luz.colorDelPiso)
      cieloDeLuz.intensity = luz.esNoche ? 0.5 : 0.85
      sol.color.setHex(luz.color)
      sol.intensity = luz.intensidad
      sol.castShadow = ajustes.sombras && !luz.esNoche
      sol.position.set(
        mundo.bascula.x + luz.direccion.x * DISTANCIA_DEL_SOL,
        Math.max(2, luz.direccion.y * DISTANCIA_DEL_SOL),
        mundo.bascula.z + luz.direccion.z * DISTANCIA_DEL_SOL,
      )
      /** El sol apunta siempre a la báscula, que es lo que hay que ver. */
      sol.target.position.set(mundo.bascula.x, 0, mundo.bascula.z)
      sol.target.updateMatrixWorld()

      const cielo = opciones.cielo ?? null
      if (cielo !== null && ajustes.cieloHdri) {
        escena.background = cielo
      } else {
        const fondo = escena.background
        if (fondo instanceof Color) {
          fondo.setHex(luz.colorDeCielo)
        } else {
          escena.background = new Color(luz.colorDeCielo)
        }
      }
      if (escena.fog instanceof Fog) {
        escena.fog.color.setHex(luz.colorDeCielo)
      }
    },

    encuadrar(camara) {
      /** Cámara a la altura de los ojos, desde el callejón, mirando la báscula. */
      camara.position.set(-1.4, 1.6, 3.1)
      camara.lookAt(mundo.bascula.x, 0.9, mundo.bascula.z)
    },
  }

  /** Arranca con la luz del amanecer; la jornada la mueve con su reloj. */
  escenaArmada.actualizarSol(luzDelSol(8))

  if (ajustes.sombras) {
    /** Una pantalla no proyecta sombra: es una foto, no una caja. */
    const sinSombra = new Set(['panel-indicador', 'panel-del-celular', 'placa-del-arete'])
    escena.traverse((objeto) => {
      if ('isMesh' in objeto && objeto.isMesh === true) {
        objeto.castShadow = !sinSombra.has(objeto.name)
        objeto.receiveShadow = true
      }
    })
  }

  return escenaArmada
}
