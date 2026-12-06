import { Color, PerspectiveCamera, Raycaster, Vector2, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

import { nombreDeRaza } from '../src/datos/razas.ts'
import { generarPantalla } from '../src/pantalla/generador.ts'
import type { EstiloDePantalla, ImagenEnGris } from '../src/pantalla/tipos.ts'
import {
  anotarCuadroEnLaVentana,
  calibrarLaCamaraDelCelular,
  grisesDeRGBA,
  intervaloDeCuadroDeCamara,
  leerElCuadroDeLaCamara,
  tocaCuadroDeCamara,
  ventanaDeCuadrosVacia,
  type LecturaDeLaCamara,
  type VentanaDeCuadros,
} from '../src/vista/camaras.ts'
import type { CalibracionDePantalla } from '@rancho/captura'
import {
  CAMARAS_VISIBLES,
  construirCamarasDeCampo,
  FRACCION_DE_DIGITOS,
  type CamaraDeCampo,
  type CamarasDeCampo,
} from '../src/vista/camaras-escena.ts'
import { estadoEnDia } from '../src/vista/corrida.ts'
import { cargarCorrida, listarCorridasDelServidor, listarRecursosDelServidor } from '../src/vista/carga.ts'
import {
  construirEscenaJornada,
  vacaBajoElPuntero,
  type EscenaJornada,
} from '../src/vista/escena-jornada.ts'
import {
  RelojDeJornada,
  VELOCIDADES_DE_JORNADA,
  animalEnTurno,
  construirJornada,
  diasConPesaje,
  marcaEn,
  numeroEn,
  pesadasHasta,
  rutaDeJornada,
  tiempoEnPalabras,
  vacasEnJornada,
  vacasEnBascula,
  type DiaConPesaje,
  type Jornada,
  type RutaDeLaVista,
} from '../src/vista/jornada.ts'
import {
  ajustesDeCalidad,
  CALIDADES,
  elegirRecursosDeJornada,
  NOMBRES_DE_CALIDAD,
  leerCalidad,
  type CalidadJornada,
} from '../src/vista/materiales.ts'
import { planDeCambioDeCalidad } from '../src/vista/cambio-de-calidad.ts'
import {
  ESTILOS_EN_EL_PANEL,
  pintarPanelDelCable,
  type PanelDelCablePintado,
} from '../src/vista/panel-del-cable-texto.ts'
import {
  construirTrazaDelCable,
  type TrazaDelCable,
} from '../src/vista/panel-del-cable.ts'
import type { EstiloDeBascula } from '../src/basculas/perfiles.ts'
import {
  LECTOR_SIN_CUADRO,
  describirArete,
  describirCorral,
  describirLecturaDelLector,
  NOTA_DE_LA_MANGA,
} from '../src/vista/recuadros.ts'
import { fechaEnPalabras } from '../src/vista/reproduccion.ts'
import { horaDelAvance, luzDelSol } from '../src/vista/sol.ts'
import { cargarRecursosDeLaJornada, type TexturasDeLaJornada } from '../src/vista/texturas.ts'
import { construirBancoDeVacas, type BancoDeVacasAnimadas } from '../src/vista/vacas-animadas.ts'

/**
 * Pantalla de la jornada de pesaje (R-68).
 *
 * Este archivo es el único que conoce el DOM y WebGL para la jornada. Todo lo
 * demás —la línea de tiempo, la posición de cada vaca, el número del indicador,
 * el reloj— viene de `src/vista/jornada.ts` y del emulador de sesión de R-59, y
 * se prueba sin navegador.
 *
 * Aquí solo se dibuja: se coloca la cámara a ras de suelo, se mueven las vacas
 * que dice la lógica y se pinta en el indicador la foto del emulador de
 * pantalla (R-57) del instante que corre.
 */

const COLOR_CIELO = 0xc9dcea

/** Los nombres de las fases de la báscula, en lenguaje del rancho. */
const FASE_EN_PALABRAS: Readonly<Record<string, string>> = {
  cero: 'Báscula vacía',
  subida: 'Subiendo',
  oscilacion: 'Oscilando',
  estable: 'Fija',
  bajada: 'Bajando',
  residual: 'Quedó arriba de cero',
  salto: 'Subió otro animal',
  'sin-asentar': 'No se asienta',
}

function requerir<T extends HTMLElement>(selector: string): T {
  const elemento = document.querySelector<T>(selector)
  if (elemento === null) {
    throw new Error(`Falta el elemento ${selector} en la vista de la jornada.`)
  }
  return elemento
}

const contenedor = requerir<HTMLDivElement>('#jornada-lienzo')
const pantalla = requerir<HTMLCanvasElement>('#jornada-pantalla')
const selectorDia = requerir<HTMLSelectElement>('#jornada-dia')
const selectorVelocidad = requerir<HTMLSelectElement>('#jornada-velocidad')
const selectorCalidad = requerir<HTMLSelectElement>('#jornada-calidad')
const botonReproducir = requerir<HTMLButtonElement>('#jornada-reproducir')
const botonSiguiente = requerir<HTMLButtonElement>('#jornada-siguiente')
const botonPrincipio = requerir<HTMLButtonElement>('#jornada-principio')
const barra = requerir<HTMLInputElement>('#jornada-barra')
const relojTexto = requerir<HTMLOutputElement>('#jornada-reloj')
const horaDelSolTexto = requerir<HTMLOutputElement>('#jornada-hora-sol')
const numeroTexto = requerir<HTMLOutputElement>('#jornada-numero')
const progresoTexto = requerir<HTMLOutputElement>('#jornada-progreso')
const descripcion = requerir<HTMLSpanElement>('#jornada-descripcion')
const areteTexto = requerir<HTMLElement>('#jornada-arete')
const marcadoTexto = requerir<HTMLElement>('#jornada-marcado')
const verdadTexto = requerir<HTMLElement>('#jornada-verdad')
const faseTexto = requerir<HTMLElement>('#jornada-fase')
const notaTexto = requerir<HTMLElement>('#jornada-nota')
const aviso = requerir<HTMLParagraphElement>('#jornada-aviso')
const avisoTexto = requerir<HTMLSpanElement>('#jornada-aviso-texto')
const cerrarAviso = requerir<HTMLButtonElement>('#jornada-cerrar-aviso')

/** Los recuadros de las cámaras de campo (R-69). */
const lienzoCelular = requerir<HTMLCanvasElement>('#camara-celular')
const lienzoManga = requerir<HTMLCanvasElement>('#camara-manga')
const lienzoCorral = requerir<HTMLCanvasElement>('#camara-corral')
const lectorNumero = requerir<HTMLElement>('#lector-numero')
const lectorConfianza = requerir<HTMLElement>('#lector-confianza')
const lectorEstable = requerir<HTMLElement>('#lector-estable')
const lectorNota = requerir<HTMLElement>('#lector-nota')
const camaraMangaArete = requerir<HTMLElement>('#camara-manga-arete')
const camaraMangaNota = requerir<HTMLElement>('#camara-manga-nota')
const camaraCorralNota = requerir<HTMLElement>('#camara-corral-nota')
const figuraDelCelular = lienzoCelular.closest<HTMLElement>('.camara')

/** El panel del cable (R-70): sus controles y sus bloques de texto. */
const panelCable = requerir<HTMLElement>('#panel-cable')
const panelCableBotonera = requerir<HTMLElement>('#panel-cable-botonera')
const panelCableAbrir = requerir<HTMLButtonElement>('#panel-cable-abrir')
const panelCableCerrar = requerir<HTMLButtonElement>('#panel-cable-cerrar')
const panelCableEstilo = requerir<HTMLSelectElement>('#panel-cable-estilo')
const panelCableConexion = requerir<HTMLElement>('#panel-cable-conexion')
const panelCableEjemplo = requerir<HTMLElement>('#panel-cable-ejemplo')
const panelCableProgreso = requerir<HTMLElement>('#panel-cable-progreso')
const panelCableAviso = requerir<HTMLElement>('#panel-cable-aviso')
const panelCableLineas = requerir<HTMLElement>('#panel-cable-lineas')
const panelCableLecturas = requerir<HTMLElement>('#panel-cable-lecturas')
const panelCableDescartes = requerir<HTMLElement>('#panel-cable-descartes')
const panelCableArete = requerir<HTMLElement>('#panel-cable-arete')
const panelCableVerdad = requerir<HTMLElement>('#panel-cable-verdad')
const panelCableMedido = requerir<HTMLElement>('#panel-cable-medido')
const panelCableObservado = requerir<HTMLElement>('#panel-cable-observado')
const panelCableComparacionNota = requerir<HTMLElement>('#panel-cable-comparacion-nota')

/** Cómo se escribe el estado del lector en el recuadro. */
const ESTADO_DE_ESTABILIDAD: Readonly<Record<'si' | 'no' | 'todavia', string>> = {
  si: 'Sí, cuenta como peso estable',
  no: 'Todavía no',
  todavia: '—',
}

type Estado = {
  corridaId: string | null
  corrida: Parameters<typeof construirJornada>[0] | null
  dias: readonly DiaConPesaje[]
  dia: number
  jornada: Jornada | null
  reloj: RelojDeJornada | null
  escena: EscenaJornada | null
  renderer: WebGLRenderer | null
  camara: PerspectiveCamera
  controles: OrbitControls | null
  estilo: EstiloDePantalla
  /** La última foto pintada, para no generarla otra vez si no cambió el número. */
  ultimoTexto: string
  ultimoDudoso: boolean
  /** Las cámaras de campo de la jornada (R-69). */
  camaras: CamarasDeCampo | null
  /** La calibración de la pantalla según la cámara del celular. */
  calibracion: CalibracionDePantalla | null
  /** La última lectura del lector de R-58. */
  lectura: LecturaDeLaCamara | null
  /**
   * La ventana reciente de cuadros leídos, para el detector de R-59. Va en
   * tiempo de la jornada, no en tiempo real: es lo que hace que la ventana de
   * estabilidad signifique lo mismo a x1 que a x20 y en pausa no crezca.
   */
  cuadros: VentanaDeCuadros
  /** Cuándo tomó su último cuadro cada cámara, en milisegundos de la jornada. */
  ultimoCuadro: Map<string, number>
  /** El último arete que se pintó en la placa de la manga. */
  areteEnLaPlaca: string | null
  /** La foto del indicador del instante que se está viendo. */
  fotoDelInstante: ImagenEnGris | null
  /** La calidad del dibujo que eligió David (R-73). */
  calidad: CalidadJornada
  /** Las texturas cargadas del día, para liberarlas al cambiar de día. */
  texturas: TexturasDeLaJornada | null
  /** Las vacas con modelo y animación de caminar (R-73). */
  bancoVacas: BancoDeVacasAnimadas | null
  /**
   * Vuelve a aplicar las sombras a todos los objetos. Se llama al armar la
   * escena y al cambiarla de calidad, porque el banco de vacas agrega mallas
   * nuevas después de que la escena se armó.
   */
  refrescarSombras: () => void
  /**
   * El panel del cable (R-70): la traza del día con el estilo elegido. Se arma
   * una vez por día y estilo; el panel solo recorta lo que ya pasó del reloj.
   */
  trazaDelCable: TrazaDelCable | null
  estiloDelCable: EstiloDeBascula
  /** Si el panel del cable está abierto. */
  panelDelCableAbierto: boolean
  /** Lo último que se pintó del panel, para no rehacer el DOM sin cambios. */
  ultimoPanelDelCable: PanelDelCablePintado | null
}

const estado: Estado = {
  corridaId: null,
  corrida: null,
  dias: [],
  dia: 0,
  jornada: null,
  reloj: null,
  escena: null,
  renderer: null,
  camara: new PerspectiveCamera(52, 16 / 9, 0.05, 400),
  controles: null,
  estilo: 'led',
  ultimoTexto: '',
  ultimoDudoso: false,
  camaras: null,
  calibracion: null,
  lectura: null,
  cuadros: ventanaDeCuadrosVacia(),
  ultimoCuadro: new Map(),
  areteEnLaPlaca: null,
  fotoDelInstante: null,
  calidad: 'media',
  texturas: null,
  bancoVacas: null,
  trazaDelCable: null,
  estiloDelCable: 'flujo-continuo',
  panelDelCableAbierto: false,
  ultimoPanelDelCable: null,
  refrescarSombras() {
    const ajustes = ajustesDeCalidad(estado.calidad)
    /** Una pantalla o una placa no proyectan sombra: son fotos, no cajas. */
    const sinSombra = new Set(['panel-indicador', 'panel-del-celular', 'placa-del-arete'])
    estado.escena?.escena.traverse((objeto) => {
      if ('isMesh' in objeto && objeto.isMesh === true) {
        const proyecta = ajustes.sombras && !sinSombra.has(objeto.name)
        objeto.castShadow = proyecta
        objeto.receiveShadow = ajustes.sombras
      }
    })
  },
}

function mostrarAviso(texto: string): void {
  avisoTexto.textContent = texto
  aviso.hidden = texto === ''
}

function crearRenderer(): WebGLRenderer | null {
  try {
    const ajustes = ajustesDeCalidad(estado.calidad)
    const creado = new WebGLRenderer({
      antialias: ajustes.antialias,
      powerPreference: 'high-performance',
    })
    creado.setPixelRatio(Math.min(window.devicePixelRatio, ajustes.pixelRatioMaximo))
    creado.setSize(contenedor.clientWidth, contenedor.clientHeight)
    creado.setClearColor(new Color(COLOR_CIELO))
    contenedor.appendChild(creado.domElement)
    return creado
  } catch {
    return null
  }
}

/**
 * Aplica al renderer los ajustes de la calidad elegida (R-73).
 *
 * Lo que cambia es lo que se paga por cuadro: el suavizado de bordes y las
 * sombras. El suavizado no se puede cambiar después de crear el renderer, así
 * que la calidad que lo cambia obliga a recargar la vista; las sombras y el
 * pixel ratio sí se ajustan en caliente.
 */
function aplicarCalidadAlRenderer(renderer: WebGLRenderer | null): void {
  if (renderer === null) {
    return
  }
  const ajustes = ajustesDeCalidad(estado.calidad)
  renderer.shadowMap.enabled = ajustes.sombras
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, ajustes.pixelRatioMaximo))
  renderer.setSize(contenedor.clientWidth, contenedor.clientHeight)
}

