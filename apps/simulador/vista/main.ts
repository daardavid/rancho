import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

import { nombreDeRaza } from '../src/datos/razas.ts'
import { nombreDeRegion } from '../src/datos/regiones.ts'
import { estadoEnDia, ultimoPesajeHasta, type Corrida } from '../src/vista/corrida.ts'
import {
  cargarCorrida,
  listarCorridasDelServidor,
  listarRecursosDelServidor,
  type CorridaDisponible,
} from '../src/vista/carga.ts'
import { anilloSeleccion, construirEscena, type EscenaRancho } from '../src/vista/escena3d.ts'
import { crearCacheCuadro, type CacheCuadro, type VacaDibujada } from '../src/vista/escena-plan.ts'
import { cargarModeloDeVaca } from '../src/vista/modelos.ts'
import { construirMundo, type Mundo } from '../src/vista/mundo.ts'
import { rutaDeJornada, diasConPesaje } from '../src/vista/jornada.ts'
import {
  Reproduccion,
  VELOCIDADES,
  VELOCIDAD_POR_OMISION,
  fechaEnPalabras,
  type Velocidad,
} from '../src/vista/reproduccion.ts'
import { esToque, type PuntoDeToque } from '../src/vista/toque.ts'

/**
 * Punto de entrada de la vista 3D (R-51).
 *
 * Este archivo es el único que conoce el DOM y WebGL. Lo demás —la corrida, el
 * reloj, el reparto de las vacas, la escena— se prueba sin navegador.
 */

const COLOR_CIELO = 0xbfd8e8

type Estado = {
  corridaId: string
  corrida: Corrida | null
  mundo: Mundo | null
  escena: EscenaRancho | null
  reproduccion: Reproduccion | null
  cache: CacheCuadro | null
  seleccion: string | null
  textoBascula: string
  vacas: readonly VacaDibujada[]
}

const estado: Estado = {
  corridaId: '',
  corrida: null,
  mundo: null,
  escena: null,
  reproduccion: null,
  cache: null,
  seleccion: null,
  textoBascula: '',
  vacas: [],
}

function requerir<T extends HTMLElement>(selector: string): T {
  const elemento = document.querySelector<T>(selector)
  if (elemento === null) {
    throw new Error(`Falta el elemento ${selector} en la vista.`)
  }
  return elemento
}

const contenedor = requerir<HTMLDivElement>('#lienzo')
const selectorCorrida = requerir<HTMLSelectElement>('#selector-corrida')
const selectorVelocidad = requerir<HTMLSelectElement>('#selector-velocidad')
const botonReproducir = requerir<HTMLButtonElement>('#reproducir')
const entradaFecha = requerir<HTMLInputElement>('#salto-fecha')
const barraTiempo = requerir<HTMLInputElement>('#barra-tiempo')
const fechaActual = requerir<HTMLOutputElement>('#fecha-actual')
const estadoBascula = requerir<HTMLOutputElement>('#estado-bascula')
const descripcionRancho = requerir<HTMLSpanElement>('#descripcion-rancho')
const aviso = requerir<HTMLParagraphElement>('#aviso')
const avisoTexto = requerir<HTMLSpanElement>('#aviso-texto')
const cerrarAviso = requerir<HTMLButtonElement>('#cerrar-aviso')
const ficha = requerir<HTMLElement>('#ficha')
const cerraFicha = requerir<HTMLButtonElement>('#cerrar-ficha')
const fichaArete = requerir<HTMLElement>('#ficha-arete')
const fichaCategoria = requerir<HTMLElement>('#ficha-categoria')
const fichaRaza = requerir<HTMLElement>('#ficha-raza')
const fichaPeso = requerir<HTMLElement>('#ficha-peso')
const fichaPotrero = requerir<HTMLElement>('#ficha-potrero')
const fichaNota = requerir<HTMLElement>('#ficha-nota')
const botonPrincipio = requerir<HTMLButtonElement>('#al-principio')
const botonFinal = requerir<HTMLButtonElement>('#al-final')
const abrirJornada = requerir<HTMLAnchorElement>('#abrir-jornada')

function mostrarAviso(texto: string): void {
  avisoTexto.textContent = texto
  aviso.hidden = texto === ''
}

/** El id de la corrida que se está viendo, para armar la ruta de la jornada. */
function corridaIdDeLaVista(): string {
  return estado.corridaId
}

