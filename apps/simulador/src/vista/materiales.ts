import type { RecursoVista } from './carga.ts'

/**
 * Los materiales y modelos de la jornada (R-73): qué textura, qué cielo y qué
 * vaca usa cada parte de la escena, y qué se hace cuando falta algo.
 *
 * Dos reglas mandan aquí, y las dos vienen de
 * [ADR-022](../../../../../docs/architecture/adr/ADR-022-modo-jornada.md):
 *
 * 1. **Todo lo que falte cae en una figura simple con un aviso.** Un recurso sin
 *    bajar no puede romper la vista: se dibuja con un color plano y se dice en
 *    lenguaje del rancho qué falta y cómo se arregla.
 * 2. **Nada de esto es verdad del rancho.** Qué pasto, qué madera y qué pelo
 *    tiene una vaca son presentación del laboratorio; la verdad sintética no los
 *    registra.
 *
 * Este archivo es lógica pura: no toca `three`, ni la red, ni el DOM, así que se
 * prueba con y sin recursos.
 */

/** Cuánto detalle se pide: la laptop de David tiene que ir a 30 cuadros o más en media. */
export type CalidadJornada = 'baja' | 'media' | 'alta'

/** Las tres calidades, de la más ligera a la más pesada. */
export const CALIDADES: readonly CalidadJornada[] = ['baja', 'media', 'alta'] as const

/** La calidad con la que abre la vista. */
export const CALIDAD_POR_OMISION: CalidadJornada = 'media'

/** Los nombres de las calidades en lenguaje del rancho, para el selector. */
export const NOMBRES_DE_CALIDAD: Readonly<Record<CalidadJornada, string>> = {
  baja: 'Baja (para laptop vieja)',
  media: 'Media',
  alta: 'Alta',
}

/**
 * Lo que cambia entre una calidad y otra.
 *
 * Son números de presentación: se eligieron para que «media» quepa en 30 cuadros
 * por segundo en una laptop sin tarjeta dedicada. No son mediciones de campo; la
 * nota de R-73 dice con qué equipo se midieron.
 */
export interface AjustesDeCalidad {
  readonly calidad: CalidadJornada
  /** Si se dibujan sombras. Apagarlas es lo que más alivia a una GPU integrada. */
  readonly sombras: boolean
  /** Lado del mapa de sombras, en píxeles. */
  readonly mapaDeSombras: number
  /** Cuántos píxeles de dispositivo se permiten por píxel de CSS. */
  readonly pixelRatioMaximo: number
  /** Suavizado de bordes del renderer. */
  readonly antialias: boolean
  /**
   * Veces que se repite la textura del pasto en el terreno de 60 × 40 m. Es lo
   * que hace que una foto de pasto no se vea estirada.
   */
  readonly repeticionPasto: number
  /** Repeticiones de la textura de tierra en el corral. */
  readonly repeticionTierra: number
  /** Si se pinta el cielo con el HDRI de Poly Haven. */
  readonly cieloHdri: boolean
  /** Cuántas vacas pueden tener su animación de caminar de verdad. */
  readonly vacasAnimadas: number
  /** Si el terreno lleva mezcla de pasto y lodo; en «baja» va de un color. */
  readonly mezclaDeSuelo: boolean
}

const AJUSTES: Readonly<Record<CalidadJornada, AjustesDeCalidad>> = {
  baja: {
    calidad: 'baja',
    sombras: false,
    mapaDeSombras: 0,
    pixelRatioMaximo: 1,
    antialias: false,
    repeticionPasto: 8,
    repeticionTierra: 3,
    cieloHdri: false,
    vacasAnimadas: 0,
    mezclaDeSuelo: false,
  },
  media: {
    calidad: 'media',
    sombras: true,
    mapaDeSombras: 1024,
    pixelRatioMaximo: 1.5,
    antialias: true,
    repeticionPasto: 14,
    repeticionTierra: 5,
    cieloHdri: true,
    vacasAnimadas: 4,
    mezclaDeSuelo: true,
  },
  alta: {
    calidad: 'alta',
    sombras: true,
    mapaDeSombras: 2048,
    pixelRatioMaximo: 2,
    antialias: true,
    repeticionPasto: 22,
    repeticionTierra: 8,
    cieloHdri: true,
    vacasAnimadas: 10,
    mezclaDeSuelo: true,
  },
}

