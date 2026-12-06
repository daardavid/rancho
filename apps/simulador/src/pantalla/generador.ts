/**
 * Generador de la pantalla de un indicador de 7 segmentos (R-57).
 *
 * Arma la foto que un celular le tomaría a la pantalla de una báscula sin salida
 * de datos —el caso del IBN ARGON-600 que probablemente tiene Balancán— para
 * que el lector de R-58 se pruebe sin báscula conectada. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * La imagen se dibuja primero plana en el espacio de la escena y luego se le
 * aplica la cámara: un giro leve y una perspectiva leve, como un teléfono en un
 * soporte que nadie dejó perfectamente derecho. Por eso la verdad de la imagen
 * —las cuatro esquinas de la zona de los dígitos— sale de la misma homografía
 * que los pixeles: no es una caja escrita a mano que pueda desalinearse.
 *
 * Después vienen las fallas de luz: poca luz, reflejo del sol, desenfoque y
 * ruido del sensor. Todas son deterministas: el ruido sale de mezclar la semilla
 * con la posición del píxel. La misma semilla y el mismo texto dan la misma
 * imagen byte por byte.
 *
 * Esto es un emulador del **laboratorio**, no un modelo de una cámara. Las
 * intensidades son supuestos: 1 es «tan fuerte que casi no se puede leer», no un
 * valor medido en campo.
 */

import { fraccionDe, fraccionDeTexto, ruidoDePixel } from './azar.ts'
import {
  aplicarMatriz,
  cajaDePuntos,
  centroDePoligono,
  esquinasDeRectangulo,
  homografiaDeCuadradoA,
  invertirMatriz,
  puntoEnPoligono,
  type Matriz3,
  type Rectangulo,
} from './geometria.ts'
import { formasDeCelda, PIEZAS_DE_CELDA, SEGMENTOS_POR_GLIFO } from './segmentos.ts'
import { celdasAlineadas, DIGITOS_DE_PANTALLA, normalizarTexto } from './texto.ts'
import {
  type EstiloDePantalla,
  type FallasDePantalla,
  type FallasParciales,
  type ImagenEnGris,
  type Indicadores,
  type InstantaneaDePantalla,
  type PiezaDeCelda,
  type Punto,
} from './tipos.ts'

/** Ancho por omisión de una foto de la pantalla, en píxeles. */
export const ANCHO_POR_OMISION = 900
/** Alto por omisión de una foto de la pantalla, en píxeles. */
export const ALTO_POR_OMISION = 380

/** Cuántas muestras por lado se toman de cada píxel: suaviza las orillas de los segmentos. */
const SUBSAMPLES = 2

/** Lo que necesita `generarPantalla` para armar una foto. */
export type OpcionesDePantalla = {
  /** Lo que muestra el indicador: hasta 6 posiciones, un menos adelante y puntos decimales. */
  readonly texto: string
  /** El estilo de la pantalla. Por omisión, LED. */
  readonly estilo?: EstiloDePantalla
  /** Semilla del ruido y de la cámara. Por omisión, 0. */
  readonly semilla?: number
  /** Ancho de la foto en píxeles. Por omisión, 900. */
  readonly ancho?: number
  /** Alto de la foto en píxeles. Por omisión, 380. */
  readonly alto?: number
  /** Las fallas que se quieren provocar. Las que no vengan quedan en cero. */
  readonly fallas?: FallasParciales
  /** Las marcas de estable y tara. Por omisión, las dos apagadas. */
  readonly indicadores?: Partial<Indicadores>
}

/** Dónde quedó cada pieza de la pantalla, en píxeles de la escena. */
export type DisposicionDePantalla = {
  readonly ancho: number
  readonly alto: number
  /** La carcasa del indicador. */
  readonly caja: Rectangulo
  /** El panel oscuro o claro donde se ven los dígitos. */
  readonly panel: Rectangulo
  /** La zona de los seis dígitos: la región que la verdad reporta. */
  readonly digitos: Rectangulo
  /** Las seis celdas, de izquierda a derecha. */
  readonly celdas: readonly Rectangulo[]
  /** El grosor de un segmento, en píxeles. */
  readonly espesor: number
  /** La marca de estable, a la izquierda de los dígitos. */
  readonly marcaEstable: Rectangulo
  /** La marca de tara, a la izquierda de los dígitos. */
  readonly marcaTara: Rectangulo
}