/** La foto del indicador se dibuja en el canvas del panel chiquito. */
function pintarFoto(imagen: ImagenEnGris): void {
  const contexto = pantalla.getContext('2d')
  if (contexto === null) {
    return
  }
  if (pantalla.width !== imagen.ancho || pantalla.height !== imagen.alto) {
    pantalla.width = imagen.ancho
    pantalla.height = imagen.alto
  }
  const datos = contexto.createImageData(imagen.ancho, imagen.alto)
  for (let i = 0; i < imagen.pixeles.length; i += 1) {
    const gris = imagen.pixeles[i] ?? 0
    const base = i * 4
    datos.data[base] = gris
    datos.data[base + 1] = gris
    datos.data[base + 2] = gris
    datos.data[base + 3] = 255
  }
  contexto.putImageData(datos, 0, 0)
}

/**
 * Genera la foto del indicador para el instante que corre.
 *
 * El texto que se le pide a la pantalla es el del emulador de sesión, no el del
 * pesaje de la verdad: por eso lo que se ve es lo mismo que leería la cámara.
 *
 * La misma foto se pinta en dos lugares: el panel del operador y el panel nítido
 * que mira la cámara del celular (R-69). Es una sola foto, no dos versiones: la
 * cámara lee exactamente lo mismo que ve el operador.
 */