/** Los ajustes de una calidad; una calidad desconocida cae en la de omisión. */
export function ajustesDeCalidad(calidad: CalidadJornada): AjustesDeCalidad {
  return AJUSTES[calidad] ?? AJUSTES[CALIDAD_POR_OMISION]
}

/**
 * Si la calidad pide el cielo HDRI (R-73).
 *
 * En «baja» el cielo va de un color plano, así que el HDRI no se descarga: bajar
 * 1.37 MB (el `venice_sunset_1k.hdr` de Poly Haven) para tirarlos es justo lo
 * que no puede hacer la laptop vieja.
 */
export function usaCieloHdri(calidad: CalidadJornada): boolean {
  return ajustesDeCalidad(calidad).cieloHdri
}

/**
 * Si la calidad pide el modelo animado de la vaca (R-73).
 *
 * En «baja» ninguna vaca lleva esqueleto, así que el FBX de la vaca (`Cow.fbx`,
 * ~1 MB) no se pide ni se parsea: las vacas van con la figura fusionada, que no
 * cuesta red y casi no cuesta GPU.
 */
export function usaVacaAnimada(calidad: CalidadJornada): boolean {
  return ajustesDeCalidad(calidad).vacasAnimadas > 0
}

/** Lee una calidad de la ruta o de un `<select>`; si no se entiende, la de omisión. */
export function leerCalidad(valor: string | null | undefined): CalidadJornada {
  const limpio = (valor ?? '').trim().toLowerCase()
  return CALIDADES.find((calidad) => calidad === limpio) ?? CALIDAD_POR_OMISION
}

/** Las partes de la escena que llevan una textura propia. */
export type PapelDeTextura = 'pasto' | 'tierra' | 'madera' | 'metal'

/** Todos los papeles, en el orden en que se avisan. */
export const PAPELES_DE_TEXTURA: readonly PapelDeTextura[] = [
  'pasto',
  'tierra',
  'madera',
  'metal',
] as const

/** El nombre de cada papel en lenguaje del rancho. */
export const NOMBRES_DE_PAPEL: Readonly<Record<PapelDeTextura, string>> = {
  pasto: 'el pasto del terreno',
  tierra: 'la tierra y el lodo del corral',
  madera: 'la madera de los corrales',
  metal: 'el metal de la manga',
}

/**
 * De qué recurso de `recursos.json` sale cada papel.
 *
 * Se busca por id y, si el id no está, por palabras del nombre. Así el día que
 * David cambie de textura de pasto y le ponga otro id, la vista la sigue
 * encontrando mientras el id diga «pasto» o «grass».
 */
const PISTAS_DE_RECURSO: Readonly<Record<PapelDeTextura, readonly string[]>> = {
  pasto: ['pasto', 'grass', 'aerial-grass'],
  tierra: ['tierra', 'mud', 'soil', 'dirt'],
  madera: ['madera', 'wood', 'planks'],
  metal: ['metal', 'acero', 'steel'],
}

/** Las pistas del cielo HDRI, en orden. */
const PISTAS_DE_CIELO = ['cielo', 'hdri', 'sky', 'sunset'] as const

/** La pista de un modelo de vaca. */
const PISTAS_DE_VACA = ['farm-animals', 'animals', 'vaca', 'cow'] as const

/** Extensiones de imagen que la vista puede usar como textura difusa. */
const EXTENSIONES_DE_IMAGEN = ['.jpg', '.jpeg', '.png', '.webp'] as const

/** Extensiones de cielo que la vista puede usar. */
const EXTENSIONES_DE_CIELO = ['.hdr', '.exr'] as const

function normalizar(texto: string): string {
  return texto.toLowerCase()
}