/** Los colores en gris de un estilo: apagado y encendido de un segmento. */
type Paleta = {
  readonly fuera: number
  readonly caja: number
  readonly panel: number
  readonly apagado: number
  readonly encendido: number
}

const PALETAS: Readonly<Record<EstiloDePantalla, Paleta>> = {
  /** LED: carcasa oscura, fondo casi negro y segmentos rojos claros. */
  led: { fuera: 18, caja: 36, panel: 12, apagado: 24, encendido: 205 },
  /** LCD: carcasa clara, fondo verdoso claro y segmentos oscuros. */
  lcd: { fuera: 150, caja: 205, panel: 236, apagado: 214, encendido: 38 },
}

const CLASE_FUERA = 0
const CLASE_CAJA = 1
const CLASE_PANEL = 2
const CLASE_MARCAS = 3
/** Las clases de las piezas empiezan aquí: `10 + celda * 8 + índice de la pieza`. */
const CLASE_PRIMERA_PIEZA = 10

function claseDePieza(celda: number, indiceDePieza: number): number {
  return CLASE_PRIMERA_PIEZA + celda * PIEZAS_DE_CELDA.length + indiceDePieza
}

/** La posición de todo, calculada del tamaño de la foto para que escale sin deformarse. */
export function disposicionDePantalla(ancho: number, alto: number): DisposicionDePantalla {
  const corto = Math.min(ancho, alto)
  const margenCaja = Math.round(corto * 0.05)
  const caja: Rectangulo = {
    x: margenCaja,
    y: margenCaja,
    ancho: ancho - margenCaja * 2,
    alto: alto - margenCaja * 2,
  }

  const margenPanel = Math.round(Math.min(caja.ancho, caja.alto) * 0.04)
  const panel: Rectangulo = {
    x: caja.x + margenPanel,
    y: caja.y + margenPanel,
    ancho: caja.ancho - margenPanel * 2,
    alto: caja.alto - margenPanel * 2,
  }

  /** La franja de la izquierda queda para las marcas de estable y tara. */
  const anchoMarcas = panel.ancho * 0.13
  const anchoDigitos = panel.ancho * 0.81
  const paso = anchoDigitos / DIGITOS_DE_PANTALLA
  const anchoCelda = paso * 0.86
  const altoCelda = Math.min(panel.alto * 0.56, anchoCelda * 1.75)

  const digitos: Rectangulo = {
    x: panel.x + anchoMarcas,
    y: panel.y + (panel.alto - altoCelda) / 2,
    ancho: anchoDigitos,
    alto: altoCelda,
  }

  const celdas: Rectangulo[] = []
  for (let indice = 0; indice < DIGITOS_DE_PANTALLA; indice += 1) {
    celdas.push({
      x: digitos.x + indice * paso + (paso - anchoCelda) / 2,
      y: digitos.y,
      ancho: anchoCelda,
      alto: altoCelda,
    })
  }

  const ladoMarca = Math.max(6, Math.min(anchoMarcas * 0.34, altoCelda * 0.16))
  const xMarca = panel.x + anchoMarcas * 0.22

  return {
    ancho,
    alto,
    caja,
    panel,
    digitos,
    celdas,
    espesor: anchoCelda * 0.17,
    marcaEstable: {
      x: xMarca,
      y: digitos.y + altoCelda * 0.24,
      ancho: ladoMarca,
      alto: ladoMarca,
    },
    marcaTara: {
      x: xMarca,
      y: digitos.y + altoCelda * 0.6,
      ancho: ladoMarca,
      alto: ladoMarca,
    },
  }
}