function actualizarIndicador(texto: string, dudoso: boolean): ImagenEnGris | null {
  if (texto === estado.ultimoTexto && dudoso === estado.ultimoDudoso && estado.fotoDelInstante !== null) {
    return estado.fotoDelInstante
  }
  estado.ultimoTexto = texto
  estado.ultimoDudoso = dudoso

  const foto = generarPantalla({
    texto,
    estilo: estado.estilo,
    semilla: estado.jornada?.semilla ?? 1,
    ancho: 240,
    alto: 101,
  })
  pintarFoto(foto.imagen)
  estado.escena?.actualizarIndicador(foto.imagen)
  /**
   * El panel que mira el celular muestra lo mismo que el operador, y cuando la
   * sesión dice que el lodo tapa la pantalla, también lo tapa: la cámara lee una
   * foto con barro y lo reporta, en vez de leer un número que en campo nadie ve.
   */
  estado.camaras?.panelDelCelular.pintar(foto.imagen, dudoso)
  estado.fotoDelInstante = foto.imagen
  return foto.imagen
}

/** Pinta una imagen en grises en el canvas de un recuadro de cámara. */
function pintarEnLienzo(lienzo: HTMLCanvasElement, imagen: ImagenEnGris): void {
  const contexto = lienzo.getContext('2d')
  if (contexto === null) {
    return
  }
  if (lienzo.width !== imagen.ancho || lienzo.height !== imagen.alto) {
    lienzo.width = imagen.ancho
    lienzo.height = imagen.alto
  }
  const datos = contexto.createImageData(imagen.ancho, imagen.alto)
  for (let i = 0; i < imagen.pixeles.length; i += 1) {
    const gris = imagen.pixeles[i] ?? 0
    const base = i * 4
    datos.data[base] = gris
    datos.data[base + 1] = gris
    datos.data[base + 2] = gris
    datos.data[base + 3] = 255
  }
  contexto.putImageData(datos, 0, 0)
}

/** Los bytes RGBA de un render target, leídos como los da WebGL. */
function leerRenderTarget(
  renderer: WebGLRenderer,
  camara: CamaraDeCampo,
): Uint8Array {
  const { ancho, alto } = camara.especificacion
  const pixeles = new Uint8Array(ancho * alto * 4)
  renderer.readRenderTargetPixels(camara.destino, 0, 0, ancho, alto, pixeles)
  return pixeles
}

/** Dibuja una cámara de campo a su render target y lo pinta en su recuadro. */
function dibujarCamara(
  renderer: WebGLRenderer,
  camara: CamaraDeCampo,
  lienzo: HTMLCanvasElement,
): ImagenEnGris {
  const escena = estado.escena
  if (escena === null) {
    throw new Error('La escena de la jornada no está armada.')
  }
  renderer.setRenderTarget(camara.destino)
  renderer.render(escena.escena, camara.camara)
  renderer.setRenderTarget(null)

  const grises = grisesDeRGBA({
    ancho: camara.especificacion.ancho,
    alto: camara.especificacion.alto,
    pixeles: leerRenderTarget(renderer, camara),
  })
  pintarEnLienzo(lienzo, grises)
  return grises
}

/**
 * Calibra la pantalla con la cámara del celular, una sola vez por jornada.
 *
 * Es lo que en campo hace una persona al acomodar el soporte: se proyectan las
 * esquinas del indicador y de ahí sale la región de los dígitos. Si la cámara no
 * ve el indicador entero, no se calibra y el recuadro lo dice; no se recorta.
 */
