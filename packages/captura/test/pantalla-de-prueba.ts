/**
 * Un dibujante de pantallas de 7 segmentos para las pruebas del lector (R-58).
 *
 * Las pruebas del paquete no pueden importar `apps/simulador` (INC-013), así que
 * este ayudante arma sus propias fotos: dibuja los siete segmentos y el punto
 * de cada posición con las mismas proporciones que el lector espera, en LED o
 * en LCD, con algo de grano y, si se pide, un segmento fundido. El emulador de
 * verdad (R-57) se usa en `apps/simulador`, en su propia prueba.
 *
 * Es pequeño a propósito: no simula cámara, reflejos ni desenfoque; solo lo que
 * hace falta para decir qué segmento está encendido.
 */

import type { CalibracionDePantalla, ImagenEnGris, Punto } from '../src/pantalla/index'
import { cajasDeCelda, segmentosDeGlifo, type GlifoLeido, type Segmento } from '../src/pantalla/segmentos'
import type { Cuadrilatero } from '../src/pantalla/geometria'

const ANCHO_DE_LA_FOTO = 640
const ALTO_DE_LA_FOTO = 400

/** La forma de una posición en el dibujante: 1.5 veces más alta que ancha. */
export const ALTO_DE_CELDA_DE_PRUEBA = 1.5

export type EstiloDePrueba = 'led' | 'lcd'

export type OpcionesDeDibujo = {
  /** Lo que muestra la pantalla, con el mismo formato que un indicador: `"352.4"`, `"-12.75"`. */
  readonly texto: string
  /** Cuántas posiciones tiene la pantalla dibujada. Por omisión, 6. */
  readonly digitos?: number
  readonly estilo?: EstiloDePrueba
  /** Nivel de gris del panel. */
  readonly panel?: number
  /** Nivel de gris de un segmento encendido. */
  readonly encendido?: number
  /** Nivel de gris de un segmento apagado (la sombra que deja ver el aparato). */
  readonly apagado?: number
  /** Grano del sensor: amplitud en niveles de gris. */
  readonly ruido?: number
  /** Un segmento que ya no enciende como debía: `0` sano, `1` fundido del todo. */
  readonly fundido?: { readonly celda: number; readonly pieza: Segmento | 'punto'; readonly intensidad: number }
}

/** El gris de cada estilo: LED enciende claro sobre oscuro, LCD lo contrario. */
const ESTILOS: Readonly<Record<EstiloDePrueba, { readonly panel: number; readonly encendido: number; readonly apagado: number }>> = {
  led: { panel: 14, encendido: 225, apagado: 32 },
  lcd: { panel: 232, encendido: 34, apagado: 208 },
}

/** Un texto de pantalla repartido en posiciones alineadas a la derecha. */
export function celdasDelTexto(texto: string, digitos: number): { glifo: GlifoLeido; punto: boolean }[] {
  const celdas: { glifo: GlifoLeido; punto: boolean }[] = []
  for (const caracter of texto) {
    if (caracter === '-') {
      celdas.push({ glifo: 'menos', punto: false })
    } else if (caracter === '.') {
      const ultima = celdas[celdas.length - 1]
      if (ultima === undefined) {
        throw new RangeError(`«${texto}» empieza con un punto`)
      }
      ultima.punto = true
    } else {
      celdas.push({ glifo: caracter as GlifoLeido, punto: false })
    }
  }
  if (celdas.length > digitos) {
    throw new RangeError(`«${texto}» ocupa más de ${digitos} posiciones`)
  }
  const vacias = Array.from({ length: digitos - celdas.length }, () => ({
    glifo: 'vacio' as GlifoLeido,
    punto: false,
  }))
  return [...vacias, ...celdas]
}

/** Las cuatro esquinas de la región de los dígitos en la foto de prueba, de frente. */
export function esquinasDePrueba(digitos: number): Cuadrilatero {
  const margen = 40
  /** Una posición es 1.5 veces más alta que ancha; se encoge hasta que la región quepa. */
  const anchoPorLoAncho = (ANCHO_DE_LA_FOTO - margen * 2) / digitos
  const anchoPorLoAlto = (ALTO_DE_LA_FOTO - margen * 2) / ALTO_DE_CELDA_DE_PRUEBA
  const anchoDeCelda = Math.min(anchoPorLoAncho, anchoPorLoAlto)
  const alto = anchoDeCelda * ALTO_DE_CELDA_DE_PRUEBA
  const ancho = anchoDeCelda * digitos
  const x0 = (ANCHO_DE_LA_FOTO - ancho) / 2
  const y0 = (ALTO_DE_LA_FOTO - alto) / 2
  const x1 = x0 + ancho
  const y1 = y0 + alto
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ]
}

