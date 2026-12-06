import {
  CONFIANZA_MINIMA_POR_OMISION,
  cuadroDeResultado,
  detectarPesosEstables,
  esquinasDeCalibracion,
  esConvexo,
  leerPantalla,
  validarCalibracion,
  type CalibracionDePantalla,
  type CasoRaroDeSesion,
  type Cuadrilatero,
  type CuadroDePantalla,
  type EstiloDePantalla,
  type ImagenEnGris,
  type LecturaDePeso,
  type PesoEstable,
  type ProblemaDeLecturaDePantalla,
  type Punto,
  type UnidadDePeso,
} from '@rancho/captura'

/**
 * Cámaras virtuales que alimentan al lector real (R-69).
 *
 * La vista de la jornada (R-68) dibuja un día de pesaje a ras de suelo. Este
 * archivo es la parte que se prueba sin navegador: las tres cámaras que vería el
 * rancho, cómo se pasa un cuadro RGBA a grises, cómo se saca la calibración del
 * indicador proyectando sus esquinas y qué tanto se cree lo que leyó el lector
 * de `packages/captura` (R-58). Ver
 * [INC-014](../../../../../docs/product/increments/INC-014-modo-jornada.md) y
 * [ADR-022](../../../../../docs/architecture/adr/ADR-022-modo-jornada.md).
 *
 * La regla que se respeta aquí: **una cámara no es la verdad**. Lo que entra al
 * lector son los pixeles que vería la cámara del celular —la foto del indicador
 * del emulador de pantalla de R-57, que es lo que estaría en campo—, y lo que se
 * muestra es lo que el lector dijo. Si el lector no está seguro, se dice que no
 * está seguro; nunca se pone el peso de `verdad.jsonl` como si la cámara lo
 * hubiera leído.
 *
 * Este archivo no importa `three`, ni el DOM, ni nada de WebGL: recibe matrices y
 * pixeles y devuelve números. Las cámaras de Three.js y sus render targets viven
 * en `camaras-escena.ts`; el dibujo, en `vista/jornada-mando.ts`.
 */

/** Un punto en el espacio de la escena, en metros. */
export type Vec3 = {
  readonly x: number
  readonly y: number
  readonly z: number
}

/**
 * Una matriz 4×4 en orden de columnas, como `Matrix4.elements` de Three.js: el
 * elemento del renglón `r` y la columna `c` está en `c * 4 + r`.
 */
export type Matriz4 = readonly number[]

/** Las cuatro esquinas de una superficie plana, en el orden de su textura. */
export type Cuadrilatero3 = readonly [Vec3, Vec3, Vec3, Vec3]

/** Un cuadro RGBA, como el que devuelve un render target de WebGL. */
export type CuadroRGBA = {
  readonly ancho: number
  readonly alto: number
  /** Cuatro bytes por píxel: rojo, verde, azul y alfa. */
  readonly pixeles: Uint8Array | Uint8ClampedArray
  /**
   * De dónde viene la primera fila del arreglo. `'abajo'` es lo que devuelve
   * `readRenderTargetPixels` de WebGL —la fila cero es la de abajo del cuadro— y
   * `'arriba'` es lo que devuelve un `ImageData` de canvas. Por omisión `'abajo'`,
   * que es de donde vienen los cuadros de estas cámaras.
   */
  readonly origenDeFilas?: 'abajo' | 'arriba'
}

const LARGO_DE_MATRIZ_4 = 16
const CANALES = 4
const LARGO_MAXIMO_DE_LADO = 4096

/**
 * Los pesos de la luminancia: los del estándar de video, no un promedio simple.
 *
 * El verde pesa más porque así lo ve el ojo, y así un segmento rojo de LED
 * conserva su contraste contra el panel. Un promedio de los tres canales bajaría
 * el rojo encendido a un tercio de su nivel y el lector perdería el encendido.
 */
const PESO_ROJO = 0.2126
const PESO_VERDE = 0.7152
const PESO_AZUL = 0.0722

export type NombreDeCamara = 'celular' | 'manga' | 'corral'

