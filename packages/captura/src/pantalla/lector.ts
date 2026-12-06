import { type UnidadDePeso, normalizarAKilos } from '../kilos'
import { crearLecturaDePeso, type LecturaDePeso } from '../lectura'
import {
  esquinasDeCalibracion,
  parsearCalibracion,
  proporcionDeCelda,
  type CalibracionDePantalla,
  type EstiloDePantalla,
} from './calibracion'
import { aplicarMatriz, homografiaDeCuadradoA, muestrearBilineal, type Matriz3 } from './geometria'
import { parsearImagen, type ImagenEnGris } from './imagen'
import {
  SEGMENTOS,
  cajasDeCelda,
  glifoDePatron,
  patronDe,
  type CajaDeMuestra,
  type CajasDeCelda,
  type GlifoLeido,
  type Segmento,
} from './segmentos'
import { mediana, percentil, separarEnDosClases } from './umbral'

/**
 * El lector propio de pantallas de 7 segmentos (R-58).
 *
 * Recibe una foto en grises y la calibración de la pantalla —las cuatro
 * esquinas de la zona de los dígitos, cuántas posiciones tiene y si es LED o
 * LCD— y devuelve el número que cree ver, la confianza de cada posición y una
 * confianza total. Cuando todo está claro arma una `LecturaDePeso` con
 * `origen: 'pantalla'`, que es `observed` siempre
 * ([ADR-020](../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 *
 * Qué hace, en orden:
 *
 * 1. **Endereza** la región: con las cuatro esquinas arma la homografía y
 *    muestrea la foto en una rejilla recta, así el giro y la perspectiva del
 *    soporte dejan de importar.
 * 2. **Mide cada barra contra el panel de su propia posición**, no contra un
 *    número de gris fijo: lo que cuenta es el contraste local. Un reflejo del
 *    sol o poca luz corren los niveles de una parte de la pantalla y el
 *    contraste contra el panel de al lado no se mueve.
 * 3. **Decide el umbral de encendido con la propia imagen** (Otsu sobre esos
 *    contrastes): no hay un «128» elegido en un escritorio.
 * 4. **No adivina**: un patrón que no es de ningún glifo queda `desconocido`, y
 *    una barra que no está ni encendida ni apagada baja la confianza. Con una
 *    posición desconocida o una confianza baja no hay peso.
 *
 * La lectura por pantalla nunca se marca estable aquí: `estable: false` y la
 * calidad `observed`, que es lo que `crearLecturaDePeso` pone para una lectura
 * de pantalla. La estabilidad la decide el detector de la sesión (R-59).
 */

/** Cuántos píxeles mide de ancho una posición en la rejilla enderezada. */
const PIXELES_POR_CELDA = 200
/** Tope del alto de la rejilla, para una pantalla muy alargada. */
const ALTO_MAXIMO_DE_LA_REJILLA = 800

/**
 * El contraste mínimo, en niveles de gris, entre el panel y una barra encendida
 * para que la foto diga algo. Debajo de esto la pantalla está apagada, tapada o
 * tan quemada que no se distingue nada, y no se inventa un número.
 */
const CONTRASTE_MINIMO = 25

/**
 * Lo que se sabe del punto decimal de una posición: si está encendido y con
 * cuánta confianza. Se llama `PuntoLeido` para no confundirlo con el punto de
 * una coordenada.
 */
type PuntoLeido = { readonly encendido: boolean; readonly confianza: number }

/**
 * El punto decimal: su medida y su corte.
 *
 * El punto es un disco mucho más chico que una barra, así que **no** se compara
 * contra el umbral de las barras: su energía queda a media escala, y el
 * desenfoque de la lente la baja más. Se mide contra la escala que la propia
 * posición da:
 *
 * - **Fracción de la separación local** entre su segmento más apagado y el más
 *   encendido, cuando la posición muestra los dos. 0 es «apagado» y 1
 *   «encendido», y un punto limpio queda en 1.
 * - **Fracción del segmento más encendido** cuando la posición no tiene ningún
 *   segmento apagado: el `8`, el `9`, una sola posición llena. Ahí no hay
 *   escala inferior y el punto se compara contra lo que sí hay.
 *
 * En el laboratorio, este número vale 1.00 en una foto limpia, 0.9 con las
 * fallas moderadas todas juntas, 0.7 con desenfoque fuerte y 0.34 en el peor
 * caso. Apagado nunca pasa de 0.11. Es un supuesto del laboratorio, no una
 * medida de campo.
 */