function calibracionDelCelular(): void {
  const camaras = estado.camaras
  if (camaras === null) {
    return
  }
  const esquinas = camaras.celular.esquinasDelPanel()
  if (esquinas === null) {
    estado.calibracion = null
    return
  }
  const resultado = calibrarLaCamaraDelCelular({
    esquinasDelPanel: esquinas,
    matrizVistaProyeccion: camaras.celular.matrizVistaProyeccion(),
    ancho: camaras.celular.especificacion.ancho,
    alto: camaras.celular.especificacion.alto,
    fraccionDeDigitos: FRACCION_DE_DIGITOS,
    estilo: estado.estilo,
    unidad: 'kg',
  })
  estado.calibracion = resultado.ok ? resultado.calibracion : null
}

/** Muestra la lectura del lector en el recuadro del celular. */
function pintarLector(lectura: LecturaDeLaCamara | null): void {
  const panel =
    lectura === null
      ? LECTOR_SIN_CUADRO
      : describirLecturaDelLector(lectura, estado.cuadros.cuadros)
  lectorNumero.textContent = panel.numero
  lectorConfianza.textContent = panel.confianza
  const estable = panel.estable === null ? 'todavia' : panel.estable ? 'si' : 'no'
  lectorEstable.textContent = ESTADO_DE_ESTABILIDAD[estable]
  lectorEstable.dataset.estable = estable
  lectorNota.textContent = panel.nota

  if (figuraDelCelular !== null) {
    figuraDelCelular.classList.toggle('lector-seguro', panel.estado === 'seguro')
    figuraDelCelular.classList.toggle('lector-dudoso', panel.estado === 'dudoso')
    figuraDelCelular.classList.toggle('lector-tapado', panel.estado === 'tapado')
  }
}

/**
 * Toma los cuadros que le tocan a cada cámara y lee el del celular.
 *
 * Cada cámara tiene su ritmo: el celular dibuja pocas veces porque su cuadro no
 * se ve, se lee; la manga y el corral dibujan más seguido porque sí se ven. Solo
 * el cuadro del celular entra al lector de R-58, porque es la única pantalla que
 * hay que leer.
 *
 * El ritmo y el instante de cada cuadro salen del **reloj de la jornada**, no del
 * de la pared: un cuadro dice cuándo pasó de verdad en la jornada, la ventana de
 * estabilidad del detector de R-59 cubre lo mismo a x1 que a x20, y con la
 * jornada en pausa la cámara no toma cuadros congelados.
 */
function tomarCuadros(): void {
  const { camaras, renderer, reloj } = estado
  if (camaras === null || renderer === null || reloj === null) {
    return
  }
  const instante = reloj.ms

  for (const nombre of CAMARAS_VISIBLES) {
    const camara = camaras.porNombre(nombre)
    const intervalo = intervaloDeCuadroDeCamara(camara.especificacion)
    const ultimo = estado.ultimoCuadro.get(nombre) ?? null
    if (!tocaCuadroDeCamara(ultimo, instante, intervalo)) {
      continue
    }
    estado.ultimoCuadro.set(nombre, instante)

    const lienzo =
      nombre === 'celular' ? lienzoCelular : nombre === 'manga' ? lienzoManga : lienzoCorral
    const grises = dibujarCamara(renderer, camara, lienzo)

    if (nombre !== 'celular') {
      continue
    }

    /** El cuadro del celular es el único que entra al lector real de R-58. */
    if (estado.calibracion === null) {
      calibracionDelCelular()
    }
    const calibracion = estado.calibracion
    if (calibracion === null) {
      estado.lectura = null
      pintarLector(null)
      continue
    }

    const lectura = leerElCuadroDeLaCamara(grises, calibracion, {
      ocurridoEn: new Date(instante).toISOString(),
      referenciaInstrumento: 'camara-celular',
    })
    estado.lectura = lectura
    estado.cuadros = anotarCuadroEnLaVentana(estado.cuadros, lectura.cuadro, instante)
    pintarLector(lectura)
  }
}

/**
 * Vacía la ventana de cuadros y la lectura, para que el detector de R-59 no
 * mezcle cuadros de instantes distintos.
 *
 * Se llama al saltar en la línea de tiempo —principio, siguiente animal, barra y
 * los atajos de teclado—, porque un salto no es una lectura nueva: es otro
 * momento de la jornada. El siguiente cuadro de la cámara reabre la ventana con
 * el instante nuevo, y hasta entonces el recuadro dice que todavía no hay
 * cuadro, en vez de mostrar el número del instante anterior.
 */
function reiniciarLaVentanaDeCuadros(): void {
  estado.cuadros = ventanaDeCuadrosVacia()
  estado.lectura = null
  estado.ultimoCuadro = new Map()
  pintarLector(null)
}

/** Recalcula el cuadro: vacas, indicador, reloj y panel del animal. */
function pintarCuadro(): void {
  const { jornada, reloj, escena } = estado
  if (jornada === null || reloj === null) {
    return
  }

  escena?.actualizarVacas(vacasEnJornada(jornada, reloj.ms))

  /**
   * El sol sigue la hora del día de la jornada (R-73). La hora es presentación,
   * como el metro del corral: el día de trabajo se dibuja completo aunque la
   * jornada dure segundos.
   */
  const avance = jornada.duracionMs <= 0 ? 1 : (reloj.ms - jornada.inicioMs) / jornada.duracionMs
  const luz = luzDelSol(horaDelAvance(avance))
  escena?.actualizarSol(luz)
  horaDelSolTexto.textContent = luz.enPalabras

  const texto = numeroEn(jornada, reloj.ms)
  const dudoso = jornada.sesion.marcas[
    Math.max(
      0,
      Math.min(
        jornada.sesion.marcas.length - 1,
        Math.floor((reloj.ms - jornada.inicioMs) / jornada.sesion.intervaloDeCuadroMs),
      ),
    )
  ]?.dudoso ?? false
  actualizarIndicador(texto, dudoso)

  numeroTexto.textContent = dudoso ? `${texto} (tapado por lodo)` : texto
  relojTexto.textContent = tiempoEnPalabras(reloj.transcurridoMs)
  progresoTexto.textContent = `${String(pesadasHasta(jornada, reloj.ms))} de ${String(
    jornada.vacas.length,
  )}`
  if (document.activeElement !== barra) {
    barra.value = String(Math.round(reloj.avance * 1000))
  }
  botonReproducir.textContent = reloj.reproduciendo
    ? 'Pausar'
    : reloj.alFinal
      ? 'Volver a empezar'
      : 'Reproducir'

  pintarAnimal(texto, dudoso)
  pintarElPanelDelCable()
}