function validarIntensidad(nombre: string, valor: number): number {
  if (!Number.isFinite(valor) || valor < 0 || valor > 1) {
    throw new RangeError(`La intensidad de «${nombre}» va de 0 a 1; recibí ${String(valor)}.`)
  }
  return valor
}

function validarEntero(nombre: string, valor: number, minimo: number): number {
  if (!Number.isInteger(valor) || valor < minimo) {
    throw new RangeError(
      `«${nombre}» tiene que ser un entero mayor o igual a ${minimo}; recibí ${String(valor)}.`,
    )
  }
  return valor
}

/** Como `validarEntero`, pero además rechaza un valor que pase de `maximo` en vez de ignorarlo. */
function validarEnteroEnRango(nombre: string, valor: number, minimo: number, maximo: number): number {
  validarEntero(nombre, valor, minimo)
  if (valor > maximo) {
    throw new RangeError(
      `«${nombre}» va de ${minimo} a ${maximo}; recibí ${String(valor)}.`,
    )
  }
  return valor
}

/**
 * Completa y valida las fallas: las que no vienen quedan en cero y una
 * intensidad fuera de `[0, 1]` se rechaza en vez de recortarse en silencio.
 */
export function normalizarFallas(parciales: FallasParciales = {}): FallasDePantalla {
  const fundido = parciales.segmentoFundido ?? null
  const parpadeo = parciales.parpadeo ?? null

  return {
    ruido: validarIntensidad('ruido', parciales.ruido ?? 0),
    desenfoque: validarIntensidad('desenfoque', parciales.desenfoque ?? 0),
    reflejo: validarIntensidad('reflejo', parciales.reflejo ?? 0),
    pocaLuz: validarIntensidad('pocaLuz', parciales.pocaLuz ?? 0),
    giro: validarIntensidad('giro', parciales.giro ?? 0),
    perspectiva: validarIntensidad('perspectiva', parciales.perspectiva ?? 0),
    segmentoFundido:
      fundido === null
        ? null
        : {
            digito: validarEnteroEnRango(
              'segmentoFundido.digito',
              fundido.digito,
              0,
              DIGITOS_DE_PANTALLA - 1,
            ),
            pieza: fundido.pieza,
            intensidad: validarIntensidad('segmentoFundido.intensidad', fundido.intensidad),
          },
    parpadeo:
      parpadeo === null
        ? null
        : {
            anterior: normalizarTexto(parpadeo.anterior),
            intensidad: validarIntensidad('parpadeo.intensidad', parpadeo.intensidad),
          },
  }
}

/**
 * La cámara: la homografía que lleva el cuadrado de la escena al cuadrilátero de
 * la foto, en coordenadas normalizadas: `(0, 0)` es la esquina de arriba a la
 * izquierda de la pantalla y `(1, 1)` la de abajo a la derecha.
 *
 * El giro llega a ±6° y la perspectiva acorta un lado hasta 6 %. El lado hacia el
 * que gira y el lado que se acorta los decide la semilla, para que dos semillas
 * no den la misma foto, pero la misma semilla siempre da lo mismo.
 */
export function matrizDeCamara(
  giro: number,
  perspectiva: number,
  semilla: number,
): Matriz3 {
  validarIntensidad('giro', giro)
  validarIntensidad('perspectiva', perspectiva)

  const signo = fraccionDeTexto(semilla, 'giro') < 0.5 ? -1 : 1
  const angulo = (signo * giro * 6 * Math.PI) / 180
  const coseno = Math.cos(angulo)
  const seno = Math.sin(angulo)
  const ladoAcortado = fraccionDeTexto(semilla, 'perspectiva') < 0.5 ? -1 : 1
  const keystone = perspectiva * 0.06 * ladoAcortado
  /** Se encoge un poco más de lo que deforma, para que la carcasa no se salga de la foto. */
  const escala = 1 - giro * 0.09 - perspectiva * 0.06

  const esquinas: readonly Punto[] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ]

  const destino = esquinas.map((esquina): Punto => {
    const centradoX = (esquina.x - 0.5) * escala
    const centradoY = (esquina.y - 0.5) * escala
    const rotadoX = centradoX * coseno - centradoY * seno
    const rotadoY = centradoX * seno + centradoY * coseno
    /** La perspectiva acorta un lado según la altura: un trapecio, no un rectángulo. */
    const factor = 1 + keystone * rotadoY * 2
    return { x: rotadoX * factor + 0.5, y: rotadoY + 0.5 }
  })

  const [arribaIzquierda, arribaDerecha, abajoDerecha, abajoIzquierda] = destino
  if (
    arribaIzquierda === undefined ||
    arribaDerecha === undefined ||
    abajoDerecha === undefined ||
    abajoIzquierda === undefined
  ) {
    throw new Error('La cámara no armó sus cuatro esquinas.')
  }

  return homografiaDeCuadradoA([arribaIzquierda, arribaDerecha, abajoDerecha, abajoIzquierda])
}