const CORTE_DEL_PUNTO = 0.2
const MARGEN_DEL_PUNTO = 0.1

function leerPunto(relativo: number, confianzaDeLaPosicion: number): PuntoLeido {
  const encendido = relativo > CORTE_DEL_PUNTO
  const confianza = Math.max(0, Math.min(1, Math.abs(relativo - CORTE_DEL_PUNTO) / MARGEN_DEL_PUNTO))
  return { encendido, confianza: Math.min(confianza, confianzaDeLaPosicion) }
}

/** La confianza mínima con la que una lectura se puede entregar como peso. */
export const CONFIANZA_MINIMA_POR_OMISION = 0.6

export type ProblemaDeLecturaDePantalla =
  | 'sin-contraste'
  | 'estilo-al-reves'
  | 'sin-digitos'
  | 'digito-desconocido'
  | 'confianza-baja'
  | 'unidad-desconocida'
  | 'peso-no-anotable'

/** Lo que el lector creyó ver en una posición de la pantalla. */
export type LecturaDeDigito = {
  /** Posición contada desde la izquierda. */
  readonly indice: number
  readonly glifo: GlifoLeido
  /** Si esa posición muestra el punto decimal. */
  readonly punto: boolean
  /** Los segmentos que el lector vio encendidos. */
  readonly encendidos: readonly Segmento[]
  /** Qué tan segura está esta posición, de 0 a 1. */
  readonly confianza: number
}

export type ResultadoDeLecturaDePantalla = {
  /** El número tal como se ve: `"352.4"`, `"-12.75"`. */
  readonly texto: string
  /** Una entrada por posición, de izquierda a derecha. */
  readonly digitos: readonly LecturaDeDigito[]
  /** La confianza de la lectura completa: la de la posición menos segura. */
  readonly confianza: number
  /** El mínimo con el que se entrega un peso. */
  readonly umbralDeConfianza: number
  readonly problemas: readonly ProblemaDeLecturaDePantalla[]
  /** El peso, solo si no queda ningún problema que lo impida. */
  readonly peso: LecturaDePeso | null
}

export type OpcionesDeLectura = {
  /**
   * Cuándo se leyó el cuadro. Lo pone quien captura, no el reloj del lector:
   * `ocurridoEn` es cuándo pasó y no se inventa aquí.
   */
  readonly ocurridoEn: string
  /** Referencia opaca del aparato o de la cámara. Por omisión, `'pantalla'`. */
  readonly referenciaInstrumento?: string
  /** Confianza mínima para entregar un peso. Por omisión, 0.6. */
  readonly confianzaMinima?: number
  /** La unidad, si quien llama la conoce. Manda sobre la de la calibración. */
  readonly unidad?: UnidadDePeso
}

/** La rejilla enderezada de la zona de los dígitos. */
type Rejilla = {
  readonly ancho: number
  readonly alto: number
  readonly anchoDeCelda: number
  readonly grises: Float32Array
}

/**
 * Lo medido en una posición, en contraste contra el panel que la rodea.
 * Positivo es «esta barra se aparta del panel en el sentido que el estilo
 * enciende»: más clara en un LED, más oscura en un LCD.
 */
type MedidaDeCelda = {
  readonly segmentos: Readonly<Record<Segmento, number>>
  readonly punto: number
}