/** Una cámara de campo: qué mira, con qué resolución y a qué ritmo. */
export type EspecificacionDeCamara = {
  readonly nombre: NombreDeCamara
  readonly titulo: string
  readonly descripcion: string
  /** Ancho del cuadro que dibuja, en píxeles. */
  readonly ancho: number
  /** Alto del cuadro que dibuja, en píxeles. */
  readonly alto: number
  /** Cuántos cuadros por segundo dibuja. */
  readonly cuadrosPorSegundo: number
}

/**
 * Las tres cámaras de la jornada, cada una con su resolución y su ritmo.
 *
 * El celular dibuja poco y despacio porque su cuadro no se ve: se lee. La manga y
 * el corral dibujan más grande y más seguido porque sí se ven. Las resoluciones y
 * los ritmos son supuestos del laboratorio, no medidas de un equipo de campo.
 */
export const CAMARAS_DE_CAMPO: readonly EspecificacionDeCamara[] = Object.freeze([
  Object.freeze({
    nombre: 'celular' as const,
    titulo: 'Celular frente al indicador',
    descripcion:
      'El celular en su soporte, mirando la pantalla de la báscula. Su cuadro es el que lee el lector.',
    ancho: 320,
    alto: 135,
    cuadrosPorSegundo: 4,
  }),
  Object.freeze({
    nombre: 'manga' as const,
    titulo: 'Cámara de la manga',
    descripcion:
      'Arriba de la manga, apuntando al arete del animal. Lo que muestra es el arete de la verdad; su lectura por cámara queda para otro incremento.',
    ancho: 320,
    alto: 180,
    cuadrosPorSegundo: 8,
  }),
  Object.freeze({
    nombre: 'corral' as const,
    titulo: 'Cámara del corral',
    descripcion: 'Mira la espera: cuántas vacas hay y cuántas van pasando.',
    ancho: 320,
    alto: 180,
    cuadrosPorSegundo: 5,
  }),
])

/** La especificación de una cámara de campo por su nombre. */
export function especificacionDeCamara(nombre: NombreDeCamara): EspecificacionDeCamara {
  const encontrada = CAMARAS_DE_CAMPO.find((camara) => camara.nombre === nombre)
  if (encontrada === undefined) {
    throw new RangeError(`No hay una cámara de campo llamada «${nombre}».`)
  }
  return encontrada
}

/** Cada cuántos milisegundos le toca un cuadro a una cámara. */
export function intervaloDeCuadroDeCamara(camara: EspecificacionDeCamara): number {
  if (!Number.isFinite(camara.cuadrosPorSegundo) || camara.cuadrosPorSegundo <= 0) {
    throw new RangeError(
      `«${camara.nombre}» tiene que dibujar más de cero cuadros por segundo; trae ${String(camara.cuadrosPorSegundo)}.`,
    )
  }
  return 1000 / camara.cuadrosPorSegundo
}

/**
 * Si a una cámara le toca tomar cuadro en este instante.
 *
 * El primer cuadro siempre toca. Después, cuando pasó el intervalo. No lee el
 * reloj: quien llama pasa los milisegundos reales, así se prueba sin
 * temporizadores.
 */
export function tocaTomarCuadro(
  ultimoCuadroMs: number | null,
  ahoraMs: number,
  intervaloMs: number,
): boolean {
  if (!Number.isFinite(intervaloMs) || intervaloMs <= 0) {
    throw new RangeError(
      `El intervalo entre cuadros tiene que ser positivo; recibí ${String(intervaloMs)}.`,
    )
  }
  if (!Number.isFinite(ahoraMs)) {
    return false
  }
  if (ultimoCuadroMs === null || !Number.isFinite(ultimoCuadroMs)) {
    return true
  }
  return ahoraMs - ultimoCuadroMs >= intervaloMs
}

function validarLado(nombre: string, valor: number): number {
  if (!Number.isInteger(valor) || valor < 1) {
    throw new RangeError(
      `«${nombre}» tiene que ser un entero mayor o igual a 1; recibí ${String(valor)}.`,
    )
  }
  if (valor > LARGO_MAXIMO_DE_LADO) {
    throw new RangeError(`«${nombre}» no puede pasar de ${LARGO_MAXIMO_DE_LADO}; recibí ${String(valor)}.`)
  }
  return valor
}