/** El nivel de encendido de una pieza, de 0 a 1, con el fundido y el parpadeo aplicados. */
function nivelDePieza(
  nivelEncendido: number,
  nivelDelAnterior: number,
  celda: number,
  pieza: PiezaDeCelda,
  fallas: FallasDePantalla,
): number {
  let nivel = nivelEncendido

  if (fallas.parpadeo !== null && nivelEncendido < nivelDelAnterior) {
    /** El número viejo todavía se ve a media luz: es el parpadeo que confunde a un lector. */
    nivel = Math.max(nivel, nivelDelAnterior * fallas.parpadeo.intensidad)
  }

  const fundido = fallas.segmentoFundido
  if (fundido !== null && fundido.digito === celda && fundido.pieza === pieza) {
    nivel *= 1 - fundido.intensidad
  }

  return nivel
}

/** Rellena un polígono con un número de clase, píxel por píxel, en la máscara. */
function rellenarPoligono(
  mascara: Uint8Array,
  anchoMascara: number,
  altoMascara: number,
  escala: number,
  puntos: readonly Punto[],
  clase: number,
): void {
  const caja = cajaDePuntos(puntos)
  const desdeX = Math.max(0, Math.floor(caja.x * escala))
  const hastaX = Math.min(anchoMascara - 1, Math.ceil((caja.x + caja.ancho) * escala))
  const desdeY = Math.max(0, Math.floor(caja.y * escala))
  const hastaY = Math.min(altoMascara - 1, Math.ceil((caja.y + caja.alto) * escala))

  for (let y = desdeY; y <= hastaY; y += 1) {
    const fila = y * anchoMascara
    const puntoY = (y + 0.5) / escala
    for (let x = desdeX; x <= hastaX; x += 1) {
      if (puntoEnPoligono({ x: (x + 0.5) / escala, y: puntoY }, puntos)) {
        mascara[fila + x] = clase
      }
    }
  }
}

function rellenarRectangulo(
  mascara: Uint8Array,
  anchoMascara: number,
  altoMascara: number,
  escala: number,
  rectangulo: Rectangulo,
  clase: number,
): void {
  rellenarPoligono(
    mascara,
    anchoMascara,
    altoMascara,
    escala,
    esquinasDeRectangulo(rectangulo),
    clase,
  )
}

/**
 * Dibuja la pantalla plana y devuelve el plano de grises que ve la cámara.
 *
 * Los segmentos apagados se dibujan también, con su gris de apagado: un
 * indicador de verdad deja ver la sombra de los siete segmentos aunque solo
 * algunos enciendan, y esa sombra es justo lo que un lector tiene que distinguir
 * del encendido.
 */