function rejillaDe(imagen: ImagenEnGris, matriz: Matriz3, digitos: number, altoDeCelda: number): Rejilla {
  const anchoDeCelda = PIXELES_POR_CELDA
  const ancho = digitos * anchoDeCelda
  const alto = Math.min(
    ALTO_MAXIMO_DE_LA_REJILLA,
    Math.max(24, Math.round(anchoDeCelda * altoDeCelda)),
  )
  const grises = new Float32Array(ancho * alto)

  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const u = (x + 0.5) / ancho
      const v = (y + 0.5) / alto
      /** La homografía completa, con su término de profundidad: sin él una foto en perspectiva se lee corrida. */
      grises[y * ancho + x] = muestrearBilineal(imagen, aplicarMatriz(matriz, { x: u, y: v }))
    }
  }

  return { ancho, alto, anchoDeCelda, grises }
}

/** Los grises de una caja de muestreo, en fracciones de la celda. */
function valoresDeCaja(rejilla: Rejilla, celda: number, caja: CajaDeMuestra): number[] {
  const inicio = celda * rejilla.anchoDeCelda
  const desdeX = Math.max(0, Math.floor(inicio + caja.x0 * rejilla.anchoDeCelda))
  const hastaX = Math.min(rejilla.ancho - 1, Math.ceil(inicio + caja.x1 * rejilla.anchoDeCelda))
  const desdeY = Math.max(0, Math.floor(caja.y0 * rejilla.alto))
  const hastaY = Math.min(rejilla.alto - 1, Math.ceil(caja.y1 * rejilla.alto))

  const valores: number[] = []
  for (let y = desdeY; y <= hastaY; y += 1) {
    const fila = y * rejilla.ancho
    for (let x = desdeX; x <= hastaX; x += 1) {
      valores.push(rejilla.grises[fila + x] ?? 0)
    }
  }
  return valores
}

/**
 * Los niveles del panel de una posición, en grises: su extremo oscuro y su
 * extremo claro.
 *
 * No se toman de una franja angosta porque el desenfoque de la lente derrama la
 * luz de las barras vecinas sobre la orilla, y la franja vive justo al lado del
 * cuerpo del dígito. Se toman de la **celda entera**: aunque un manchón de sol
 * aclare media pantalla, dentro de cada posición sigue habiendo panel sin
 * encender, y se mide contra él. Es una referencia local, así que un gradiente de
 * luz de un lado de la pantalla al otro no mueve el umbral de nadie.
 *
 * Los extremos son percentiles no muy extremos (5 % y 95 %) para que un píxel
 * quemado o una raya oscura no fijen el panel de toda una posición.
 */
function nivelesDelPanel(rejilla: Rejilla, celda: number): { readonly oscuro: number; readonly claro: number; readonly mediana: number } {
  const desdeX = Math.max(0, Math.floor(celda * rejilla.anchoDeCelda))
  const hastaX = Math.min(rejilla.ancho - 1, Math.ceil((celda + 1) * rejilla.anchoDeCelda) - 1)
  const desdeY = Math.max(0, Math.floor(0.04 * rejilla.alto))
  const hastaY = Math.min(rejilla.alto - 1, Math.ceil(0.96 * rejilla.alto) - 1)

  const valores: number[] = []
  for (let y = desdeY; y <= hastaY; y += 1) {
    const fila = y * rejilla.ancho
    for (let x = desdeX; x <= hastaX; x += 1) {
      valores.push(rejilla.grises[fila + x] ?? 0)
    }
  }

  return {
    oscuro: percentil(valores, 0.05) ?? 0,
    claro: percentil(valores, 0.95) ?? 0,
    mediana: mediana(valores) ?? 0,
  }
}

/**
 * El nivel del pico del punto decimal, en grises.
 *
 * El punto es un disco chico y el desenfoque de la lente lo derrama, así que se
 * toma su percentil extremo —el más claro en un LED, el más oscuro en un LCD—
 * en una ventana que cubre el disco con margen. Esa ventana vive en el hueco de
 * abajo a la derecha de la posición y no toca ninguna barra.
 */
function nivelDelPunto(rejilla: Rejilla, celda: number, caja: CajaDeMuestra, estilo: EstiloDePantalla): number {
  const valores = valoresDeCaja(rejilla, celda, caja)
  return percentil(valores, estilo === 'led' ? 0.85 : 0.15) ?? 0
}