/**
 * Pasa un cuadro RGBA a la imagen en grises que come el lector de R-58.
 *
 * Usa la luminancia del estándar de video y descarta el alfa: la cámara ve luz,
 * no transparencia.
 *
 * Cuando el cuadro viene de WebGL la fila cero es la de **abajo** del cuadro y se
 * voltea para que la imagen en grises tenga su primera fila arriba, como la foto
 * del emulador de pantalla (R-57). La vuelta no es cosmética: sin ella el lector
 * recibe la pantalla de cabeza y la calibración —que va en píxeles de arriba
 * abajo— cae al revés.
 */
export function grisesDeRGBA(cuadro: CuadroRGBA): ImagenEnGris {
  const ancho = validarLado('ancho', cuadro.ancho)
  const alto = validarLado('alto', cuadro.alto)
  const necesarios = ancho * alto * CANALES
  if (cuadro.pixeles.length !== necesarios) {
    throw new RangeError(
      `El cuadro de ${ancho}×${alto} necesita ${necesarios} bytes RGBA y trae ${cuadro.pixeles.length}.`,
    )
  }

  const deAbajo = (cuadro.origenDeFilas ?? 'abajo') === 'abajo'
  const grises = new Uint8Array(ancho * alto)
  for (let y = 0; y < alto; y += 1) {
    const filaOrigen = deAbajo ? alto - 1 - y : y
    const base = filaOrigen * ancho * CANALES
    const destino = y * ancho
    for (let x = 0; x < ancho; x += 1) {
      const pixel = base + x * CANALES
      const rojo = cuadro.pixeles[pixel] ?? 0
      const verde = cuadro.pixeles[pixel + 1] ?? 0
      const azul = cuadro.pixeles[pixel + 2] ?? 0
      const gris = PESO_ROJO * rojo + PESO_VERDE * verde + PESO_AZUL * azul
      grises[destino + x] = Math.min(255, Math.max(0, Math.round(gris)))
    }
  }

  return { ancho, alto, pixeles: grises }
}

/** El elemento del renglón `renglon` con el vector `(x, y, z, 1)`, sin dividir. */
function productoDeFila(matriz: Matriz4, renglon: number, punto: Vec3): number {
  const a = (columna: number): number => matriz[columna * 4 + renglon] ?? 0
  return a(0) * punto.x + a(1) * punto.y + a(2) * punto.z + a(3)
}

/**
 * El píxel del cuadro donde cae un punto de la escena, o `null` si queda detrás
 * de la cámara.
 *
 * La matriz es la de vista por proyección (lo que en Three.js es
 * `projectionMatrix × matrixWorldInverse`). El resultado va en píxeles contando
 * desde arriba a la izquierda —como la imagen en grises que lee el lector— y no
 * en coordenadas normalizadas, para que sirva tal cual como esquina de
 * calibración.
 */
export function proyectarEnLaFoto(
  matriz: Matriz4,
  punto: Vec3,
  ancho: number,
  alto: number,
): Punto | null {
  if (matriz.length !== LARGO_DE_MATRIZ_4) {
    throw new RangeError(
      `La matriz de la cámara tiene que ser 4×4: son ${LARGO_DE_MATRIZ_4} números, no ${String(matriz.length)}.`,
    )
  }
  const x = productoDeFila(matriz, 0, punto)
  const y = productoDeFila(matriz, 1, punto)
  const w = productoDeFila(matriz, 3, punto)
  /** Con la profundidad en cero o negativa el punto está detrás de la lente. */
  if (!Number.isFinite(w) || w <= 0) {
    return null
  }
  const ndcX = x / w
  const ndcY = y / w
  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
    return null
  }
  return {
    x: (ndcX * 0.5 + 0.5) * ancho,
    y: (1 - (ndcY * 0.5 + 0.5)) * alto,
  }
}