/** Una calibración que corresponde a la foto de prueba. */
export function calibracionDePrueba(
  digitos: number,
  estilo: EstiloDePrueba = 'led',
): CalibracionDePantalla {
  return {
    nombre: 'pantalla de prueba',
    esquinas: esquinasDePrueba(digitos) as unknown as CalibracionDePantalla['esquinas'],
    digitos,
    estilo,
    unidad: 'kg',
  }
}

/** Un patrón de grano determinista: la misma semilla da siempre el mismo ruido. */
function grano(x: number, y: number): number {
  let valor = Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b)
  valor = Math.imul(valor ^ (valor >>> 15), 0x2545f491)
  return ((valor ^ (valor >>> 13)) >>> 0) / 4294967296
}

/**
 * Una barra se dibuja con la caja que el lector muestrea, un poco más grande:
 * así la caja queda adentro del segmento y la prueba no se contesta sola.
 */
const ENGORDE = 1.3

function cajaDibujada(caja: { x0: number; y0: number; x1: number; y1: number }): typeof caja {
  const centroX = (caja.x0 + caja.x1) / 2
  const centroY = (caja.y0 + caja.y1) / 2
  const medioX = (caja.x1 - caja.x0) / 2
  const medioY = (caja.y1 - caja.y0) / 2
  return {
    x0: centroX - medioX * ENGORDE,
    y0: centroY - medioY * ENGORDE,
    x1: centroX + medioX * ENGORDE,
    y1: centroY + medioY * ENGORDE,
  }
}

function barraDeSegmento(
  celda: number,
  segmento: Segmento,
  anchoDeCelda: number,
  altoDeCelda: number,
  origen: Punto,
): readonly Punto[] {
  const cajas = cajasDeCelda(altoDeCelda / anchoDeCelda)
  const caja = cajaDibujada(cajas.segmentos[segmento])
  const x0 = origen.x + celda * anchoDeCelda + caja.x0 * anchoDeCelda
  const x1 = origen.x + celda * anchoDeCelda + caja.x1 * anchoDeCelda
  const y0 = origen.y + caja.y0 * altoDeCelda
  const y1 = origen.y + caja.y1 * altoDeCelda
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ]
}

/**
 * El punto decimal se dibuja como un disco que llena su caja envolvente, igual
 * que en un indicador de verdad: la energía sobre la caja es la que el lector
 * mide y no depende del desenfoque.
 */
function cajaDelPunto(
  celda: number,
  anchoDeCelda: number,
  altoDeCelda: number,
  origen: Punto,
): readonly Punto[] {
  const cajas = cajasDeCelda(altoDeCelda / anchoDeCelda)
  const caja = cajas.punto
  const centroX = origen.x + celda * anchoDeCelda + ((caja.x0 + caja.x1) / 2) * anchoDeCelda
  const centroY = origen.y + ((caja.y0 + caja.y1) / 2) * altoDeCelda
  const radio = (((caja.x1 - caja.x0) / 2) * anchoDeCelda + ((caja.y1 - caja.y0) / 2) * altoDeCelda) / 2
  const lados = 32
  return Array.from({ length: lados }, (_, indice) => {
    const angulo = (indice / lados) * Math.PI * 2
    return { x: centroX + Math.cos(angulo) * radio, y: centroY + Math.sin(angulo) * radio }
  })
}

function dentro(punto: Punto, poligono: readonly Punto[]): boolean {
  let adentro = false
  let anterior = poligono.length - 1
  for (let indice = 0; indice < poligono.length; indice += 1) {
    const actual = poligono[indice]
    const previo = poligono[anterior]
    anterior = indice
    if (actual === undefined || previo === undefined) {
      continue
    }
    const cruza = actual.y > punto.y !== previo.y > punto.y
    if (cruza && punto.x < actual.x + ((punto.y - actual.y) * (previo.x - actual.x)) / (previo.y - actual.y)) {
      adentro = !adentro
    }
  }
  return adentro
}