function medirCeldas(
  rejilla: Rejilla,
  digitos: number,
  altoDeCelda: number,
  estilo: EstiloDePantalla,
): readonly MedidaDeCelda[] {
  const cajas: CajasDeCelda = cajasDeCelda(altoDeCelda)
  /**
   * En un LED la barra encendida es más clara que el panel; en un LCD, más
   * oscura. Si la calibración dice el estilo al revés, el signo invierte todo y
   * el contraste de las barras sale negativo: eso mismo delata el error.
   */
  const signo = estilo === 'led' ? 1 : -1
  const celdas: MedidaDeCelda[] = []

  for (let celda = 0; celda < digitos; celda += 1) {
    const { oscuro, claro } = nivelesDelPanel(rejilla, celda)
    /**
     * El panel es lo que el estilo apaga. El extremo claro en LED y el oscuro en
     * LCD es el que está pegado al panel; el otro es el de las barras.
     */
    const panel = estilo === 'led' ? oscuro : claro
    const contraste = (gris: number): number => signo * (gris - panel)

    const segmentos: Partial<Record<Segmento, number>> = {}
    for (const segmento of SEGMENTOS) {
      segmentos[segmento] = contraste(
        mediana(valoresDeCaja(rejilla, celda, cajas.segmentos[segmento])) ?? panel,
      )
    }

    celdas.push({
      segmentos: segmentos as Readonly<Record<Segmento, number>>,
      punto: signo * (nivelDelPunto(rejilla, celda, cajas.punto, estilo) - panel),
    })
  }

  return celdas
}

/**
 * La confianza de una barra: qué tanto se parece su nivel al que le tocaría.
 *
 * Se compara contra el nivel **esperado** de su lado —el encendido o el apagado
 * de la foto— y no solo contra el umbral. Esa diferencia es la que delata un
 * segmento que se está fundiendo: sigue cayendo del lado de «apagado» del
 * umbral, pero su nivel no es el de un segmento apagado sano, y su confianza
 * baja. Así un `8` con un segmento a media luz nunca sale como otro dígito con
 * confianza alta.
 *
 * La banda es un supuesto del laboratorio, no una medida de campo.
 */
const TOLERANCIA_DE_NIVEL = 0.16

function confianzaDe(medido: number, nivelEsperado: number, separacion: number): number {
  if (separacion <= 0) {
    return 0
  }
  const desvio = Math.abs(medido - nivelEsperado)
  return Math.max(0, Math.min(1, 1 - desvio / (TOLERANCIA_DE_NIVEL * separacion)))
}

/**
 * La histéresis de una barra, en fracción de la separación entre encendido y
 * apagado.
 *
 * Una barra solo cuenta como encendida si pasa el umbral **con holgura**; si se
 * queda pegada al umbral, cuenta como apagada. La asimetría es a propósito:
 *
 * - Una barra que sí enciende lo hace al nivel de encendido o cerca, así que
 *   siempre pasa la histéresis.
 * - El grano del sensor sobre una posición vacía, o el fantasma de un parpadeo,
 *   dejan la barra pegada al umbral; contarla como encendida convertiría una
 *   posición vacía en un patrón inventado, que es justo lo que no se quiere.
 *
 * Un segmento de verdad fundido a media luz también queda pegado al umbral, y
 * contarlo como apagado es lo correcto: el patrón que resulta no es ningún
 * dígito y la posición queda desconocida, nunca otro dígito creíble.
 */
const HISTERESIS = 0.15

function sinLectura(
  digitos: number,
  umbralDeConfianza: number,
  problemas: readonly ProblemaDeLecturaDePantalla[],
  glifo: GlifoLeido,
): ResultadoDeLecturaDePantalla {
  return {
    texto: '',
    digitos: Array.from({ length: digitos }, (_, indice) => ({
      indice,
      glifo,
      punto: false,
      encendidos: [] as Segmento[],
      confianza: 0,
    })),
    confianza: 0,
    umbralDeConfianza,
    problemas,
    peso: null,
  }
}