/**
 * El punto de una superficie plana dada por sus cuatro esquinas.
 *
 * `u` va de la esquina 0 a la 1 y `v` de la 0 a la 3, en el mismo sentido que la
 * textura del plano: `(0, 0)` es su esquina de arriba a la izquierda. En un
 * cuadrilátero plano esta interpolación es exacta, así que la calibración no se
 * desalinea de lo que la cámara dibuja.
 */
export function puntoEnElCuadrilatero(esquinas: Cuadrilatero3, u: number, v: number): Vec3 {
  const [arribaIzquierda, arribaDerecha, abajoDerecha, abajoIzquierda] = esquinas
  const mezclar = (a: number, b: number, c: number, d: number): number =>
    a * (1 - u) * (1 - v) + b * u * (1 - v) + c * u * v + d * (1 - u) * v
  return {
    x: mezclar(arribaIzquierda.x, arribaDerecha.x, abajoDerecha.x, abajoIzquierda.x),
    y: mezclar(arribaIzquierda.y, arribaDerecha.y, abajoDerecha.y, abajoIzquierda.y),
    z: mezclar(arribaIzquierda.z, arribaDerecha.z, abajoDerecha.z, abajoIzquierda.z),
  }
}

/**
 * Reordena cuatro puntos de una foto al orden que pide una calibración:
 * arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda.
 *
 * No se supone que la cámara esté derecha: los puntos se acomodan por su
 * posición en la foto. La esquina de arriba a la izquierda es la de menor suma
 * `x + y` y la de abajo a la derecha la de mayor; entre las otras dos, la de
 * arriba a la derecha es la de mayor `x − y`. Es lo mismo que hace una persona
 * al marcar las esquinas con el dedo, y aguanta un soporte torcido.
 */
export function ordenarEsquinasEnLaFoto(
  puntos: readonly [Punto, Punto, Punto, Punto],
): Cuadrilatero {
  const suma = (punto: Punto): number => punto.x + punto.y
  const diferencia = (punto: Punto): number => punto.x - punto.y
  const porSuma = [...puntos].sort((a, b) => suma(a) - suma(b))
  const arribaIzquierda = porSuma[0]
  const abajoDerecha = porSuma[3]
  const resto = porSuma.slice(1, 3)
  const arribaDerecha = resto.reduce((mejor, punto) =>
    diferencia(punto) > diferencia(mejor) ? punto : mejor,
  )
  const abajoIzquierda = resto[0] === arribaDerecha ? resto[1] : resto[0]
  if (arribaIzquierda === undefined || arribaDerecha === undefined || abajoDerecha === undefined || abajoIzquierda === undefined) {
    throw new RangeError('Hacen falta cuatro esquinas para calibrar la pantalla.')
  }
  return [arribaIzquierda, arribaDerecha, abajoDerecha, abajoIzquierda]
}

/** Una región de una foto, en fracciones de su ancho y de su alto, desde arriba. */
export type FraccionDeLaFoto = {
  readonly x: number
  readonly y: number
  readonly ancho: number
  readonly alto: number
}

export type OpcionesDeCalibracionDelCelular = {
  /** Las cuatro esquinas del panel del indicador en la escena, en el orden de su textura. */
  readonly esquinasDelPanel: Cuadrilatero3
  /** La matriz de vista por proyección de la cámara del celular. */
  readonly matrizVistaProyeccion: Matriz4
  readonly ancho: number
  readonly alto: number
  /**
   * Dónde está la zona de los dígitos dentro de la foto del panel, en fracciones
   * del panel. Sale de la misma disposición con la que el emulador de pantalla
   * (R-57) pinta la foto, así que la calibración y el dibujo no se desalinean.
   */
  readonly fraccionDeDigitos: FraccionDeLaFoto
  /** Cuántas posiciones tiene la pantalla. Por omisión 6, como el emulador. */
  readonly digitos?: number
  readonly estilo: EstiloDePantalla
  readonly unidad?: UnidadDePeso | undefined
  readonly nombre?: string | undefined
}