function dibujarPantalla(
  disposicion: DisposicionDePantalla,
  estilo: EstiloDePantalla,
  texto: string,
  fallas: FallasDePantalla,
  indicadores: Indicadores,
  camara: Matriz3,
): Float32Array {
  const { ancho, alto } = disposicion
  const paleta = PALETAS[estilo]
  const anchoMascara = ancho * SUBSAMPLES
  const altoMascara = alto * SUBSAMPLES
  const mascara = new Uint8Array(anchoMascara * altoMascara)

  const celdas = celdasAlineadas(texto)
  const anteriores =
    fallas.parpadeo === null
      ? null
      : celdasAlineadas(fallas.parpadeo.anterior).map((celda) => celda.glifo)

  const tabla = new Uint8Array(256)
  tabla[CLASE_FUERA] = paleta.fuera
  tabla[CLASE_CAJA] = paleta.caja
  tabla[CLASE_PANEL] = paleta.panel

  rellenarRectangulo(mascara, anchoMascara, altoMascara, SUBSAMPLES, disposicion.caja, CLASE_CAJA)
  rellenarRectangulo(
    mascara,
    anchoMascara,
    altoMascara,
    SUBSAMPLES,
    disposicion.panel,
    CLASE_PANEL,
  )

  const marcaEstableClase = CLASE_MARCAS
  rellenarRectangulo(
    mascara,
    anchoMascara,
    altoMascara,
    SUBSAMPLES,
    disposicion.marcaEstable,
    marcaEstableClase,
  )
  rellenarRectangulo(
    mascara,
    anchoMascara,
    altoMascara,
    SUBSAMPLES,
    disposicion.marcaTara,
    marcaEstableClase + 1,
  )
  tabla[marcaEstableClase] = indicadores.estable ? paleta.encendido : paleta.apagado
  tabla[marcaEstableClase + 1] = indicadores.tara ? paleta.encendido : paleta.apagado

  disposicion.celdas.forEach((rectangulo, celda) => {
    const contenido = celdas[celda]
    if (contenido === undefined) {
      return
    }
    const formas = formasDeCelda(rectangulo, disposicion.espesor)

    PIEZAS_DE_CELDA.forEach((pieza, indiceDePieza) => {
      const encendida = pieza === 'punto' ? contenido.punto : SEGMENTOS_POR_GLIFO[contenido.glifo].includes(pieza)
      const antes =
        pieza !== 'punto' &&
        anteriores !== null &&
        SEGMENTOS_POR_GLIFO[anteriores[celda] ?? 'vacio'].includes(pieza)

      const nivel = nivelDePieza(encendida ? 1 : 0, antes ? 1 : 0, celda, pieza, fallas)
      const clase = claseDePieza(celda, indiceDePieza)
      tabla[clase] = Math.round(paleta.apagado + (paleta.encendido - paleta.apagado) * nivel)

      const puntos = pieza === 'punto' ? formas.punto : formas.segmentos[pieza]
      rellenarPoligono(mascara, anchoMascara, altoMascara, SUBSAMPLES, puntos, clase)
    })
  })

  /** La cámara lleva cada muestra de la foto a un punto de la escena plana. */
  const inversa = invertirMatriz(camara)
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = inversa
  const hayCamara = fallas.giro > 0 || fallas.perspectiva > 0

  const grises = new Float32Array(ancho * alto)
  const muestras = SUBSAMPLES * SUBSAMPLES

  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      let suma = 0
      for (let sy = 0; sy < SUBSAMPLES; sy += 1) {
        for (let sx = 0; sx < SUBSAMPLES; sx += 1) {
          let mascaraX: number
          let mascaraY: number

          if (hayCamara) {
            const u = (x + (sx + 0.5) / SUBSAMPLES) / ancho
            const v = (y + (sy + 0.5) / SUBSAMPLES) / alto
            const w = m6 * u + m7 * v + m8
            const escenaX = (m0 * u + m1 * v + m2) / w
            const escenaY = (m3 * u + m4 * v + m5) / w
            mascaraX = Math.floor(escenaX * anchoMascara)
            mascaraY = Math.floor(escenaY * altoMascara)
          } else {
            mascaraX = x * SUBSAMPLES + sx
            mascaraY = y * SUBSAMPLES + sy
          }

          const dentro =
            mascaraX >= 0 && mascaraX < anchoMascara && mascaraY >= 0 && mascaraY < altoMascara
          const clase = dentro ? (mascara[mascaraY * anchoMascara + mascaraX] ?? CLASE_FUERA) : CLASE_FUERA
          suma += tabla[clase] ?? 0
        }
      }
      grises[y * ancho + x] = suma / muestras
    }
  }

  return grises
}

