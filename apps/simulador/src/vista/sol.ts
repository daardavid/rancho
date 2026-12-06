/**
 * El sol de la jornada (R-73).
 *
 * Un día de pesaje empieza temprano y se acaba cuando el sol ya va de bajada. La
 * vista dibuja ese paso: el sol nace por el oriente, pega fuerte a mediodía y se
 * mete por el poniente, y con él cambian el color de la luz, el del cielo y el
 * largo de las sombras.
 *
 * Qué es esto y qué no:
 * - **No es un dato del rancho.** La verdad sintética no registra la hora en que
 *   se pesó un animal; la jornada solo tiene su reloj de trabajo. La hora del sol
 *   es presentación del dibujo, del mismo tipo que el metro del corral
 *   ([ADR-022](../../../../../docs/architecture/adr/ADR-022-modo-jornada.md)): la
 *   jornada dura segundos y se dibuja como un día completo, así que el sol se
 *   mueve a esa misma escala comprimida.
 * - **No adivina el clima.** Sin lluvia, sin nubes: es el mismo cielo limpio de
 *   Poly Haven a distintas horas.
 *
 * Lógica pura, sin `three` ni DOM: se prueba con Vitest.
 */

/** La hora del día, en horas decimales (6.5 = 6:30). */
export type HoraDelDia = number

/** Cuándo empieza y cuándo acaba un día de trabajo en el rancho, en horas. */
export const INICIO_DEL_DIA_DE_TRABAJO = 6.5
/**
 * Al final de la jornada el sol va bajando pero todavía no se mete: en la manga
 * se acaba antes de oscurecer. A las 17:30 la sombra ya es larga y la luz tibia,
 * que es lo último que se ve en un día de pesaje.
 */
export const FIN_DEL_DIA_DE_TRABAJO = 17.5

/** Qué tan alto llega el sol, en grados. En Tabasco, a mediodía, pega casi de plano. */
const ELEVACION_MAXIMA = 76

/** De dónde sale el sol y por dónde se mete, en grados de azimut (0 = norte). */
const AZIMUT_AL_SALIR = 90
const AZIMUT_AL_METERS = 270

/**
 * La luz del sol en un momento del día.
 *
 * `direccion` es un vector unitario que apunta **del piso hacia el sol**, en el
 * espacio de la escena (x al oriente, y arriba, z al sur). Así la misma función
 * sirve para la lámpara de Three.js y para probar hacia dónde dan las sombras.
 */
export interface LuzDelSol {
  /** Hora del día que se está dibujando, en horas decimales. */
  readonly hora: HoraDelDia
  /** La hora en palabras: «06:30», «13:05». */
  readonly enPalabras: string
  /** Altura del sol sobre el horizonte, en grados. */
  readonly elevacion: number
  /** De dónde viene la luz, en grados de azimut. */
  readonly azimut: number
  readonly direccion: DireccionDelSol
  /** Color de la luz del sol, en hexadecimal. */
  readonly color: number
  /** Qué tan fuerte pega el sol; de 0 a 2.4. */
  readonly intensidad: number
  /** Fuerza de la luz de ambiente: al amanecer casi todo es ambiente. */
  readonly ambiente: number
  /** Color de la luz que rebota del piso, para la luz de hemisferio. */
  readonly colorDelPiso: number
  /** Color del cielo por esa hora. */
  readonly colorDeCielo: number
  /** `true` cuando el sol ya se metió y solo queda la luz del cielo. */
  readonly esNoche: boolean
}

/** Un vector del espacio de la escena. */
export interface DireccionDelSol {
  readonly x: number
  readonly y: number
  readonly z: number
}

/** Recorta `valor` al rango de un día de trabajo. */
function recortarHora(hora: HoraDelDia): HoraDelDia {
  if (!Number.isFinite(hora)) {
    return INICIO_DEL_DIA_DE_TRABAJO
  }
  return Math.min(23.999, Math.max(0, hora))
}

/** «06:30»: la hora del sol en palabras. */
export function horaEnPalabras(hora: HoraDelDia): string {
  const recortada = recortarHora(hora)
  const horas = Math.floor(recortada)
  const minutos = Math.floor((recortada - horas) * 60)
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}