export type ProblemaDeCalibracionDelCelular =
  | 'esquina-detras-de-la-camara'
  | 'indicador-fuera-del-cuadro'
  | 'indicador-cruzado'
  | 'indicador-espejeado'
  | 'calibracion-invalida'

export type ResultadoDeCalibracionDelCelular =
  | {
      readonly ok: true
      readonly calibracion: CalibracionDePantalla
      /** Las esquinas de la zona de los dígitos, en píxeles del cuadro. */
      readonly esquinas: Cuadrilatero
    }
  | { readonly ok: false; readonly problemas: readonly ProblemaDeCalibracionDelCelular[] }

/**
 * La calibración de la pantalla vista por la cámara del celular.
 *
 * Es lo que en campo hace una persona una sola vez: marcar las cuatro esquinas de
 * la zona de los dígitos. Aquí no las marca nadie: se proyectan las esquinas del
 * panel del indicador con la cámara y de ahí sale la región de los dígitos. Por
 * eso la calibración sigue a la cámara: si alguien mueve el soporte, las esquinas
 * se mueven con él y la lectura sigue cayendo en su lugar.
 *
 * Cuando el indicador no cabe entero en el cuadro no se recorta ni se estira: se
 * devuelve el problema. Una calibración recortada leería un número más corto,
 * que sería un peso inventado.
 */
export function calibrarLaCamaraDelCelular(
  opciones: OpcionesDeCalibracionDelCelular,
): ResultadoDeCalibracionDelCelular {
  const ancho = validarLado('ancho', opciones.ancho)
  const alto = validarLado('alto', opciones.alto)
  const fraccion = opciones.fraccionDeDigitos

  const proyectar = (u: number, v: number): Punto | null => {
    const enLaEscena = puntoEnElCuadrilatero(opciones.esquinasDelPanel, u, v)
    return proyectarEnLaFoto(opciones.matrizVistaProyeccion, enLaEscena, ancho, alto)
  }

  /** Las esquinas del panel entero y las de la zona de los dígitos. */
  const panel = [proyectar(0, 0), proyectar(1, 0), proyectar(1, 1), proyectar(0, 1)] as const
  if (panel.some((esquina) => esquina === null)) {
    return { ok: false, problemas: ['esquina-detras-de-la-camara'] }
  }

  const zona = [
    proyectar(fraccion.x, fraccion.y),
    proyectar(fraccion.x + fraccion.ancho, fraccion.y),
    proyectar(fraccion.x + fraccion.ancho, fraccion.y + fraccion.alto),
    proyectar(fraccion.x, fraccion.y + fraccion.alto),
  ] as const
  if (zona.some((esquina) => esquina === null)) {
    return { ok: false, problemas: ['esquina-detras-de-la-camara'] }
  }

  const dentroDelCuadro = (punto: Punto): boolean =>
    punto.x >= 0 && punto.x <= ancho && punto.y >= 0 && punto.y <= alto
  if (
    panel.some((esquina) => esquina === null || !dentroDelCuadro(esquina)) ||
    zona.some((esquina) => esquina === null || !dentroDelCuadro(esquina))
  ) {
    return { ok: false, problemas: ['indicador-fuera-del-cuadro'] }
  }

  const esquinas = ordenarEsquinasEnLaFoto(zona as unknown as [Punto, Punto, Punto, Punto])

  /**
   * Un cuadrilátero que se cruza no encierra ninguna pantalla: enderezarlo daría
   * una imagen volteada y el lector leería otro número.
   */
  if (!esConvexo(esquinas)) {
    return { ok: false, problemas: ['indicador-cruzado'] }
  }

  /**
   * Si la cámara mira el panel por detrás, la textura sale espejeada: en la foto,
   * la esquina de arriba a la izquierda de la textura cae del lado derecho. Un
   * número espejeado no es un número, así que no se calibra ni se lee. Se detecta
   * antes de reordenar, porque el reordenamiento esconde el espejo.
   */
  const [panelArribaIzquierda, panelArribaDerecha, , panelAbajoIzquierda] = panel as unknown as [
    Punto,
    Punto,
    Punto,
    Punto,
  ]
  const anchoEnLaFoto = panelArribaDerecha.x - panelArribaIzquierda.x
  const altoEnLaFoto = panelAbajoIzquierda.y - panelArribaIzquierda.y
  const profundidadEnLaFoto = panelAbajoIzquierda.x - panelArribaIzquierda.x
  const alturaEnLaFoto = panelArribaDerecha.y - panelArribaIzquierda.y
  const areaDeLaTextura = anchoEnLaFoto * altoEnLaFoto - alturaEnLaFoto * profundidadEnLaFoto
  if (areaDeLaTextura <= 0) {
    return { ok: false, problemas: ['indicador-espejeado'] }
  }

  const calibracion: CalibracionDePantalla = {
    ...(opciones.nombre === undefined ? {} : { nombre: opciones.nombre }),
    esquinas: esquinas as unknown as CalibracionDePantalla['esquinas'],
    digitos: opciones.digitos ?? 6,
    estilo: opciones.estilo,
    ...(opciones.unidad === undefined ? {} : { unidad: opciones.unidad }),
  }

  if (!validarCalibracion(calibracion).ok) {
    return { ok: false, problemas: ['calibracion-invalida'] }
  }

  return { ok: true, esquinas, calibracion }
}