/**
 * El día de pesaje más cercano al que se está viendo.
 *
 * La manga solo existe en los días con pesaje; si el día del calendario no
 * tiene ninguno, se abre el más cercano en lugar de una manga vacía.
 */
function diaDePesajeMasCercano(corrida: Corrida, dia: number): number {
  const dias = diasConPesaje(corrida)
  if (dias.length === 0) {
    return dia
  }
  let mejor = dias[0]?.dia ?? dia
  let distancia = Number.POSITIVE_INFINITY
  for (const candidato of dias) {
    const actual = Math.abs(candidato.dia - dia)
    if (actual < distancia) {
      distancia = actual
      mejor = candidato.dia
    }
  }
  return mejor
}

function crearRenderer(): WebGLRenderer | null {
  try {
    const creado = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    creado.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    creado.setSize(window.innerWidth, window.innerHeight)
    creado.setClearColor(new Color(COLOR_CIELO))
    contenedor.appendChild(creado.domElement)
    return creado
  } catch {
    return null
  }
}

const renderer = crearRenderer()
if (renderer === null) {
  mostrarAviso(
    'Este navegador no tiene WebGL, así que no se puede dibujar el rancho. Los controles siguen abajo.',
  )
}

const camara = new PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 5_000)
const raycaster = new Raycaster()
const puntero = new Vector2()

/** Controles de cámara: girar, acercar y recorrer el rancho con el ratón o el dedo. */
const controles =
  renderer === null ? null : new OrbitControls(camara, renderer.domElement)
if (controles !== null) {
  controles.enableDamping = true
  controles.dampingFactor = 0.08
  controles.maxPolarAngle = Math.PI * 0.47
  controles.enablePan = true
  controles.screenSpacePanning = false
  controles.zoomToCursor = true
}

/** Cámara en vista de pájaro inclinada, encuadrando todo el rancho. */
function encuadrar(mundo: Mundo): void {
  const alto = Math.max(mundo.ancho, mundo.largo)
  camara.position.set(0, alto * 0.8, alto * 0.72)
  camara.lookAt(0, 0, 0)
  camara.updateProjectionMatrix()
  if (controles !== null) {
    controles.target.set(0, 0, 0)
    controles.maxDistance = alto * 3
    controles.minDistance = alto * 0.12
    controles.update()
  }
}

const luzAmbiente = new AmbientLight(0xffffff, 0.55)
const luzCielo = new HemisphereLight(0xdff0ff, 0x4c5334, 0.9)
const luzSol = new DirectionalLight(0xfff3d6, 1.5)

function armarEscena(
  mundo: Mundo,
  corrida: Corrida | null,
  geometriaVaca: Parameters<typeof construirEscena>[2],
): EscenaRancho {
  const escena = construirEscena(mundo, corrida ?? undefined, geometriaVaca ?? {})
  escena.escena.background = new Color(COLOR_CIELO)
  escena.escena.fog = new Fog(COLOR_CIELO, mundo.ancho * 1.6, mundo.ancho * 4.5)
  escena.escena.add(luzAmbiente, luzCielo)
  luzSol.position.set(-mundo.ancho, mundo.largo * 1.6, mundo.largo)
  escena.escena.add(luzSol)
  return escena
}

/** Recalcula el cuadro: vacas del día, báscula, fecha y ficha. */
function pintarCuadro(): void {
  const { corrida, mundo, escena, reproduccion } = estado
  if (corrida === null || mundo === null || reproduccion === null) {
    return
  }
  const dia = reproduccion.dia
  estado.vacas = estado.cache?.cuadro(dia, reproduccion.paso) ?? []
  if (escena !== null) {
    escena.actualizarVacas(estado.vacas)
  }

  const ultimo = ultimoPesajeHasta(corrida, dia)
  const texto = ultimo === null ? '—' : `${Number(ultimo.kilos).toFixed(1)} kg`
  if (texto !== estado.textoBascula) {
    estado.textoBascula = texto
    estado.escena?.actualizarBascula(texto)
  }
  estadoBascula.textContent = texto

  fechaActual.textContent = `${fechaEnPalabras(reproduccion.fecha)} · día ${dia} de ${corrida.dias}`
  barraTiempo.value = String(dia)
  barraTiempo.max = String(corrida.dias)
  /**
   * El botón de la manga lleva al día de pesaje más cercano al que se está
   * viendo, no siempre al primero (R-68): un día sin pesaje no tiene manga.
   */
  abrirJornada.href = rutaDeJornada(
    corridaIdDeLaVista(),
    diaDePesajeMasCercano(corrida, dia),
  )
  if (document.activeElement !== entradaFecha) {
    entradaFecha.value = reproduccion.fecha
  }
  botonReproducir.textContent = reproduccion.reproduciendo ? 'Pausar' : 'Reproducir'

  if (estado.seleccion !== null) {
    pintarFicha(estado.seleccion, dia)
  }
}