/**
 * La hora del sol según el avance de la jornada.
 *
 * `avance` va de 0 (primer animal) a 1 (último). El día de trabajo se dibuja
 * completo aunque la jornada dure segundos: es la misma compresión que hace que
 * una vaca cruce el corral en dos segundos y medio
 * ([INC-014](../../../../../docs/product/increments/INC-014-modo-jornada.md)).
 */
export function horaDelAvance(avance: number): HoraDelDia {
  const limpio = Number.isFinite(avance) ? Math.min(1, Math.max(0, avance)) : 0
  return (
    INICIO_DEL_DIA_DE_TRABAJO +
    limpio * (FIN_DEL_DIA_DE_TRABAJO - INICIO_DEL_DIA_DE_TRABAJO)
  )
}

/** Mezcla dos colores hexadecimales con la misma fórmula que un semáforo. */
function mezclar(desde: number, hasta: number, paso: number): number {
  const t = Math.min(1, Math.max(0, paso))
  const canal = (desplazamiento: number): number => {
    const a = (desde >> desplazamiento) & 0xff
    const b = (hasta >> desplazamiento) & 0xff
    return Math.round(a + (b - a) * t)
  }
  return (canal(16) << 16) | (canal(8) << 8) | canal(0)
}

/** Cielo de madrugada, de mediodía y de atardecer. */
const CIELO_AL_SALIR = 0xf0b48a
const CIELO_AL_MEDIODIA = 0xa8cbe8
const CIELO_AL_ATARDECER = 0xe8a173
const CIELO_DE_NOCHE = 0x14202e

/** El color del sol: naranja al ras del horizonte, blanco tibio arriba. */
const SOL_BAJO = 0xffb277
const SOL_ALTO = 0xfff4e2

/**
 * La luz del sol a una hora del día.
 *
 * El sol sale a las 6:00, se mete a las 18:00 y la luz se apaga después. Antes
 * de las 6 y después de las 18 la escena queda con luz de cielo nomás, sin sol:
 * es un día de trabajo, no una noche de pesaje.
 */
export function luzDelSol(hora: HoraDelDia): LuzDelSol {
  const recortada = recortarHora(hora)
  /** 0 al salir, 1 a mediodía, 0 al meterse; negativo de noche. */
  const arco = Math.sin((Math.PI * (recortada - 6)) / 12)
  const altura = Math.max(0, arco)
  const elevacion = altura * ELEVACION_MAXIMA
  const azimut =
    AZIMUT_AL_SALIR + ((Math.min(18, Math.max(6, recortada)) - 6) / 12) *
      (AZIMUT_AL_METERS - AZIMUT_AL_SALIR)

  const radianesDeElevacion = (elevacion * Math.PI) / 180
  const radianesDeAzimut = (azimut * Math.PI) / 180
  const coseno = Math.cos(radianesDeElevacion)
  const direccion: DireccionDelSol = {
    x: coseno * Math.sin(radianesDeAzimut),
    y: Math.sin(radianesDeElevacion),
    z: coseno * Math.cos(radianesDeAzimut),
  }

  const esNoche = arco <= 0
  /** Qué tan cerca del horizonte está: 1 al ras, 0 a mediodía. */
  const cercania = 1 - altura
  /** De madrugada a mediodía, y de mediodía a la tarde. */
  const deManana = recortada <= 12
  const colorDeCielo = esNoche
    ? CIELO_DE_NOCHE
    : deManana
      ? mezclar(CIELO_AL_SALIR, CIELO_AL_MEDIODIA, altura)
      : mezclar(CIELO_AL_MEDIODIA, CIELO_AL_ATARDECER, 1 - altura)

  return {
    hora: recortada,
    enPalabras: horaEnPalabras(recortada),
    elevacion,
    azimut,
    direccion,
    color: mezclar(SOL_ALTO, SOL_BAJO, cercania),
    intensidad: esNoche ? 0 : 0.7 + altura * 1.7,
    ambiente: esNoche ? 0.32 : 0.55 + (1 - altura) * 0.15,
    colorDelPiso: mezclar(0x6a5a3c, 0x8f8460, altura),
    colorDeCielo,
    esNoche,
  }
}

/**
 * La noche del rancho, para cuando la jornada ya se acabó.
 *
 * No se usa para inventar una jornada de noche: la vista solo llega aquí si algo
 * pide una hora fuera del día de trabajo.
 */
export function nocheDelRancho(): LuzDelSol {
  return luzDelSol(22)
}