/** El sentido de giro de un cuadrilátero en la foto: 1 o −1. */
export function trazoDeEsquinas(esquinas: Cuadrilatero): number {
  let area = 0
  for (let indice = 0; indice < 4; indice += 1) {
    const a = esquinas[indice]
    const b = esquinas[(indice + 1) % 4]
    if (a === undefined || b === undefined) {
      return 0
    }
    area += a.x * b.y - b.x * a.y
  }
  return area >= 0 ? 1 : -1
}

/** El cuadrilátero de una calibración, para quien lo necesita sin validarla. */
export function esquinasDeLaCalibracion(calibracion: CalibracionDePantalla): Cuadrilatero {
  return esquinasDeCalibracion(calibracion)
}

/**
 * Lo que dijo el lector de una cámara sobre un cuadro.
 *
 * `segura` es lo que decide si el número se puede mostrar como número: cuando es
 * `false` hay algo que impide creerlo —una posición desconocida, poca confianza,
 * la pantalla tapada— y la vista lo dice, no lo adivina.
 */
export type LecturaDeLaCamara = {
  /** El número tal como lo vio el lector; `''` si no vio nada. */
  readonly texto: string
  readonly confianza: number
  readonly umbralDeConfianza: number
  readonly segura: boolean
  readonly problemas: readonly ProblemaDeLecturaDePantalla[]
  /** El peso anotable, solo cuando el lector lo entrega. */
  readonly peso: LecturaDePeso | null
  /** El cuadro ya normalizado para el detector de sesión de R-59. */
  readonly cuadro: CuadroDePantalla
}

export type OpcionesDeLecturaDeLaCamara = {
  /** Cuándo se tomó el cuadro. Lo dice quien captura, no el reloj del lector. */
  readonly ocurridoEn: string
  readonly confianzaMinima?: number
  readonly referenciaInstrumento?: string
}

/**
 * Pasa el cuadro de la cámara del celular por el lector real de R-58.
 *
 * Es la misma función que corre la app del rancho: no hay un lector de juguete
 * para el laboratorio. Si el lector no puede ni empezar —una calibración inválida
 * o una foto mal formada— la lectura sale insegura con el problema anotado, en
 * lugar de lanzar y tumbar la vista.
 */