/**
 * Pinta el panel del cable (R-70) si está abierto.
 *
 * La traza del día ya está calculada y no depende del reloj: lo único que cambia
 * al avanzar es cuántas tramas y lecturas ya pasaron. Por eso el panel se
 * desplaza solo con el reloj, sin volver a armar bytes en cada cuadro.
 *
 * Se rehace el DOM solo cuando el texto cambió: a x1 el reloj avanza 16 ms por
 * cuadro y la mayoría de los cuadros no entra una trama nueva.
 */
function pintarElPanelDelCable(): void {
  if (!estado.panelDelCableAbierto) {
    return
  }
  const { jornada, reloj, trazaDelCable, lectura } = estado
  if (jornada === null || reloj === null || trazaDelCable === null) {
    return
  }
  const vaca = vacasEnBascula(jornada, reloj.ms)[0] ?? animalEnTurno(jornada, reloj.ms)
  const pintado = pintarPanelDelCable({
    jornada,
    traza: trazaDelCable,
    hastaMs: reloj.ms,
    vaca: vaca ?? null,
    /** Lo que la cámara entregó, con su calidad: no se mezcla con lo del cable. */
    camara:
      lectura === null
        ? null
        : { texto: lectura.texto, kilos: lectura.peso?.kilos ?? null },
  })

  /**
   * Un salto del reloj reescribe la lista y la consola se va al final: lo último
   * que dijo el cable es lo que se está mirando.
   */
  const claveDeLineas = pintado.lineas.map((linea) => linea.indice).join(',')
  const claveAnterior = estado.ultimoPanelDelCable?.lineas
    .map((linea) => linea.indice)
    .join(',')
  if (claveDeLineas === claveAnterior && estado.ultimoPanelDelCable !== null) {
    pintarLaComparacion(pintado)
    estado.ultimoPanelDelCable = pintado
    return
  }

  panelCableConexion.textContent = `${pintado.estiloEnPalabras} · ${pintado.conexion}`
  panelCableEjemplo.textContent = pintado.ejemplo
  panelCableProgreso.textContent = pintado.progreso
  panelCableAviso.textContent = pintado.aviso ?? ''
  panelCableAviso.hidden = pintado.aviso === null

  const lineas = document.createDocumentFragment()
  for (const linea of pintado.lineas) {
    const renglon = document.createElement('li')
    renglon.dataset.indice = String(linea.indice)

    const reloj = document.createElement('span')
    reloj.textContent = linea.reloj
    const arete = document.createElement('span')
    arete.textContent = linea.arete
    const texto = document.createElement('span')
    texto.className = 'texto'
    texto.textContent = linea.texto
    const hex = document.createElement('span')
    hex.className = 'hex'
    hex.textContent = linea.hex

    renglon.append(reloj, arete, texto, hex)
    lineas.append(renglon)
  }
  panelCableLineas.replaceChildren(lineas)
  panelCableLineas.scrollTop = panelCableLineas.scrollHeight

  const lecturas = document.createDocumentFragment()
  for (const lectura of pintado.lecturas) {
    const renglon = document.createElement('tr')
    for (const [texto, clase] of [
      [lectura.reloj, ''],
      [lectura.arete, ''],
      [lectura.kilos, 'peso'],
      [lectura.calidad, ''],
      [lectura.tipoDePeso, ''],
    ] as const) {
      const celda = document.createElement('td')
      if (clase !== '') {
        celda.className = clase
      }
      celda.textContent = texto
      celda.title = `${lectura.tramas} con el mismo peso`
      renglon.append(celda)
    }
    lecturas.append(renglon)
  }
  panelCableLecturas.replaceChildren(lecturas)

  const descartes = document.createDocumentFragment()
  for (const descarte of pintado.descartes) {
    const renglon = document.createElement('li')
    renglon.textContent = `${descarte.reloj} · arete ${descarte.arete}: ${descarte.motivo}`
    descartes.append(renglon)
  }
  panelCableDescartes.replaceChildren(descartes)

  pintarLaComparacion(pintado)
  estado.ultimoPanelDelCable = pintado
}

/** El bloque de comparación: el mismo animal por el cable y por la cámara. */
function pintarLaComparacion(pintado: PanelDelCablePintado): void {
  const comparacion = pintado.comparacion
  panelCableArete.textContent = comparacion.arete ?? 'Ninguno en la báscula'
  panelCableVerdad.textContent =
    comparacion.verdadKilos === null ? '—' : `${comparacion.verdadKilos} kg`
  panelCableMedido.textContent =
    comparacion.cable === null ? 'el cable todavía no lo da' : `${comparacion.cable.kilos} kg`
  panelCableObservado.textContent =
    comparacion.camara === null ? 'la cámara todavía no lo lee' : `${comparacion.camara.kilos} kg`
  panelCableComparacionNota.textContent = comparacion.nota
}

/** Abre o cierra el panel del cable, y recuerda cómo estaba. */
function abrirPanelDelCable(abierto: boolean): void {
  estado.panelDelCableAbierto = abierto
  panelCable.hidden = !abierto
  panelCableBotonera.hidden = abierto
  panelCableAbrir.setAttribute('aria-expanded', abierto ? 'true' : 'false')
  /** Se olvida lo pintado para que al abrir se rehaga completo. */
  estado.ultimoPanelDelCable = null
  if (abierto) {
    /** El cable de este día y este estilo se arma solo al abrir, no al cargar. */
    if (estado.trazaDelCable === null) {
      rearmarTrazaDelCable()
    }
    pintarElPanelDelCable()
  }
}

/**
 * Rearma la traza del cable con el estilo elegido.
 *
 * Los bytes de un día con 100 animales son unas diez mil tramas; armarlas tarda
 * lo que tarda leerlas, así que se arma una vez por día y estilo y no en cada
 * cuadro. Cambiar de estilo sí vuelve a armarla.
 *
 * Se arma **cuando alguien abre el panel**, no al cargar el día: un rancho de mil
 * cabezas no debe pagar ese trabajo si nadie va a mirar el cable.
 */
function rearmarTrazaDelCable(): void {
  const jornada = estado.jornada
  if (jornada === null) {
    estado.trazaDelCable = null
    return
  }
  estado.trazaDelCable = construirTrazaDelCable(jornada, estado.estiloDelCable)
  estado.ultimoPanelDelCable = null
  panelCableEstilo.value = estado.estiloDelCable
}