function contienePista(texto: string, pistas: readonly string[]): boolean {
  const limpio = normalizar(texto)
  return pistas.some((pista) => limpio.includes(pista))
}

/**
 * La imagen difusa de una textura PBR.
 *
 * Un paquete de Poly Haven trae difusa, normales, rugosidad y desplazamiento. La
 * vista solo usa la difusa: las demás pesan lo mismo y aportan poco en una escena
 * de 40 metros con la cámara a ras de suelo. Si el zip trae varias resoluciones,
 * se prefiere la 1k, que es la que cabe en una laptop sin tarjeta.
 */
export function imagenDeTextura(recurso: RecursoVista): string | null {
  const imagenes = recurso.archivos.filter((archivo) =>
    EXTENSIONES_DE_IMAGEN.some((extension) => archivo.toLowerCase().endsWith(extension)),
  )
  if (imagenes.length === 0) {
    return null
  }
  const difusa = imagenes.filter((archivo) =>
    contienePista(archivo, ['diff', 'albedo', 'color', 'col']),
  )
  const candidatas = difusa.length > 0 ? difusa : imagenes
  const unaK = candidatas.filter((archivo) => /(^|[^0-9])1k([^0-9]|$)/i.test(archivo))
  const preferidas = unaK.length > 0 ? unaK : candidatas
  return preferidas.slice().sort()[0] ?? null
}

/** El cielo HDRI de un recurso, o `null` si no trae ninguno. */
export function archivoDeCielo(recurso: RecursoVista): string | null {
  const cielos = recurso.archivos.filter((archivo) =>
    EXTENSIONES_DE_CIELO.some((extension) => archivo.toLowerCase().endsWith(extension)),
  )
  if (cielos.length === 0) {
    return null
  }
  const unaK = cielos.filter((archivo) => /(^|[^0-9])1k([^0-9]|$)/i.test(archivo))
  const preferidas = unaK.length > 0 ? unaK : cielos
  return preferidas.slice().sort()[0] ?? null
}

/** La URL con la que el servidor de la vista entrega un archivo de un recurso. */
export function urlDeRecurso(recurso: RecursoVista, archivo: string): string {
  const carpeta = `/recursos/${encodeURIComponent(recurso.tipo)}/${encodeURIComponent(
    `${recurso.id}-${recurso.version}`,
  )}`
  return `${carpeta}/${archivo.split('/').map(encodeURIComponent).join('/')}`
}

function buscarRecurso(
  recursos: readonly RecursoVista[],
  pistas: readonly string[],
): RecursoVista | null {
  const porId = recursos.find((recurso) => contienePista(recurso.id, pistas))
  return porId ?? null
}

/** Lo que la escena va a usar, ya resuelto a URLs. */
export interface RecursosDeLaJornada {
  readonly calidad: CalidadJornada
  /** URL del HDRI del cielo; `null` si no hay y se pinta el cielo de un color. */
  readonly cielo: string | null
  /** URL de la difusa de cada parte; `null` si esa parte va de color plano. */
  readonly texturas: Readonly<Record<PapelDeTextura, string | null>>
  /** URL del modelo de vaca; `null` si las vacas van como figuras simples. */
  readonly vaca: string | null
  /** El recurso del modelo, para saber qué cargador usar. */
  readonly archivoDeVaca: string | null
  /**
   * Lo que falta, en lenguaje del rancho y con la instrucción para arreglarlo.
   * Vacío significa que la escena se ve completa.
   */
  readonly avisos: readonly string[]
}

/**
 * Elige qué recurso usa cada parte de la escena.
 *
 * Nunca lanza: con una lista vacía devuelve todo en `null` y un aviso que dice
 * que la vista se está viendo con figuras simples. Es la misma función la que
 * decide con recursos y sin ellos, y por eso se puede probar en los dos casos.
 */