function pintarFicha(animalId: string, dia: number): void {
  const { corrida } = estado
  if (corrida === null) {
    return
  }
  const resumen = corrida.animales.get(animalId)
  if (resumen === undefined) {
    ficha.hidden = true
    return
  }
  const animal = estadoEnDia(resumen, dia)
  ficha.hidden = false
  fichaArete.textContent = animal.arete ?? 'Sin arete todavía'
  fichaCategoria.textContent = animal.categoria
  fichaRaza.textContent = nombreDeRaza(animal.raza)
  fichaPeso.textContent =
    animal.kilos === null
      ? 'Todavía no se ha pesado'
      : `${Number(animal.kilos).toFixed(1)} kg${
          animal.diaUltimoPesaje === null
            ? ', al entrar'
            : ` (pesado el día ${animal.diaUltimoPesaje})`
        }`
  fichaPotrero.textContent = animal.potrero ?? 'Sin potrero'
  fichaNota.textContent = animal.presente
    ? 'Peso medido en la báscula según la verdad de la corrida.'
    : animal.salida === 'venta'
      ? 'Salió del rancho por venta.'
      : animal.salida === 'muerte'
        ? 'La verdad registra su muerte; la causa no siempre está anotada.'
        : animal.salida === 'faltante'
          ? 'No se encontró en el conteo; el animal no se dio de baja.'
          : 'Todavía no aparece en la corrida.'
}

function seleccionar(animalId: string | null): void {
  estado.seleccion = animalId
  if (animalId === null) {
    ficha.hidden = true
    return
  }
  if (estado.reproduccion !== null) {
    pintarFicha(animalId, estado.reproduccion.dia)
  }
}