function pintarAnimal(texto: string, dudoso: boolean): void {
  const { jornada, reloj } = estado
  if (jornada === null || reloj === null) {
    return
  }

  const enBascula = vacasEnBascula(jornada, reloj.ms)
  const turno = animalEnTurno(jornada, reloj.ms)
  const vaca = enBascula[0] ?? turno
  /** Cuántas vacas siguen esperando en el corral en este instante. */
  const esperando = jornada.vacas.filter(
    (otra) => otra.subeEn === null || otra.subeEn > reloj.ms,
  ).length

  if (vaca === null || vaca === undefined) {
    areteTexto.textContent = 'Ninguna'
    marcadoTexto.textContent = texto
    verdadTexto.textContent = '—'
    faseTexto.textContent = 'Báscula vacía'
    notaTexto.textContent = 'Ya pasaron todas las vacas del día.'
    /** Sin animal en la báscula, la placa de la manga no inventa un arete. */
    estado.camaras?.placa.pintarArete(null)
    camaraMangaArete.textContent = describirArete(null)
    camaraCorralNota.textContent = describirCorral(esperando, enBascula.length)
    return
  }

  const resumen = estado.corrida?.animales.get(vaca.id)
  const animal = resumen === undefined || estado.corrida === null
    ? null
    : estadoEnDia(resumen, jornada.dia)

  const arete = vaca.arete ?? animal?.arete ?? null
  areteTexto.textContent = arete ?? 'Sin arete todavía'
  marcadoTexto.textContent = dudoso ? `${texto} (tapado)` : texto
  verdadTexto.textContent = `${Number(vaca.kilos).toFixed(3)} kg`
  const marca = marcaEn(jornada, reloj.ms)
  faseTexto.textContent = marca === null ? '—' : (FASE_EN_PALABRAS[marca.fase] ?? marca.fase)

  /**
   * La placa de la manga lleva el arete de la verdad. Se vuelve a pintar solo
   * cuando cambia el animal: dibujar el mapa de letras en cada cuadro sería
   * trabajo tirado.
   */
  if (arete !== estado.areteEnLaPlaca) {
    estado.areteEnLaPlaca = arete
    estado.camaras?.placa.pintarArete(arete)
    camaraMangaArete.textContent = describirArete(arete)
  }
  camaraCorralNota.textContent = describirCorral(esperando, enBascula.length)

  const partes: string[] = []
  if (enBascula.length > 1) {
    partes.push('Hay dos animales encima de la plataforma: el indicador suma los dos pesos.')
  }
  if (vaca.consumidoPor !== null) {
    partes.push('Este animal se fue con otro; su peso entró en el número del anterior.')
  }
  if (vaca.fallas.includes('lodo')) {
    partes.push('El lodo tapa la pantalla en unos cuadros: el lector no puede leerlos.')
  }
  if (vaca.fallas.includes('sin-asentar')) {
    partes.push('Se movió y se fue sin que el número se asentara.')
  }
  if (vaca.fallas.includes('no-regresa-a-cero')) {
    partes.push('La báscula trae un residuo del animal anterior: el número no es su peso solo.')
  }
  if (animal !== null && animal.raza !== null) {
    partes.push(`${animal.categoria}, ${nombreDeRaza(animal.raza)}.`)
  }
  notaTexto.textContent = partes.join(' ')
}

/** Arma la escena de la jornada del día, con sus recursos y su calidad (R-68, R-73). */
async function armarJornada(dia: number): Promise<void> {
  const corrida = estado.corrida
  if (corrida === null) {
    return
  }
  mostrarAviso('')

  const recursos = await listarRecursosDelServidor()
  const elegidos = elegirRecursosDeJornada(recursos, estado.calidad)

  /**
   * Las texturas y el modelo se piden en paralelo: cada uno tarda lo suyo y la
   * escena espera a los dos. Lo que falle se queda en `null` y la escena lo
   * dibuja de color plano; no se rompe nada.
   *
   * La calidad manda sobre lo que se descarga: en «baja» no se piden el HDRI del
   * cielo (1.37 MB) ni el modelo animado de la vaca (`Cow.fbx`, ~1 MB) porque
   * después se tirarían (R-73).
   */
  const { texturas, modelo: modeloAnimado } = await cargarRecursosDeLaJornada(
    recursos,
    estado.calidad,
  )

  const ajustes = ajustesDeCalidad(estado.calidad)
  const banco = construirBancoDeVacas(
    modeloAnimado === null ? null : modeloAnimado.modelo,
    ajustes.vacasAnimadas,
  )

  const jornada = construirJornada(corrida, dia, { estilo: estado.estilo })

  /** Se libera lo del día anterior antes de armar lo nuevo. */
  estado.texturas?.liberar()
  estado.bancoVacas?.liberar()

  const escena = construirEscenaJornada(jornada.mundo, {
    maximoVacas: jornada.vacas.length + 8,
    calidad: estado.calidad,
    texturas: texturas.texturas,
    cielo: texturas.cielo,
    avisosDeRecursos: elegidos.avisos,
    ...(banco === null ? {} : { bancoDeVacas: banco }),
  })

  estado.jornada = jornada
  estado.escena = escena
  estado.refrescarSombras()
  estado.reloj = new RelojDeJornada(jornada, {
    reproduciendo: true,
    velocidad: estado.reloj?.indiceDeVelocidad ?? 0,
  })
  estado.ultimoTexto = ''
  estado.ultimoDudoso = false
  estado.fotoDelInstante = null
  estado.dia = dia
  estado.texturas = texturas
  estado.bancoVacas = banco

  /**
   * Las cámaras de campo (R-69) se arman con la escena del día. Se libera lo
   * anterior antes de crear lo nuevo: cada jornada trae sus propios render targets
   * y dejarlos vivos llenaría la GPU al cambiar de día.
   */
  estado.camaras?.liberar()
  estado.camaras = construirCamarasDeCampo(escena.escena, { mundo: jornada.mundo })
  estado.calibracion = null
  estado.lectura = null
  estado.cuadros = ventanaDeCuadrosVacia()
  estado.ultimoCuadro = new Map()
  estado.areteEnLaPlaca = null
  calibracionDelCelular()
  pintarLector(null)
  camaraMangaNota.textContent = NOTA_DE_LA_MANGA

  /**
   * El cable del día (R-70). Se arma cuando alguien abre el panel y no al cargar
   * el día, porque un rancho de mil cabezas no debe pagar ese trabajo si nadie
   * va a mirar el cable. Si el panel ya está abierto, se arma de una vez: el
   * panel tiene que enseñar el día nuevo, no el que se acaba de cerrar.
   */
  estado.trazaDelCable = null
  estado.ultimoPanelDelCable = null
  if (estado.panelDelCableAbierto) {
    rearmarTrazaDelCable()
  }

  /** Primero se encuadra la cámara a ras de suelo y después se le da el blanco. */
  estado.camara.aspect = contenedor.clientWidth / Math.max(1, contenedor.clientHeight)
  estado.camara.updateProjectionMatrix()
  escena.encuadrar(estado.camara)

  estado.controles?.dispose()
  estado.controles =
    estado.renderer === null ? null : new OrbitControls(estado.camara, estado.renderer.domElement)
  if (estado.controles !== null) {
    /** A ras de suelo: la cámara no baja del piso ni sube a vista de pájaro. */
    estado.controles.enableDamping = true
    estado.controles.dampingFactor = 0.08
    estado.controles.minPolarAngle = Math.PI * 0.18
    estado.controles.maxPolarAngle = Math.PI * 0.495
    estado.controles.minDistance = 1.2
    estado.controles.maxDistance = 34
    estado.controles.target.set(jornada.mundo.bascula.x, 0.9, jornada.mundo.bascula.z)
    estado.controles.update()
  }

  const resumen = corrida.escenario
  descripcion.textContent =
    `${fechaEnPalabras(jornada.fecha)} · ${String(jornada.vacas.length)} vacas en la manga · ` +
    `${resumen.cabezas} cabezas en el rancho · calidad ${estado.calidad}`

  if (jornada.vacas.length === 0) {
    mostrarAviso(
      'Este día no tiene pesajes en la verdad, así que la manga está vacía. Elige otro día de pesaje.',
    )
  } else if (escena.avisosDeRecursos.length > 0) {
    /**
     * Lo que faltó se dice tal cual y con la instrucción para arreglarlo. La
     * vista ya está funcionando con figuras simples: el aviso no la rompe.
     */
    mostrarAviso(escena.avisosDeRecursos.join(' '))
  }

  seleccionarDiaEnLaRuta(jornada.dia)
  pintarCuadro()
}