export function leerElCuadroDeLaCamara(
  foto: ImagenEnGris,
  calibracion: CalibracionDePantalla,
  opciones: OpcionesDeLecturaDeLaCamara,
): LecturaDeLaCamara {
  const umbralDeConfianza = opciones.confianzaMinima ?? CONFIANZA_MINIMA_POR_OMISION

  try {
    const resultado = leerPantalla(foto, calibracion, {
      ocurridoEn: opciones.ocurridoEn,
      ...(opciones.confianzaMinima === undefined
        ? {}
        : { confianzaMinima: opciones.confianzaMinima }),
      ...(opciones.referenciaInstrumento === undefined
        ? {}
        : { referenciaInstrumento: opciones.referenciaInstrumento }),
    })

    return {
      texto: resultado.texto,
      confianza: resultado.confianza,
      umbralDeConfianza: resultado.umbralDeConfianza,
      segura: resultado.problemas.length === 0,
      problemas: resultado.problemas,
      peso: resultado.peso,
      cuadro: cuadroDeResultado(resultado, opciones.ocurridoEn),
    }
  } catch {
    /**
     * La calibración deja de servir cuando la cámara apunta a otro lado. No es una
     * lectura dudosa: es que no hay lectura, y se dice así.
     */
    return {
      texto: '',
      confianza: 0,
      umbralDeConfianza,
      segura: false,
      problemas: ['sin-digitos'],
      peso: null,
      cuadro: { ocurridoEn: opciones.ocurridoEn, texto: '', lectura: null, confianza: 0 },
    }
  }
}

/**
 * Cuántos cuadros de la cámara se guardan para el detector de R-59.
 *
 * El detector mira una ventana reciente, no la jornada entera: con el cuadro cada
 * 250 ms, 48 cuadros son 12 segundos, más que el tiempo que un animal está en la
 * plataforma.
 */
export const CUADROS_QUE_SE_GUARDAN = 48

/** Deja solo los últimos cuadros de la ventana. */
export function recortarCuadros(
  cuadros: readonly CuadroDePantalla[],
  maximo = CUADROS_QUE_SE_GUARDAN,
): readonly CuadroDePantalla[] {
  if (!Number.isInteger(maximo) || maximo < 1) {
    throw new RangeError(
      `La ventana de cuadros tiene que ser un entero de 1 o más; recibí ${String(maximo)}.`,
    )
  }
  return cuadros.length <= maximo ? cuadros : cuadros.slice(cuadros.length - maximo)
}

/**
 * Cuándo se tomó el último cuadro de una cámara.
 *
 * Se guardan los dos relojes porque dicen cosas distintas: `jornadaMs` es el
 * instante del rancho que se está viendo y `realMs` es el de la pantalla. El
 * primero decide si toca un cuadro nuevo; el segundo, si vale la pena volver a
 * leer la GPU en el mismo cuadro de pantalla.
 */
export type UltimoCuadroDeCamara = {
  readonly jornadaMs: number
  readonly realMs: number
}

/**
 * Si a una cámara le toca tomar cuadro en este instante de la jornada.
 *
 * Es `tocaTomarCuadro` con el reloj que importa: el de la jornada. Con el reloj
 * de la pared, a x20 la jornada avanza veinte veces más rápido que la ventana de
 * estabilidad del detector, y en pausa la cámara seguiría acumulando cuadros
 * congelados hasta que el detector creyera quieto un número que nunca lo estuvo.
 */
export function tocaDibujarCamara(
  ultimo: UltimoCuadroDeCamara | null,
  instanteDeLaJornadaMs: number,
  ahoraRealMs: number,
  intervaloMs: number,
): boolean {
  if (ultimo === null) {
    /** La primera vez siempre toca: sin un cuadro no hay nada que leer ni mostrar. */
    if (!Number.isFinite(intervaloMs) || intervaloMs <= 0) {
      throw new RangeError(
        `El intervalo entre cuadros tiene que ser positivo; recibí ${String(intervaloMs)}.`,
      )
    }
    return Number.isFinite(instanteDeLaJornadaMs)
  }
  if (!tocaTomarCuadro(ultimo.jornadaMs, instanteDeLaJornadaMs, intervaloMs)) {
    return false
  }
  /** El reloj de la jornada no avanzó —pausa— o ya se dibujó este mismo cuadro real. */
  if (instanteDeLaJornadaMs <= ultimo.jornadaMs) {
    return false
  }
  return !Number.isFinite(ahoraRealMs) || ahoraRealMs > ultimo.realMs
}