/** Aplica la luz de la escena: poca luz, el reflejo del sol y el desenfoque. */
function aplicarLuzYFallas(
  grises: Float32Array,
  ancho: number,
  alto: number,
  semilla: number,
  fallas: FallasDePantalla,
): Float32Array {
  let plano = grises

  if (fallas.pocaLuz > 0) {
    const factor = 1 - 0.78 * fallas.pocaLuz
    const atenuado = new Float32Array(plano.length)
    for (let indice = 0; indice < plano.length; indice += 1) {
      atenuado[indice] = (plano[indice] ?? 0) * factor
    }
    plano = atenuado
  }

  if (fallas.reflejo > 0) {
    const centro: Punto = {
      x: ancho * (0.22 + 0.56 * fraccionDe(semilla, 11, 0)),
      y: alto * (0.18 + 0.62 * fraccionDe(semilla, 13, 0)),
    }
    const radio = Math.max(1, (0.14 + 0.26 * fallas.reflejo) * Math.min(ancho, alto))
    const fuerza = 215 * fallas.reflejo
    const conReflejo = new Float32Array(plano.length)

    for (let y = 0; y < alto; y += 1) {
      const fila = y * ancho
      for (let x = 0; x < ancho; x += 1) {
        const dx = x - centro.x
        const dy = y - centro.y
        const distancia = Math.sqrt(dx * dx + dy * dy) / radio
        const caida = distancia >= 1 ? 0 : (1 - distancia * distancia) * (1 - distancia * distancia)
        conReflejo[fila + x] = (plano[fila + x] ?? 0) + fuerza * caida
      }
    }
    plano = conReflejo
  }

  if (fallas.desenfoque > 0) {
    const radio = Math.max(1, Math.round(fallas.desenfoque * 7))
    plano = desenfocar(plano, ancho, alto, radio)
    /** Dos pasadas de caja se parecen más a un desenfoque de lente que una sola. */
    plano = desenfocar(plano, ancho, alto, radio)
  }

  return plano
}

/** Aplica un desenfoque de caja, horizontal y vertical, al plano de grises. */
function desenfocar(
  entrada: Float32Array,
  ancho: number,
  alto: number,
  radio: number,
): Float32Array {
  const temporal = new Float32Array(entrada.length)
  const salida = new Float32Array(entrada.length)
  const ventana = radio * 2 + 1

  for (let y = 0; y < alto; y += 1) {
    const fila = y * ancho
    let suma = 0
    for (let x = -radio; x <= radio; x += 1) {
      suma += entrada[fila + Math.min(ancho - 1, Math.max(0, x))] ?? 0
    }
    for (let x = 0; x < ancho; x += 1) {
      temporal[fila + x] = suma / ventana
      const sale = Math.min(ancho - 1, Math.max(0, x - radio))
      const entra = Math.min(ancho - 1, Math.max(0, x + radio + 1))
      suma += (entrada[fila + entra] ?? 0) - (entrada[fila + sale] ?? 0)
    }
  }

  for (let x = 0; x < ancho; x += 1) {
    let suma = 0
    for (let y = -radio; y <= radio; y += 1) {
      suma += temporal[Math.min(alto - 1, Math.max(0, y)) * ancho + x] ?? 0
    }
    for (let y = 0; y < alto; y += 1) {
      salida[y * ancho + x] = suma / ventana
      const sale = Math.min(alto - 1, Math.max(0, y - radio))
      const entra = Math.min(alto - 1, Math.max(0, y + radio + 1))
      suma += (temporal[entra * ancho + x] ?? 0) - (temporal[sale * ancho + x] ?? 0)
    }
  }

  return salida
}

function indicadoresPedidos(parciales: Partial<Indicadores> | undefined): Indicadores {
  return {
    estable: parciales?.estable ?? false,
    tara: parciales?.tara ?? false,
  }
}