/** La ruta guarda el día y la calidad elegidos, para que recargar abra lo mismo. */
function seleccionarDiaEnLaRuta(dia: number): void {
  if (estado.corridaId === null) {
    return
  }
  const ruta = rutaDeJornada(estado.corridaId, dia, estado.calidad)
  if (window.location.hash !== ruta) {
    history.replaceState(null, '', ruta)
  }
}

function llenarDias(dias: readonly DiaConPesaje[]): void {
  selectorDia.replaceChildren()
  for (const dia of dias) {
    const opcion = document.createElement('option')
    opcion.value = String(dia.dia)
    opcion.textContent = `${fechaEnPalabras(dia.fecha)} · ${String(dia.pesajes)} pesajes`
    selectorDia.appendChild(opcion)
  }
}

/** El selector de estilos del cable (R-70): los tres de R-54. */
function llenarEstilosDelCable(): void {
  panelCableEstilo.replaceChildren()
  for (const entrada of ESTILOS_EN_EL_PANEL) {
    const opcion = document.createElement('option')
    opcion.value = entrada.estilo
    opcion.textContent = entrada.nombre
    panelCableEstilo.appendChild(opcion)
  }
  panelCableEstilo.value = estado.estiloDelCable
}

function llenarVelocidades(): void {
  selectorVelocidad.replaceChildren()
  for (let i = 0; i < VELOCIDADES_DE_JORNADA.length; i += 1) {
    const opcion = document.createElement('option')
    opcion.value = String(i)
    opcion.textContent = `x${String(VELOCIDADES_DE_JORNADA[i] ?? 1)}`
    selectorVelocidad.appendChild(opcion)
  }
  selectorVelocidad.value = '0'
}

/** Las tres calidades del dibujo (R-73), con su nombre en lenguaje del rancho. */
function llenarCalidades(): void {
  selectorCalidad.replaceChildren()
  for (const calidad of CALIDADES) {
    const opcion = document.createElement('option')
    opcion.value = calidad
    opcion.textContent = NOMBRES_DE_CALIDAD[calidad]
    selectorCalidad.appendChild(opcion)
  }
  selectorCalidad.value = estado.calidad
}

