/**
 * Tipos de la pantalla emulada de un indicador de 7 segmentos (R-57).
 *
 * Un indicador sin salida de datos —el caso del IBN ARGON-600 que probablemente
 * tiene Balancán (`OQ-SCALE-001` sigue abierta)— solo muestra el peso en 6
 * dígitos de 7 segmentos. Este emulador arma la foto que un celular le tomaría
 * a esa pantalla para que R-58 pruebe su lector sin báscula conectada. Ver
 * INC-013 y [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * La imagen vive en grises y es un `Uint8Array` a secas: el lector de
 * producción recibe exactamente eso, y así el emulador no arrastra ningún
 * formato de archivo hacia adentro.
 */

/** Los dos estilos de pantalla que se emulan. */
export const ESTILOS_DE_PANTALLA = ['led', 'lcd'] as const

export type EstiloDePantalla = (typeof ESTILOS_DE_PANTALLA)[number]

/** Los siete segmentos, con el nombre clásico: arriba, arriba-derecha, etc. */
export const SEGMENTOS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const

export type Segmento = (typeof SEGMENTOS)[number]

/**
 * Las piezas de una celda. El punto decimal pertenece a la celda del dígito al
 * que sigue (`352.4` pone el punto en la celda del `2`), que es como lo dibuja
 * un indicador de 6 dígitos.
 */
export type PiezaDeCelda = Segmento | 'punto'

/** Un punto en la imagen, en píxeles. */
export type Punto = { readonly x: number; readonly y: number }

/**
 * Cuatro esquinas en orden, empezando por la de arriba a la izquierda y
 * siguiendo el sentido de las manecillas: arriba-izquierda, arriba-derecha,
 * abajo-derecha, abajo-izquierda.
 */
export type Poligono = readonly [Punto, Punto, Punto, Punto]

/** Una imagen en grises, un byte por píxel, fila por fila de arriba abajo. */
export type ImagenEnGris = {
  readonly ancho: number
  readonly alto: number
  readonly pixeles: Uint8Array
}

/** Las marcas que el indicador enciende junto al peso. */
export type Indicadores = {
  /** El peso ya se quedó quieto. Puede ir falsa: un indicador no siempre la trae. */
  readonly estable: boolean
  /** La báscula trae una tara puesta. */
  readonly tara: boolean
}

/**
 * Un segmento que ya no enciende como debía. `intensidad` dice qué tanto se
 * perdió: 0 es un segmento sano y 1 uno fundido, que solo deja ver su sombra
 * apagada.
 */
export type SegmentoFundido = {
  /** Celda contada desde la izquierda, de 0 a `digitos - 1`. */
  readonly digito: number
  readonly pieza: PiezaDeCelda
  readonly intensidad: number
}

/**
 * El número anterior todavía encendido cuando el peso acaba de cambiar. Los
 * segmentos que no comparten los dos números se ven a media luz: es el parpadeo
 * que confunde a un lector descuidado. `intensidad` 0 no deja rastro y 1 deja
 * los dos números igual de encendidos.
 */
export type ParpadeoDePantalla = {
  /** El número que se estaba mostrando antes del cambio. */
  readonly anterior: string
  readonly intensidad: number
}

/**
 * Las fallas de la foto, cada una con su intensidad de 0 a 1. Las que no se
 * piden quedan en cero.
 *
 * Las intensidades son supuestos del laboratorio, no medidas de campo: 1 es
 * «tan fuerte que casi no se puede leer», no un valor de ninguna cámara.
 */
export type FallasDePantalla = {
  /**
   * Grano del sensor: ruido uniforme de ±55 niveles de gris en la intensidad 1.
   * Sale de una mezcla determinista de la semilla con la posición del píxel, no
   * de `Math.random()`.
   */
  readonly ruido: number
  /** Desenfoque de caja, de 1 a ~7 píxeles de radio según el tamaño de la imagen. */
  readonly desenfoque: number
  /** Reflejo del sol: un manchón de luz blanca de hasta +200 niveles sobre una parte de la pantalla. */
  readonly reflejo: number
  /** Poca luz: todo, pantalla y carcasa, se multiplica por 1 - 0.78 × intensidad. */
  readonly pocaLuz: number
  /** El celular no está derecho: gira hasta 6°. El signo lo decide la semilla. */
  readonly giro: number
  /** El celular no está de frente: la pantalla se acorta hasta 6 % de un lado. */
  readonly perspectiva: number
  /** Un segmento fundido, o ninguno. */
  readonly segmentoFundido: SegmentoFundido | null
  /** El número anterior todavía encendido, o ninguno. */
  readonly parpadeo: ParpadeoDePantalla | null
}

/** Las fallas que se pueden pedir: las que no vienen se quedan en cero. */
export type FallasParciales = Partial<FallasDePantalla>

/** Una foto sin ninguna falla: la pantalla limpia y de frente. */
export const FALLAS_EN_CERO: FallasDePantalla = Object.freeze({
  ruido: 0,
  desenfoque: 0,
  reflejo: 0,
  pocaLuz: 0,
  giro: 0,
  perspectiva: 0,
  segmentoFundido: null,
  parpadeo: null,
})

/**
 * La verdad de una imagen: qué mostraba la pantalla y dónde quedó. Es lo que se
 * compara contra lo que el lector crea ver.
 */
export type VerdadDePantalla = {
  readonly texto: string
  readonly estilo: EstiloDePantalla
  readonly digitos: number
  readonly indicadores: Indicadores
  /**
   * Las cuatro esquinas de la zona de los dígitos, ya con giro y perspectiva
   * aplicados. Es la región que el lector endereza; queda adentro del panel y no
   * incluye los indicadores de estable y tara.
   */
  readonly region: Poligono
  readonly ancho: number
  readonly alto: number
}

/** Una imagen y su verdad, siempre juntas: lo que se compara no se separa de lo que se mostró. */
export type InstantaneaDePantalla = {
  readonly imagen: ImagenEnGris
  readonly verdad: VerdadDePantalla
}

/** Qué glifo puede mostrar una celda: un dígito, el menos del signo o nada. */
export type Glifo = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'menos' | 'vacio'

/** Lo que va en una celda de la pantalla. */
export type CeldaDeTexto = {
  readonly glifo: Glifo
  /** Si esa celda lleva el punto decimal. */
  readonly punto: boolean
}