/** La ventana de cuadros que la cámara del celular ya leyó, con el instante de la
 * jornada del último.
 *
 * La ventana va en **tiempo de la jornada**, no en tiempo real. El detector de
 * R-59 mide su ventana de estabilidad de 2 s sobre los instantes de los cuadros:
 * si estos vinieran del reloj de la pared, a x10 la misma ventana de cuadros
 * cubriría otra cosa, y en pausa la cámara seguiría guardando cuadros congelados
 * hasta que el detector creyera quieto un número que nunca se quedó.
 */
export type VentanaDeCuadros = {
  readonly cuadros: readonly CuadroDePantalla[]
  /** Instante de la jornada, en milisegundos, del último cuadro guardado. */
  readonly instanteMs: number | null
}

/** La ventana vacía: como queda al abrir un día o al saltar en la línea de tiempo. */
export function ventanaDeCuadrosVacia(): VentanaDeCuadros {
  return { cuadros: [], instanteMs: null }
}

/**
 * Agrega el cuadro a la ventana, si es de un instante nuevo de la jornada.
 *
 * Un cuadro del mismo instante que el último, o de uno anterior, no entra: no es
 * una lectura nueva. En pausa el reloj no avanza, así que la cámara no tiene nada
 * nuevo que anotar. Al saltar hacia atrás se empieza de una ventana vacía —eso lo
 * decide quien salta—, porque mezclar cuadros de dos instantes distintos haría
 * que el detector viera junto lo que nunca estuvo junto.
 */
export function anotarCuadroEnLaVentana(
  ventana: VentanaDeCuadros,
  cuadro: CuadroDePantalla,
  instanteMs: number,
): VentanaDeCuadros {
  if (!Number.isFinite(instanteMs)) {
    return ventana
  }
  if (ventana.instanteMs !== null && instanteMs <= ventana.instanteMs) {
    return ventana
  }
  return { cuadros: recortarCuadros([...ventana.cuadros, cuadro]), instanteMs }
}

/** Gramos enteros de un texto decimal de kilos; `null` si no es un número. */
function gramosDeTexto(texto: string): number | null {
  const partes = /^(\d+)(?:\.(\d+))?$/.exec(texto.trim())
  if (partes === null) {
    return null
  }
  const enteros = Number(partes[1])
  const decimales = Number((partes[2] ?? '').padEnd(3, '0').slice(0, 3))
  if (!Number.isSafeInteger(enteros) || !Number.isSafeInteger(decimales)) {
    return null
  }
  return enteros * 1000 + decimales
}

/** Si el número que se está viendo cuenta como peso estable, según R-59. */
export type EstabilidadDeLaLectura = {
  readonly estable: boolean
  /** El peso estable que respalda la lectura actual, si lo hay. */
  readonly peso: PesoEstable | null
  /** Los casos raros que el detector marcó en la ventana. */
  readonly casos: readonly CasoRaroDeSesion[]
}

/**
 * Si el número que se está viendo cuenta como peso estable, según el detector de
 * R-59.
 *
 * El detector no se copia aquí: se le pasan los cuadros que leyó la cámara y él
 * dice cuáles se asentaron. La lectura cuenta como estable cuando el último peso
 * que el detector reconoció es el mismo número que se está viendo ahora. Si el
 * cuadro actual no se pudo leer con seguridad, no cuenta: una pantalla tapada no
 * confirma nada.
 */
export function estabilidadDeLaLectura(
  cuadros: readonly CuadroDePantalla[],
  lectura: Pick<LecturaDeLaCamara, 'texto' | 'segura'>,
): EstabilidadDeLaLectura {
  if (!lectura.segura || cuadros.length === 0) {
    return { estable: false, peso: null, casos: [] }
  }

  const ventana = recortarCuadros(cuadros)
  const { pesos, casos } = detectarPesosEstables(ventana)
  const ultimo = pesos[pesos.length - 1]
  if (ultimo === undefined) {
    return { estable: false, peso: null, casos }
  }

  const vistos = gramosDeTexto(lectura.texto)
  const fijados = gramosDeTexto(ultimo.kilos)
  const mismoNumero = vistos !== null && fijados !== null && vistos === fijados
  return mismoNumero ? { estable: true, peso: ultimo, casos } : { estable: false, peso: null, casos }
}