function conectarEventos(): void {
  cerrarAviso.addEventListener('click', () => mostrarAviso(''))

  /**
   * El panel del cable se abre y se cierra (R-70). Al cerrarlo se deja el último
   * estado guardado y se rehace al volver a abrir, para no pintar un DOM viejo
   * con un reloj que ya avanzó.
   */
  panelCableAbrir.addEventListener('click', () => abrirPanelDelCable(true))
  panelCableCerrar.addEventListener('click', () => abrirPanelDelCable(false))

  panelCableEstilo.addEventListener('change', () => {
    const elegido = panelCableEstilo.value
    const entrada = ESTILOS_EN_EL_PANEL.find((candidata) => candidata.estilo === elegido)
    if (entrada === undefined) {
      return
    }
    estado.estiloDelCable = entrada.estilo
    rearmarTrazaDelCable()
    pintarElPanelDelCable()
  })

  botonReproducir.addEventListener('click', () => {
    estado.reloj?.alternar()
    pintarCuadro()
  })

  botonSiguiente.addEventListener('click', () => {
    estado.reloj?.saltarAlSiguienteAnimal()
    reiniciarLaVentanaDeCuadros()
    pintarCuadro()
  })

  botonPrincipio.addEventListener('click', () => {
    estado.reloj?.saltarA(estado.jornada?.inicioMs ?? 0)
    reiniciarLaVentanaDeCuadros()
    pintarCuadro()
  })

  selectorVelocidad.addEventListener('change', () => {
    estado.reloj?.ponerVelocidad(Number(selectorVelocidad.value))
    pintarCuadro()
  })

  selectorDia.addEventListener('change', () => {
    void armarJornada(Number(selectorDia.value))
  })

  /**
   * Cambiar de calidad con el dibujo andando (R-73).
   *
   * Las sombras y el pixel ratio sí se pueden cambiar en caliente; el suavizado
   * de bordes no, porque el renderer se crea con él. Cuando la calidad pedida
   * cambia eso, la vista se vuelve a armar: es más simple que mantener dos
   * renderers vivos y en la práctica solo pasa al bajar a «baja».
   */
  selectorCalidad.addEventListener('change', () => {
    const plan = planDeCambioDeCalidad({
      corridaId: estado.corridaId,
      dia: estado.dia,
      calidadActual: estado.calidad,
      calidadPedida: selectorCalidad.value,
    })
    estado.calidad = plan.calidad
    aplicarCalidadAlRenderer(estado.renderer)
    /**
     * Los pasos se ejecutan en el orden que trae el plan: la ruta **antes** de
     * recargar, para que al volver la página abra con la calidad nueva (R-73).
     */
    for (const paso of plan.pasos) {
      if (paso.tipo === 'ruta') {
        if (window.location.hash !== paso.ruta) {
          history.replaceState(null, '', paso.ruta)
        }
        continue
      }
      if (paso.tipo === 'rearmar') {
        void armarJornada(estado.dia)
        continue
      }
      window.location.reload()
      return
    }
  })

  barra.addEventListener('input', () => {
    const jornada = estado.jornada
    if (jornada === null) {
      return
    }
    const avance = Number(barra.value) / 1000
    estado.reloj?.saltarA(jornada.inicioMs + jornada.duracionMs * avance)
    reiniciarLaVentanaDeCuadros()
    pintarCuadro()
  })

  window.addEventListener('resize', () => {
    estado.camara.aspect = contenedor.clientWidth / Math.max(1, contenedor.clientHeight)
    estado.camara.updateProjectionMatrix()
    estado.renderer?.setSize(contenedor.clientWidth, contenedor.clientHeight)
  })

  window.addEventListener('keydown', (evento) => {
    /**
     * `Escape` cierra el panel del cable, que es lo que espera quien lo abrió.
     * Va antes del filtro de campos: ni un `input` ni un `select` del panel
     * deben tragarse la tecla.
     */
    if (evento.code === 'Escape' && estado.panelDelCableAbierto) {
      evento.preventDefault()
      abrirPanelDelCable(false)
      return
    }
    if (
      evento.target instanceof HTMLInputElement ||
      evento.target instanceof HTMLSelectElement
    ) {
      return
    }
    if (evento.code === 'Space') {
      evento.preventDefault()
      estado.reloj?.alternar()
      pintarCuadro()
    }
    if (evento.code === 'ArrowRight') {
      estado.reloj?.saltarAlSiguienteAnimal()
      reiniciarLaVentanaDeCuadros()
      pintarCuadro()
    }
    if (evento.code === 'Home') {
      estado.reloj?.saltarA(estado.jornada?.inicioMs ?? 0)
      reiniciarLaVentanaDeCuadros()
      pintarCuadro()
    }
  })

  /** Un toque en una vaca dice de quién es el peso que se está viendo. */
  const raycaster = new Raycaster()
  const puntero = new Vector2()
  contenedor.addEventListener('pointerdown', (evento) => {
    const escena = estado.escena
    const renderer = estado.renderer
    const jornada = estado.jornada
    if (escena === null || renderer === null || jornada === null) {
      return
    }
    const rect = renderer.domElement.getBoundingClientRect()
    puntero.x = ((evento.clientX - rect.left) / rect.width) * 2 - 1
    puntero.y = -((evento.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(puntero, estado.camara)
    const id = vacaBajoElPuntero(escena, raycaster)
    if (id === null) {
      return
    }
    const suya = jornada.vacas.find((otra) => otra.id === id)
    if (suya === undefined) {
      return
    }
    areteTexto.textContent = suya.arete ?? 'Sin arete todavía'
  })
}

/** El ciclo de dibujo: avanza el reloj con el tiempo real y pinta la escena. */
let anterior = 0
function ciclo(ahora: number): void {
  const delta = anterior === 0 ? 0 : Math.min(250, ahora - anterior)
  anterior = ahora

  const reloj = estado.reloj
  if (reloj !== null && reloj.reproduciendo) {
    reloj.avanzar(delta)
    pintarCuadro()
  }

  const { escena, renderer } = estado
  if (escena !== null && renderer !== null) {
    estado.controles?.update()
    renderer.render(escena.escena, estado.camara)
    /** Las cámaras de campo dibujan a su ritmo y el celular alimenta al lector. */
    tomarCuadros()
  }
  requestAnimationFrame(ciclo)
}

/**
 * Arranca la pantalla de la jornada.
 *
 * La ruta dice qué corrida y qué día abrir; si no dice nada, se abre la primera
 * corrida completa y su primer día de pesaje.
 */
export async function iniciarJornada(ruta: RutaDeLaVista): Promise<void> {
  requerir<HTMLElement>('#pantalla-jornada').hidden = false
  /** La calidad de la ruta manda; si no pide ninguna, se usa la de omisión. */
  estado.calidad = leerCalidad(ruta.calidad)
  llenarVelocidades()
  llenarCalidades()
  llenarEstilosDelCable()
  conectarEventos()

  estado.renderer = crearRenderer()
  if (estado.renderer === null) {
    mostrarAviso(
      'Este navegador no tiene WebGL, así que no se puede dibujar la manga. Los controles siguen abajo.',
    )
  } else {
    aplicarCalidadAlRenderer(estado.renderer)
  }

  try {
    const corridas = await listarCorridasDelServidor()
    const elegida =
      corridas.find((corrida) => corrida.id === ruta.corridaId && corrida.completa) ??
      corridas.find((corrida) => corrida.completa)
    if (elegida === undefined) {
      mostrarAviso(
        'No hay ninguna corrida con verdad. Corre npm run sim -- --escenario balancan-hoy y recarga la página.',
      )
      requestAnimationFrame(ciclo)
      return
    }

    estado.corridaId = elegida.id
    const cargada = await cargarCorrida(elegida.id)
    estado.corrida = cargada.corrida
    estado.dias = diasConPesaje(cargada.corrida)
    llenarDias(estado.dias)

    if (estado.dias.length === 0) {
      mostrarAviso('Esta corrida no tiene ningún día de pesaje en la verdad.')
      requestAnimationFrame(ciclo)
      return
    }

    const pedido = ruta.dia
    const elegido =
      pedido === null
        ? estado.dias[0]
        : estado.dias.find((dia) => dia.dia === pedido) ?? estado.dias[0]
    if (elegido !== undefined) {
      selectorDia.value = String(elegido.dia)
      await armarJornada(elegido.dia)
    }
  } catch (error) {
    mostrarAviso(
      `No se pudo abrir la jornada. Arranca la vista con npm run dev:sim y genera una corrida con npm run sim. ${
        error instanceof Error ? error.message : ''
      }`,
    )
  }

  requestAnimationFrame(ciclo)
}