/** Un toque en el lienzo elige la vaca bajo el dedo o el ratón. */
function tocar(evento: PointerEvent): void {
  const { escena } = estado
  if (escena === null || renderer === null) {
    return
  }
  const rect = renderer.domElement.getBoundingClientRect()
  puntero.x = ((evento.clientX - rect.left) / rect.width) * 2 - 1
  puntero.y = -((evento.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(puntero, camara)
  /** Se lanza contra todas las mallas del hato: hay una por familia y región. */
  const impactos = raycaster.intersectObjects([...escena.mallasVacas], false)
  const impacto = impactos[0]
  if (impacto === undefined || impacto.instanceId === undefined) {
    seleccionar(null)
    return
  }
  seleccionar(escena.animalEnImpacto(impacto.object, impacto.instanceId))
}

/**
 * Elige una vaca solo si el dedo o el ratón no arrastraron la cámara.
 *
 * Arrastrar es girar el rancho; un toque corto es elegir una vaca. El gesto se
 * mide al soltar con `esToque` (distancia y tiempo), no por la posición final
 * de la cámara: `enableDamping` sigue moviéndola un rato después del arrastre.
 * El `pointerup` se escucha en la ventana para no perderlo si el dedo sale del
 * lienzo, pero solo cuenta si empezó en el lienzo y es el mismo puntero.
 */
let inicioToque: { readonly pointerId: number; readonly punto: PuntoDeToque } | null = null

function alPresionar(evento: PointerEvent): void {
  if (evento.pointerType === 'mouse' && evento.button !== 0) {
    return
  }
  inicioToque = {
    pointerId: evento.pointerId,
    punto: { x: evento.clientX, y: evento.clientY, tiempo: performance.now() },
  }
}

function alSoltar(evento: PointerEvent): void {
  const inicio = inicioToque
  if (inicio === null || inicio.pointerId !== evento.pointerId) {
    return
  }
  inicioToque = null
  const fin: PuntoDeToque = {
    x: evento.clientX,
    y: evento.clientY,
    tiempo: performance.now(),
  }
  if (!esToque(inicio.punto, fin)) {
    return
  }
  tocar(evento)
}

function alCancelar(evento: PointerEvent): void {
  if (inicioToque?.pointerId === evento.pointerId) {
    inicioToque = null
  }
}

/** Mueve el aro de selección debajo de la vaca tocada, si sigue en la escena. */
function actualizarAro(): void {
  const { escena, mundo, seleccion, vacas } = estado
  if (escena === null || mundo === null) {
    return
  }
  const previo = escena.escena.getObjectByName('seleccion')
  if (previo !== undefined) {
    escena.escena.remove(previo)
  }
  if (seleccion === null) {
    return
  }
  const vaca = vacas.find((otra) => otra.id === seleccion)
  if (vaca === undefined) {
    return
  }
  const aro = anilloSeleccion(mundo.tamanoVaca * 0.9)
  aro.position.set(vaca.x, 0.06, vaca.z)
  escena.escena.add(aro)
}

function conectarEventos(): void {
  contenedor.addEventListener('pointerdown', alPresionar)
  window.addEventListener('pointerup', alSoltar)
  window.addEventListener('pointercancel', alCancelar)
  cerrarAviso.addEventListener('click', () => mostrarAviso(''))
  cerraFicha.addEventListener('click', () => seleccionar(null))
  botonReproducir.addEventListener('click', () => {
    estado.reproduccion?.alternar()
    pintarCuadro()
  })
  selectorVelocidad.addEventListener('change', () => {
    estado.reproduccion?.ponerVelocidad(Number(selectorVelocidad.value))
    pintarCuadro()
  })
  barraTiempo.addEventListener('input', () => {
    estado.reproduccion?.saltarADia(Number(barraTiempo.value))
    pintarCuadro()
  })
  entradaFecha.addEventListener('change', () => {
    if (entradaFecha.value === '') {
      return
    }
    estado.reproduccion?.saltarAFecha(entradaFecha.value)
    pintarCuadro()
  })
  botonPrincipio.addEventListener('click', () => {
    estado.reproduccion?.irAlPrincipio()
    pintarCuadro()
  })
  botonFinal.addEventListener('click', () => {
    estado.reproduccion?.irAlFinal()
    pintarCuadro()
  })
  selectorCorrida.addEventListener('change', () => {
    void abrirCorrida(selectorCorrida.value)
  })
  window.addEventListener('resize', () => {
    camara.aspect = window.innerWidth / window.innerHeight
    camara.updateProjectionMatrix()
    renderer?.setSize(window.innerWidth, window.innerHeight)
  })
  window.addEventListener('keydown', (evento) => {
    if (
      evento.target instanceof HTMLInputElement ||
      evento.target instanceof HTMLSelectElement
    ) {
      return
    }
    const reproduccion = estado.reproduccion
    if (evento.code === 'Space') {
      evento.preventDefault()
      reproduccion?.alternar()
      pintarCuadro()
    }
    if (evento.code === 'ArrowRight' && reproduccion !== null) {
      reproduccion.saltarADia(reproduccion.dia + 1)
      pintarCuadro()
    }
    if (evento.code === 'ArrowLeft' && reproduccion !== null) {
      reproduccion.saltarADia(reproduccion.dia - 1)
      pintarCuadro()
    }
  })
}

/** Cambia de corrida: rebobina el mundo, la cámara y la escena. */
async function abrirCorrida(id: string): Promise<void> {
  mostrarAviso('')
  let cargada
  try {
    cargada = await cargarCorrida(id)
  } catch (error) {
    mostrarAviso(
      `No se pudo abrir la corrida «${id}». Corre npm run sim para generarla. ${
        error instanceof Error ? error.message : ''
      }`,
    )
    return
  }

  const mundo = construirMundo(cargada.corrida.escenario)
  const recursos = await listarRecursosDelServidor()
  const modelo = recursos.length > 0 ? await cargarModeloDeVaca(recursos) : null
  const escena = armarEscena(
    mundo,
    cargada.corrida,
    modelo === null ? undefined : { geometriaVaca: modelo.geometria },
  )

  estado.corridaId = id
  estado.corrida = cargada.corrida
  estado.mundo = mundo
  estado.escena = escena
  estado.seleccion = null
  estado.textoBascula = ''
  estado.cache = crearCacheCuadro(cargada.corrida, mundo)
  estado.reproduccion = new Reproduccion(cargada.corrida, {
    velocidad: VELOCIDAD_POR_OMISION,
    reproduciendo: true,
  })

  encuadrar(mundo)
  selectorVelocidad.value = String(VELOCIDAD_POR_OMISION)
  barraTiempo.value = '0'
  barraTiempo.max = String(cargada.corrida.dias)
  entradaFecha.min = cargada.corrida.fechaInicio
  entradaFecha.max = cargada.corrida.fechaFin

  const escenario = cargada.corrida.escenario
  descripcionRancho.textContent =
    `${escenario.hectareas} ha · ${escenario.cabezas} cabezas · ` +
    `${escenario.potreros} potreros · ${escenario.tipoRancho} · ` +
    `${nombreDeRegion(escenario.region)}`

  if (cargada.verdad === null) {
    mostrarAviso(
      `La corrida «${id}» todavía no tiene verdad. Se ve el rancho; corre npm run sim para reproducirla.`,
    )
  } else if (modelo === null) {
    mostrarAviso(
      'Sin modelos 3D en RANCHO_RECURSOS se usan figuras simples. El paquete «Farm Animals» de Quaternius se baja con npm run sim:recursos.',
    )
  }

  pintarCuadro()
  ficha.hidden = true
}

function llenarVelocidades(): void {
  for (let i = 0; i < VELOCIDADES.length; i += 1) {
    const velocidad: Velocidad | undefined = VELOCIDADES[i]
    if (velocidad === undefined) {
      continue
    }
    const opcion = document.createElement('option')
    opcion.value = String(i)
    opcion.textContent = velocidad.etiqueta
    selectorVelocidad.appendChild(opcion)
  }
  selectorVelocidad.value = String(VELOCIDAD_POR_OMISION)
}

function llenarCorridas(corridas: readonly CorridaDisponible[]): void {
  selectorCorrida.replaceChildren()
  for (const corrida of corridas) {
    const opcion = document.createElement('option')
    opcion.value = corrida.id
    opcion.textContent = corrida.completa ? corrida.id : `${corrida.id} (sin verdad)`
    selectorCorrida.appendChild(opcion)
  }
}

/** Ciclo de dibujo: avanza el reloj con el tiempo real entre cuadros. */
let anterior = 0
function ciclo(ahora: number): void {
  const delta = anterior === 0 ? 0 : ahora - anterior
  anterior = ahora
  const reproduccion = estado.reproduccion
  if (reproduccion !== null && reproduccion.reproduciendo) {
    reproduccion.avanzar(delta)
    pintarCuadro()
  }
  if (estado.escena !== null && renderer !== null) {
    // Aunque esté pausada, el cuadro se vuelve a pintar: así el aro de
    // selección sigue en su lugar al cambiar de vaca.
    if (estado.cache !== null && estado.vacas.length === 0) {
      estado.vacas = estado.cache.cuadro(
        reproduccion?.dia ?? 0,
        reproduccion?.paso ?? 0,
      )
      estado.escena.actualizarVacas(estado.vacas)
    }
    actualizarAro()
    controles?.update()
    renderer.render(estado.escena.escena, camara)
  }
  requestAnimationFrame(ciclo)
}

async function iniciar(): Promise<void> {
  llenarVelocidades()
  conectarEventos()

  let corridas: readonly CorridaDisponible[] = []
  try {
    corridas = await listarCorridasDelServidor()
  } catch {
    mostrarAviso(
      'No se pudo leer la lista de corridas. Arranca la vista con npm run dev:sim y genera una con npm run sim.',
    )
  }

  if (corridas.length === 0) {
    mostrarAviso(
      'No hay corridas todavía. Corre npm run sim -- --escenario balancan-hoy y recarga la página.',
    )
    llenarCorridas([])
    requestAnimationFrame(ciclo)
    return
  }

  llenarCorridas(corridas)
  const primera = corridas.find((corrida) => corrida.completa) ?? corridas[0]
  if (primera !== undefined) {
    selectorCorrida.value = primera.id
    await abrirCorrida(primera.id)
  }
  requestAnimationFrame(ciclo)
}

void iniciar()