/**
 * Dibuja una pantalla y devuelve la foto en grises y la calibración que le
 * corresponde.
 */
export function dibujarPantalla(opciones: OpcionesDeDibujo): {
  readonly imagen: ImagenEnGris
  readonly calibracion: CalibracionDePantalla
} {
  const digitos = opciones.digitos ?? 6
  const estilo = opciones.estilo ?? 'led'
  const paleta = ESTILOS[estilo]
  const panel = opciones.panel ?? paleta.panel
  const encendido = opciones.encendido ?? paleta.encendido
  const apagado = opciones.apagado ?? paleta.apagado
  const ruido = opciones.ruido ?? 0

  const esquinas = esquinasDePrueba(digitos)
  const origen = esquinas[0] as Punto
  const anchoDeCelda = ((esquinas[1] as Punto).x - origen.x) / digitos
  const altoDeCelda = (esquinas[3] as Punto).y - origen.y

  const celdas = celdasDelTexto(opciones.texto, digitos)
  const pixeles = new Uint8Array(ANCHO_DE_LA_FOTO * ALTO_DE_LA_FOTO)

  for (let indice = 0; indice < pixeles.length; indice += 1) {
    pixeles[indice] = panel
  }

  const pintar = (poligono: readonly Punto[], nivel: number): void => {
    const xs = poligono.map((punto) => punto.x)
    const ys = poligono.map((punto) => punto.y)
    const x0 = Math.max(0, Math.floor(Math.min(...xs)))
    const x1 = Math.min(ANCHO_DE_LA_FOTO - 1, Math.ceil(Math.max(...xs)))
    const y0 = Math.max(0, Math.floor(Math.min(...ys)))
    const y1 = Math.min(ALTO_DE_LA_FOTO - 1, Math.ceil(Math.max(...ys)))
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (dentro({ x: x + 0.5, y: y + 0.5 }, poligono)) {
          pixeles[y * ANCHO_DE_LA_FOTO + x] = nivel
        }
      }
    }
  }

  celdas.forEach((celda, indiceDeCelda) => {
    for (const segmento of SEGMENTOS_DIBUJABLES) {
      const fundido =
        opciones.fundido !== undefined &&
        opciones.fundido.celda === indiceDeCelda &&
        opciones.fundido.pieza === segmento
      const nivelEncendido = fundido
        ? Math.round(apagado + (encendido - apagado) * (1 - (opciones.fundido?.intensidad ?? 0)))
        : encendido
      const enciende = segmentosDeGlifo(celda.glifo).includes(segmento)
      pintar(
        barraDeSegmento(indiceDeCelda, segmento, anchoDeCelda, altoDeCelda, origen),
        enciende ? nivelEncendido : apagado,
      )
    }

    const fundidoElPunto =
      opciones.fundido !== undefined &&
      opciones.fundido.celda === indiceDeCelda &&
      opciones.fundido.pieza === 'punto'
    const nivelDelPunto = fundidoElPunto
      ? Math.round(apagado + (encendido - apagado) * (1 - (opciones.fundido?.intensidad ?? 0)))
      : encendido
    pintar(
      cajaDelPunto(indiceDeCelda, anchoDeCelda, altoDeCelda, origen),
      celda.punto ? nivelDelPunto : apagado,
    )
  })

  if (ruido > 0) {
    for (let y = 0; y < ALTO_DE_LA_FOTO; y += 1) {
      for (let x = 0; x < ANCHO_DE_LA_FOTO; x += 1) {
        const indice = y * ANCHO_DE_LA_FOTO + x
        const desvio = (grano(x, y) * 2 - 1) * ruido
        pixeles[indice] = Math.min(255, Math.max(0, Math.round((pixeles[indice] ?? 0) + desvio)))
      }
    }
  }

  return {
    imagen: { ancho: ANCHO_DE_LA_FOTO, alto: ALTO_DE_LA_FOTO, pixeles },
    calibracion: calibracionDePrueba(digitos, estilo),
  }
}

const SEGMENTOS_DIBUJABLES: readonly Segmento[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