export function elegirRecursosDeJornada(
  recursos: readonly RecursoVista[],
  calidad: CalidadJornada = CALIDAD_POR_OMISION,
): RecursosDeLaJornada {
  const ajustes = ajustesDeCalidad(calidad)
  const avisos: string[] = []

  const texturas: Record<PapelDeTextura, string | null> = {
    pasto: null,
    tierra: null,
    madera: null,
    metal: null,
  }

  for (const papel of PAPELES_DE_TEXTURA) {
    const recurso = buscarRecurso(recursos, PISTAS_DE_RECURSO[papel])
    const archivo = recurso === null ? null : imagenDeTextura(recurso)
    texturas[papel] = recurso === null || archivo === null ? null : urlDeRecurso(recurso, archivo)
  }

  const sinTextura = PAPELES_DE_TEXTURA.filter((papel) => texturas[papel] === null)
  if (recursos.length === 0) {
    avisos.push(
      'No hay recursos descargados, así que el rancho se dibuja con figuras simples. ' +
        'Corre npm run sim:recursos para bajar el pasto, la madera y las vacas.',
    )
  } else if (sinTextura.length > 0) {
    const nombres = sinTextura.map((papel) => NOMBRES_DE_PAPEL[papel]).join(', ')
    avisos.push(
      `Falta la textura de ${nombres}: esas partes van de color plano. ` +
        'Corre npm run sim:recursos para bajarla.',
    )
  }

  /**
   * El cielo solo se resuelve si la calidad lo usa. En «baja» va de un color
   * plano a propósito, así que no se pide ni se avisa de que falte: pedir un
   * HDRI de 1.37 MB para no dibujarlo es justo lo que la laptop vieja no puede
   * pagar (R-73).
   */
  const recursoCielo = ajustes.cieloHdri ? buscarRecurso(recursos, [...PISTAS_DE_CIELO]) : null
  const archivoCielo = recursoCielo === null ? null : archivoDeCielo(recursoCielo)
  const cielo =
    recursoCielo === null || archivoCielo === null
      ? null
      : urlDeRecurso(recursoCielo, archivoCielo)
  if (cielo === null && ajustes.cieloHdri) {
    avisos.push(
      'No hay cielo HDRI descargado: el cielo va de un color plano. ' +
        'Corre npm run sim:recursos para bajarlo.',
    )
  }

  /**
   * El modelo de vaca solo se resuelve si la calidad anima vacas. En «baja»
   * todas van con la figura fusionada, así que el `Cow.fbx` no hace falta y
   * tampoco se avisa de que falte: en «baja» las figuras simples son lo elegido.
   */
  const recursoVaca = ajustes.vacasAnimadas > 0 ? buscarRecurso(recursos, [...PISTAS_DE_VACA]) : null
  const archivoVaca = recursoVaca === null ? null : archivoDeModeloDe(recursoVaca)
  if (ajustes.vacasAnimadas > 0 && (recursoVaca === null || archivoVaca === null)) {
    avisos.push(
      'No está el modelo de vaca: las vacas se dibujan con figuras simples. ' +
        'Corre npm run sim:recursos para bajar el paquete de Quaternius.',
    )
  }

  return {
    calidad,
    cielo,
    texturas,
    vaca: recursoVaca === null || archivoVaca === null ? null : urlDeRecurso(recursoVaca, archivoVaca),
    archivoDeVaca: archivoVaca,
    avisos,
  }
}

/** Extensiones de modelo que la vista sabe cargar, en orden de preferencia. */
export const EXTENSIONES_DE_MODELO = ['.glb', '.gltf', '.fbx', '.obj'] as const

/**
 * El archivo de modelo de una vaca: la primera extensión que la vista sabe
 * cargar, prefiriendo el archivo cuyo nombre diga «cow», porque el paquete de
 * Quaternius trae varios animales.
 */
export function archivoDeModeloDe(recurso: RecursoVista): string | null {
  for (const extension of EXTENSIONES_DE_MODELO) {
    const candidatos = recurso.archivos.filter((archivo) =>
      archivo.toLowerCase().endsWith(extension),
    )
    if (candidatos.length === 0) {
      continue
    }
    const vaca = candidatos.find((archivo) => contienePista(archivo, ['cow', 'vaca', 'cattle']))
    return vaca ?? candidatos[0] ?? null
  }
  return null
}