/**
 * Genera la foto de una pantalla y su verdad.
 *
 * La verdad dice qué texto mostraba, dónde quedó la zona de los dígitos (con las
 * cuatro esquinas ya deformadas por la cámara) y qué marcas estaban encendidas.
 */
export function generarPantalla(opciones: OpcionesDePantalla): InstantaneaDePantalla {
  const ancho = validarEntero('ancho', opciones.ancho ?? ANCHO_POR_OMISION, 64)
  const alto = validarEntero('alto', opciones.alto ?? ALTO_POR_OMISION, 64)
  const semilla = validarEntero('semilla', opciones.semilla ?? 0, 0)
  if (semilla > 0xffff_ffff) {
    throw new RangeError(`La semilla llega hasta ${0xffff_ffff}; recibí ${semilla}.`)
  }

  const estilo = opciones.estilo ?? 'led'
  const fallas = normalizarFallas(opciones.fallas)
  const indicadores = indicadoresPedidos(opciones.indicadores)
  const texto = normalizarTexto(opciones.texto)

  const disposicion = disposicionDePantalla(ancho, alto)
  const camara = matrizDeCamara(fallas.giro, fallas.perspectiva, semilla)
  const plana = dibujarPantalla(disposicion, estilo, texto, fallas, indicadores, camara)
  const iluminada = aplicarLuzYFallas(plana, ancho, alto, semilla, fallas)

  const pixeles = new Uint8Array(ancho * alto)
  const intensidadDelRuido = 55 * fallas.ruido
  for (let y = 0; y < alto; y += 1) {
    const fila = y * ancho
    for (let x = 0; x < ancho; x += 1) {
      const valor = (iluminada[fila + x] ?? 0) + ruidoDePixel(semilla, x, y) * intensidadDelRuido
      pixeles[fila + x] = Math.min(255, Math.max(0, Math.round(valor)))
    }
  }

  const esquinas = esquinasDeRectangulo(disposicion.digitos).map(
    (punto): Punto => {
      const transformado = aplicarMatriz(camara, { x: punto.x / ancho, y: punto.y / alto })
      return { x: transformado.x * ancho, y: transformado.y * alto }
    },
  )

  const [c0, c1, c2, c3] = esquinas
  if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) {
    throw new Error('La verdad quedó sin sus cuatro esquinas.')
  }

  return {
    imagen: { ancho, alto, pixeles },
    verdad: {
      texto,
      estilo,
      digitos: DIGITOS_DE_PANTALLA,
      indicadores,
      region: [c0, c1, c2, c3],
      ancho,
      alto,
    },
  }
}

/** El centro de una pieza de una celda, en la foto, después de pasar por la cámara. */
export function centroDePiezaEnLaFoto(
  disposicion: DisposicionDePantalla,
  celda: number,
  pieza: PiezaDeCelda,
  fallas: FallasDePantalla,
  semilla: number,
): Punto {
  const rectangulo = disposicion.celdas[celda]
  if (rectangulo === undefined) {
    throw new RangeError(`La pantalla no tiene una celda ${celda}.`)
  }
  const formas = formasDeCelda(rectangulo, disposicion.espesor)
  const centro = centroDePoligono(pieza === 'punto' ? formas.punto : formas.segmentos[pieza])
  const camara = matrizDeCamara(fallas.giro, fallas.perspectiva, semilla)
  const dentro = aplicarMatriz(camara, {
    x: centro.x / disposicion.ancho,
    y: centro.y / disposicion.alto,
  })
  return { x: dentro.x * disposicion.ancho, y: dentro.y * disposicion.alto }
}

/** El valor de un píxel de la foto; rechaza una coordenada que no existe. */
export function pixelDe(imagen: ImagenEnGris, x: number, y: number): number {
  const px = Math.round(x)
  const py = Math.round(y)
  if (px < 0 || py < 0 || px >= imagen.ancho || py >= imagen.alto) {
    throw new RangeError(`El píxel (${String(px)}, ${String(py)}) está fuera de la foto.`)
  }
  return imagen.pixeles[py * imagen.ancho + px] ?? 0
}