function textoDeCeldas(celdas: readonly LecturaDeDigito[]): string {
  return celdas
    .map((celda) => {
      if (celda.glifo === 'vacio' || celda.glifo === 'desconocido') {
        return ''
      }
      const signo = celda.glifo === 'menos' ? '-' : celda.glifo
      return `${signo}${celda.punto ? '.' : ''}`
    })
    .join('')
}

/**
 * Lee la pantalla de un indicador a partir de una foto en grises y su
 * calibración.
 *
 * No usa el reloj ni el azar: la misma imagen y la misma calibración dan la
 * misma lectura.
 */
export function leerPantalla(
  imagen: ImagenEnGris,
  calibracion: CalibracionDePantalla,
  opciones: OpcionesDeLectura,
): ResultadoDeLecturaDePantalla {
  const foto = parsearImagen(imagen)
  const calibrada = parsearCalibracion(calibracion)
  const digitos = calibrada.digitos
  const umbralDeConfianza = opciones.confianzaMinima ?? CONFIANZA_MINIMA_POR_OMISION
  const estilo: EstiloDePantalla = calibrada.estilo

  const esquinas = esquinasDeCalibracion(calibrada)
  const altoDeCelda = proporcionDeCelda(esquinas, digitos)
  const matriz = homografiaDeCuadradoA(esquinas)
  const rejilla = rejillaDe(foto, matriz, digitos, altoDeCelda)
  const medidas = medirCeldas(rejilla, digitos, altoDeCelda, estilo)

  /**
   * El umbral de las barras sale de la propia foto: se juntan los contrastes de
   * todas las barras y de todos los paneles, y se buscan los dos grupos. El panel
   * entra como contraste cero para que una pantalla toda encendida (`888888`) no
   * se quede sin el grupo de abajo. El punto decimal no entra: es mucho más
   * chico que una barra y su nivel no pertenece a ninguno de los dos grupos.
   */
  const separacion = separarEnDosClases([
    ...medidas.flatMap((medida) => SEGMENTOS.map((segmento) => medida.segmentos[segmento])),
    ...medidas.map(() => 0),
  ])

  /** Sin dos grupos que de verdad se distingan, la foto no dice qué está encendido. */
  if (separacion === null || separacion.separacion < CONTRASTE_MINIMO) {
    return sinLectura(digitos, umbralDeConfianza, ['sin-contraste'], 'vacio')
  }

  const medido = separacion

  /**
   * Las barras encendidas tienen que apartarse del panel en el sentido del
   * estilo. Si el grupo «encendido» quedó negativo, la calibración dice un
   * estilo que la foto no tiene: el lector no voltea la imagen para adivinar.
   */
  if (medido.alto <= 0) {
    return sinLectura(digitos, umbralDeConfianza, ['estilo-al-reves'], 'desconocido')
  }

  /**
   * El panel de una posición es lo que ocupa la mayor parte de su área, y su
   * **mediana** lo delata sin depender de nada más. Con el estilo bien declarado
   * el panel es el extremo que el estilo apaga: el oscuro en un LED y el claro en
   * un LCD. Si la mediana queda más cerca del extremo contrario, la calibración
   * declara un estilo que la foto no tiene y el lector no la voltea para
   * adivinar.
   */
  const panelAlReves = medidas.some((_, indice) => {
    const { oscuro, claro, mediana: medianaDelPanel } = nivelesDelPanel(rejilla, indice)
    return estilo === 'led'
      ? Math.abs(medianaDelPanel - claro) < Math.abs(medianaDelPanel - oscuro)
      : Math.abs(medianaDelPanel - oscuro) < Math.abs(medianaDelPanel - claro)
  })

  if (panelAlReves) {
    return sinLectura(digitos, umbralDeConfianza, ['estilo-al-reves'], 'desconocido')
  }

  const umbral = (medido.bajo + medido.alto) / 2

  const celdas: LecturaDeDigito[] = medidas.map((medida, indice) => {
    const encendidos: Segmento[] = []
    let confianzaMinima = 1

    /**
     * Las barras se comparan **contra los niveles de la foto**, no contra el
     * mínimo de su propia posición: si se usara el mínimo local, un segmento
     * fundido se volvería el nivel de «apagado» de su posición y saldría con
     * confianza alta, convirtiendo un `8` en un `0` creíble. Es justo el error
     * que no se puede permitir.
     */
    for (const segmento of SEGMENTOS) {
      const contraste = medida.segmentos[segmento]
      /** La histéresis: encendida solo si pasa el umbral con holgura. */
      const encendido = contraste > umbral + HISTERESIS * medido.separacion
      if (encendido) {
        encendidos.push(segmento)
      }
      confianzaMinima = Math.min(
        confianzaMinima,
        confianzaDe(contraste, encendido ? medido.alto : medido.bajo, medido.separacion),
      )
    }

    /**
     * El punto se mide en la escala de su propia posición: 0 es su segmento
     * apagado y 1 el encendido. El punto es un disco chico y su nivel queda a
     * media escala; compararlo contra el umbral de las barras lo daría siempre
     * apagado.
     */
    const puntoRelativo = (medida.punto - medido.bajo) / Math.max(1e-9, medido.alto - medido.bajo)
    const punto = leerPunto(puntoRelativo, confianzaMinima)
    const puntoEncendido = punto.encendido
    confianzaMinima = Math.min(confianzaMinima, punto.confianza)

    const glifo = glifoDePatron(patronDe(encendidos))

    /**
     * Un punto que no acompaña a ningún dígito no es lo que muestra un
     * indicador de peso: la posición queda desconocida en vez de adivinar.
     */
    const sinGlifo = glifo === 'vacio' && puntoEncendido

    return {
      indice,
      glifo: sinGlifo ? 'desconocido' : glifo,
      punto: puntoEncendido && !sinGlifo,
      encendidos,
      confianza: glifo === 'desconocido' || sinGlifo ? 0 : confianzaMinima,
    }
  })

  /**
   * Las posiciones vacías solo valen a la izquierda, como en un indicador que
   * alinea a la derecha. Una posición vacía en medio de un número sería un
   * dígito que se perdió: se marca desconocida en vez de entregar un número más
   * corto, que se leería como un peso de verdad.
   */
  const primeraConContenido = celdas.findIndex((celda) => celda.glifo !== 'vacio')
  const posiciones = celdas.map((celda, indice) =>
    celda.glifo === 'vacio' && primeraConContenido >= 0 && indice > primeraConContenido
      ? { ...celda, glifo: 'desconocido' as GlifoLeido, confianza: 0 }
      : celda,
  )

  const texto = textoDeCeldas(posiciones)
  const conContenido = posiciones.filter((celda) => celda.glifo !== 'vacio')
  const confianza =
    conContenido.length === 0 ? 0 : Math.min(...conContenido.map((celda) => celda.confianza))

  const problemas: ProblemaDeLecturaDePantalla[] = []
  if (posiciones.every((celda) => celda.glifo === 'vacio')) {
    problemas.push('sin-digitos')
  }
  if (posiciones.some((celda) => celda.glifo === 'desconocido')) {
    problemas.push('digito-desconocido')
  }
  if (confianza < umbralDeConfianza) {
    problemas.push('confianza-baja')
  }

  const unidad = opciones.unidad ?? calibrada.unidad
  if (unidad === undefined) {
    problemas.push('unidad-desconocida')
  }

  if (problemas.length === 0 && unidad !== undefined) {
    const kilos = normalizarAKilos(texto, unidad)
    if (!kilos.ok) {
      problemas.push('peso-no-anotable')
    } else {
      return {
        texto,
        digitos: posiciones,
        confianza,
        umbralDeConfianza,
        problemas,
        peso: crearLecturaDePeso({
          kilos: kilos.kilos,
          unidadOriginal: unidad,
          magnitudOriginal: texto,
          ocurridoEn: opciones.ocurridoEn,
          estable: false,
          tipoDePeso: null,
          referenciaInstrumento: opciones.referenciaInstrumento ?? 'pantalla',
          origen: 'pantalla',
        }),
      }
    }
  }

  return { texto, digitos: posiciones, confianza, umbralDeConfianza, problemas, peso: null }
}
