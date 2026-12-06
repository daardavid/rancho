import type { LecturaDeIdentidad } from '../identidad'
import { formatearGramosATexto } from '../kilos'
import type { PesoEstable } from './detector'

/**
 * El emparejador de la sesión de pesaje (R-61).
 *
 * Junta los pesos estables de R-59 con las lecturas de identidad de R-60 y arma
 * las filas candidatas de la jornada: cada peso con su arete, y lo dudoso
 * marcado para que el dueño lo revise. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Reglas que este archivo no deja romper:
 *
 * - **Un arete nunca se inventa.** El arete de una fila sale siempre de una
 *   lectura de identidad; si no hay lectura, el peso queda con `arete: null` y
 *   su duda `sin-identidad`. Una lectura dudosa no se completa, no se corrige
 *   y no se parece a otro arete.
 * - **Un peso con duda conserva el peso.** La fila enseña los kilos que la
 *   báscula mostró aunque el animal no se sepa; lo que falta es la identidad,
 *   no el peso.
 * - **Lo derivado no se guarda.** Aquí no se escribe nada en RANCHO ni se
 *   decide un hecho: las filas son candidatas y el dueño las confirma.
 * - **Un animal esperado que no pasó es un hueco de pesaje**, no una baja ni
 *   una verificación del hato. Se lista con su motivo y ahí se queda.
 * - **Nada se adivina por parecido.** Si no alcanza la hora, si dos aretes
 *   compiten por un peso o si el peso se sale de la curva del animal, la fila
 *   se marca; no se elige en silencio.
 *
 * Cómo se empareja:
 *
 * - **Voz.** El arete dicho se pega al peso cuya **subida** está más cerca,
 *   dentro de una ventana: desde `adelantoDeVozMs` antes de la subida (el
 *   vaquero se adelanta) hasta `ventanaDeVozMs` después (el animal ya está
 *   arriba). Un arete dicho tarde, cuando el siguiente animal ya subió, no cae
 *   en la ventana de su propio peso y no le roba el suyo al siguiente.
 * - **RFID.** La lectura del bastón se pega al **siguiente** peso estable, que
 *   es como se lee en la manga: primero el bastón, después la báscula.
 *
 * Los parámetros son supuestos del laboratorio, documentados y configurables;
 * no son medidas de la manga de Balancán.
 */

/** Las dudas que puede llevar una fila. No son errores: son lo que falta saber. */
export const DUDAS_DE_EMPAREJAMIENTO = [
  /** El peso quedó sin arete: no se oyó ni se leyó ninguna identidad. */
  'sin-identidad',
  /** Se dijo o se leyó un arete al que no le tocó ningún peso. */
  'identidad-sin-peso',
  /** El mismo arete aparece dos veces: para un peso o en dos filas. */
  'arete-repetido',
  /** El peso se sale de la curva que la historia del animal hacía esperar. */
  'fuera-de-curva',
  /** La identidad o el emparejamiento no son claros: hay que revisarlo. */
  'baja-confianza',
] as const

export type TipoDeDuda = (typeof DUDAS_DE_EMPAREJAMIENTO)[number]

/** Una duda de la fila, con la frase que el dueño lee. */
export type DudaDeFila = {
  readonly tipo: TipoDeDuda
  readonly detalle: string
}

/**
 * Lo que se sabe de un arete antes de la sesión, para revisar la curva.
 *
 * El último peso y su día son lo que la báscula dio la vez pasada; la ganancia
 * diaria esperada es del dueño o de la historia del animal. Los tres campos
 * pueden ser `null`: desconocido es un valor válido y, sin ellos, la curva no
 * se revisa (no se supone).
 */
export type HistoriaDeArete = {
  readonly arete: string
  /** El último peso conocido, en kilos: `"180.000"` o `"180"`. */
  readonly ultimoPesoKilos: string | null
  /** El día de ese peso, `YYYY-MM-DD`. */
  readonly ultimoPesoEn: string | null
  /** La ganancia diaria esperada, en kilos por día: `"0.800"`. Puede ser negativa. */
  readonly gananciaDiariaKilos: string | null
}

export type EntradaDeEmparejamiento = {
  /** Los pesos estables de R-59, en cualquier orden. */
  readonly pesos: readonly PesoEstable[]
  /** Las lecturas de identidad de R-60, de voz o de RFID, en cualquier orden. */
  readonly identidades: readonly LecturaDeIdentidad[]
  /** La historia de los aretes que se conozcan. Sin historia no se revisa la curva. */
  readonly historia?: readonly HistoriaDeArete[] | undefined
  /**
   * Los aretes que el dueño esperaba pesar hoy. Los que no se emparejen con un
   * peso salen en `esperadosSinPeso`: son huecos de pesaje, no bajas.
   */
  readonly esperados?: readonly string[] | undefined
}

export type OpcionesDelEmparejador = {
  /**
   * Cuánto después de la subida del animal todavía puede ser su arete. Por
   * omisión 5 s: el animal tarda en subir y en asentarse, y el número de una
   * manga no se queda tanto. Tiene que ser menor que el tiempo entre un animal
   * y el siguiente, o el arete de uno podría caer en la ventana del otro.
   */
  readonly ventanaDeVozMs?: number
  /**
   * Cuánto antes de la subida se puede decir el arete. Por omisión 1.5 s.
   */
  readonly adelantoDeVozMs?: number
  /**
   * El retraso normal con el que el vaquero dice el arete después de que el
   * animal subió. Por omisión 2 s. Un arete dentro de este plazo es el de su
   * animal; uno que llega más tarde, pero todavía dentro de `ventanaDeVozMs`,
   * se pega al peso más cercano y se marca `baja-confianza`, porque también
   * pudo ser el arete del animal anterior dicho tarde.
   */
  readonly retrasoEsperadoMs?: number
  /**
   * Cuánto antes de la subida se puede oír el arete sin que sea raro. Por
   * omisión 1.5 s, el mismo adelanto con el que la voz alcanza a su peso: un
   * vaquero que se adelanta no es un error.
   *
   * Un arete que se oye más temprano que eso, y todavía dentro de la ventana,
   * no es el de ese animal: es el del anterior, dicho tarde, cuando el peso del
   * anterior no se pudo fijar. Sin esta regla el corrimiento se sostiene en
   * silencio: el arete del animal tres se pega al peso del animal cuatro y la
   * fila queda limpia. La corrida del laboratorio la sube al retraso de su
   * cámara, porque ahí el detector marca la subida un cuadro después.
   */
  readonly adelantoEsperadoMs?: number
  /**
   * Qué tanta diferencia de distancia, en milisegundos, hace que dos pesos
   * compitan de verdad por un arete. Por omisión 1 s: con menos, el más cercano
   * se pega y no se marca; con más, el peso se marca `baja-confianza` porque no
   * se sabe a cuál de los dos animales pertenece.
   */
  readonly ambiguedadMs?: number
  /** Cuánto puede esperar una lectura de RFID a su peso. Por omisión 15 s. */
  readonly ventanaRfidMs?: number
  /**
   * Cuánto antes de la subida puede leerse el bastón y seguir siendo ese peso.
   * Por omisión 0: en la manga el bastón lee antes de que el animal suba.
   */
  readonly rfidToleraAntesMs?: number
  /** La confianza mínima de una lectura para no marcarla. Por omisión 0.6. */
  readonly confianzaMinimaDeIdentidad?: number
  /**
   * La confianza mínima del peso para no marcarlo. Por omisión 0.6, la misma
   * que el lector de R-58 pide para entregar un peso: por debajo de eso el peso
   * ni siquiera llega aquí. Subirla marca como dudosos los pesos que la
   * pantalla leyó con poca luz.
   */
  readonly confianzaMinimaDePeso?: number
  /** La tolerancia fija de la curva, en kilos. Por omisión 15 kg. */
  readonly toleranciaDeCurvaKilos?: number
  /** La tolerancia de la curva como fracción de lo esperado. Por omisión 0.15. */
  readonly toleranciaDeCurvaProporcion?: number
  /**
   * Si un peso quedó sin arete y el siguiente sí tiene uno, se marca el
   * siguiente con `baja-confianza`. Por omisión `true`.
   *
   * La hora sola no distingue «el arete del anterior se oyó tarde» de «el
   * anterior no dijo nada», y en una manga un arete tardío cae pegadito a la
   * subida del siguiente. Sin esto, una cadena de aretes dichos tarde correría
   * un animal de atrás y cada peso quedaría con el arete del anterior sin
   * ninguna marca. Cuesta una revisión de más por cada arete que de verdad se
   * perdió; a cambio nunca se da por bueno un arete que pudo ser de otro.
   */
  readonly avisarDeVecinoSinArete?: boolean
  /**
   * Si se conocen los aretes que el dueño esperaba hoy, un peso con un arete
   * que no está en esa lista se marca con `baja-confianza`. Por omisión `true`;
   * sin `esperados` no hace nada.
   *
   * Es el aviso de un arete mal oído que formó un número completo y creíble: la
   * hora no lo delata, pero el número no es de ningún animal del día. Sin la
   * lista del dueño el emparejador no tiene con qué notarlo y no lo supone.
   */
  readonly avisarDeAreteNoEsperado?: boolean
}

/** Los valores por omisión del emparejador, en las unidades de la API. */
export const EMPAREJADOR_POR_OMISION = Object.freeze({
  ventanaDeVozMs: 5000,
  adelantoDeVozMs: 1500,
  retrasoEsperadoMs: 2000,
  adelantoEsperadoMs: 1500,
  ambiguedadMs: 1000,
  ventanaRfidMs: 15000,
  rfidToleraAntesMs: 0,
  confianzaMinimaDeIdentidad: 0.6,
  confianzaMinimaDePeso: 0.6,
  toleranciaDeCurvaKilos: 15,
  toleranciaDeCurvaProporcion: 0.15,
  avisarDeVecinoSinArete: true,
  avisarDeAreteSuelto: true,
  avisarDeAreteNoEsperado: true,
})

type OpcionesResueltas = {
  readonly ventanaDeVozMs: number
  readonly adelantoDeVozMs: number
  readonly retrasoEsperadoMs: number
  readonly adelantoEsperadoMs: number
  readonly ambiguedadMs: number
  readonly ventanaRfidMs: number
  readonly rfidToleraAntesMs: number
  readonly confianzaMinimaDeIdentidad: number
  readonly confianzaMinimaDePeso: number
  readonly toleranciaDeCurvaGramos: bigint
  readonly toleranciaDeCurvaProporcion: number
  readonly avisarDeVecinoSinArete: boolean
  readonly avisarDeAreteSuelto: boolean
  readonly avisarDeAreteNoEsperado: boolean
}

/**
 * Una fila candidata de la sesión.
 *
 * O nace de un peso (`peso` no es `null`) o de una lectura de identidad a la
 * que no le tocó peso (`peso` es `null` y la duda es `identidad-sin-peso`). En
 * los dos casos es una propuesta para que el dueño revise, no un hecho.
 */
export type FilaCandidata = {
  /** El peso estable, si la fila nació de uno. */
  readonly peso: PesoEstable | null
  /** El arete que la fila propone; `null` cuando no hay ninguna identidad. */
  readonly arete: string | null
  /** Todas las lecturas que cayeron en la fila, la elegida primero. */
  readonly identidades: readonly LecturaDeIdentidad[]
  /** Las dudas, en el orden en que se encontraron. Vacío es una fila limpia. */
  readonly dudas: readonly DudaDeFila[]
  /** El instante con el que se ordenan las filas: la subida o la lectura. */
  readonly ocurridoEn: string
}

/** Por qué un arete esperado no tiene peso. */
export type MotivoDeHueco = 'sin-lectura' | 'lectura-sin-peso'

/**
 * Un animal esperado que no se pudo pesar.
 *
 * No es una baja, no es una verificación del hato y no se borra de nada: es un
 * hueco de pesaje que el dueño ve y decide. `lectura-sin-peso` quiere decir que
 * el arete se oyó o se leyó, pero no se le emparejó ningún peso.
 */
export type EsperadoSinPeso = {
  readonly arete: string
  readonly motivo: MotivoDeHueco
  readonly detalle: string
}

export type ResultadoDeEmparejamiento = {
  readonly filas: readonly FilaCandidata[]
  readonly esperadosSinPeso: readonly EsperadoSinPeso[]
}

type LecturaConHora = {
  readonly lectura: LecturaDeIdentidad
  readonly ms: number
}

type PesoConHora = {
  readonly peso: PesoEstable
  readonly subidaMs: number
}

/** Una lectura que no encontró peso, con la frase que explica por qué. */
type LecturaSuelta = {
  readonly lectura: LecturaDeIdentidad
  readonly detalle: string
}

const PATRON_KILOS = /^-?\d+(?:\.\d{1,3})?$/
const PATRON_DIA = /^(\d{4})-(\d{2})-(\d{2})$/
const MILISEGUNDOS_POR_DIA = 86_400_000

const FORMATO_DE_DIA = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Gramos enteros de un texto en kilos: `"180.000"` y `"180"` dan lo mismo, y
 * `"-0.5"` da −500 porque una ganancia puede ser negativa. `null` si el texto
 * no es una cantidad de kilos.
 */
function gramosDeTexto(texto: string): bigint | null {
  if (!PATRON_KILOS.test(texto)) {
    return null
  }

  const negativo = texto.startsWith('-')
  const cuerpo = negativo ? texto.slice(1) : texto
  const partes = cuerpo.split('.')
  const enteros = partes[0] ?? '0'
  const decimales = partes[1] ?? ''
  const gramos = BigInt(enteros) * 1000n + BigInt(decimales.padEnd(3, '0'))
  return negativo ? -gramos : gramos
}

/** El texto de gramos no negativos; cero cuando la cuenta se fue a negativo. */
function textoDeGramos(gramos: bigint): string {
  return gramos > 0n ? formatearGramosATexto(gramos) : '0.000'
}

function absoluto(valor: bigint): bigint {
  return valor < 0n ? -valor : valor
}

function instanteValido(texto: string): number {
  const ms = Date.parse(texto)
  if (!Number.isFinite(ms)) {
    throw new RangeError(`«${texto}» no es un instante válido.`)
  }
  return ms
}

/** El día de un instante en `America/Mexico_City`, como `YYYY-MM-DD`. */
function diaEnMexico(instante: string): string | null {
  const ms = instanteValido(instante)
  const partes = FORMATO_DE_DIA.formatToParts(new Date(ms))
  const anio = partes.find((parte) => parte.type === 'year')?.value
  const mes = partes.find((parte) => parte.type === 'month')?.value
  const dia = partes.find((parte) => parte.type === 'day')?.value
  if (anio === undefined || mes === undefined || dia === undefined) {
    return null
  }
  return `${anio}-${mes}-${dia}`
}

/** Milisegundos UTC de un día `YYYY-MM-DD`; `null` si la fecha no existe. */
function msDeDia(dia: string): number | null {
  const partes = PATRON_DIA.exec(dia)
  if (partes === null) {
    return null
  }

  const anio = Number(partes[1])
  const mes = Number(partes[2])
  const numeroDeDia = Number(partes[3])
  const ms = Date.UTC(anio, mes - 1, numeroDeDia)
  const fecha = new Date(ms)

  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== numeroDeDia
  ) {
    return null
  }
  return ms
}

function diasEntre(desde: string, hasta: string): number | null {
  const inicio = msDeDia(desde)
  const fin = msDeDia(hasta)
  if (inicio === null || fin === null) {
    return null
  }
  return Math.round((fin - inicio) / MILISEGUNDOS_POR_DIA)
}

function numeroValido(nombre: string, valor: number, minimo: number): number {
  if (!Number.isFinite(valor) || valor < minimo) {
    throw new RangeError(`«${nombre}» tiene que ser un número finito mayor o igual a ${minimo}.`)
  }
  return valor
}

function positivo(nombre: string, valor: number): number {
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new RangeError(`«${nombre}» tiene que ser un número finito mayor que cero.`)
  }
  return valor
}

function proporcion(nombre: string, valor: number): number {
  if (!Number.isFinite(valor) || valor < 0 || valor > 1) {
    throw new RangeError(`«${nombre}» va de 0 a 1.`)
  }
  return valor
}

function resolverOpciones(opciones: OpcionesDelEmparejador): OpcionesResueltas {
  const porOmision = EMPAREJADOR_POR_OMISION
  return {
    ventanaDeVozMs: positivo(
      'ventanaDeVozMs',
      opciones.ventanaDeVozMs ?? porOmision.ventanaDeVozMs,
    ),
    adelantoDeVozMs: numeroValido(
      'adelantoDeVozMs',
      opciones.adelantoDeVozMs ?? porOmision.adelantoDeVozMs,
      0,
    ),
    ambiguedadMs: numeroValido(
      'ambiguedadMs',
      opciones.ambiguedadMs ?? porOmision.ambiguedadMs,
      0,
    ),
    retrasoEsperadoMs: numeroValido(
      'retrasoEsperadoMs',
      opciones.retrasoEsperadoMs ?? porOmision.retrasoEsperadoMs,
      0,
    ),
    adelantoEsperadoMs: numeroValido(
      'adelantoEsperadoMs',
      opciones.adelantoEsperadoMs ?? porOmision.adelantoEsperadoMs,
      0,
    ),
    ventanaRfidMs: positivo('ventanaRfidMs', opciones.ventanaRfidMs ?? porOmision.ventanaRfidMs),
    rfidToleraAntesMs: numeroValido(
      'rfidToleraAntesMs',
      opciones.rfidToleraAntesMs ?? porOmision.rfidToleraAntesMs,
      0,
    ),
    confianzaMinimaDeIdentidad: proporcion(
      'confianzaMinimaDeIdentidad',
      opciones.confianzaMinimaDeIdentidad ?? porOmision.confianzaMinimaDeIdentidad,
    ),
    confianzaMinimaDePeso: proporcion(
      'confianzaMinimaDePeso',
      opciones.confianzaMinimaDePeso ?? porOmision.confianzaMinimaDePeso,
    ),
    toleranciaDeCurvaGramos: BigInt(
      Math.round(
        numeroValido(
          'toleranciaDeCurvaKilos',
          opciones.toleranciaDeCurvaKilos ?? porOmision.toleranciaDeCurvaKilos,
          0,
        ) * 1000,
      ),
    ),
    toleranciaDeCurvaProporcion: proporcion(
      'toleranciaDeCurvaProporcion',
      opciones.toleranciaDeCurvaProporcion ?? porOmision.toleranciaDeCurvaProporcion,
    ),
    avisarDeVecinoSinArete:
      opciones.avisarDeVecinoSinArete ?? porOmision.avisarDeVecinoSinArete,
    avisarDeAreteNoEsperado:
      opciones.avisarDeAreteNoEsperado ?? porOmision.avisarDeAreteNoEsperado,
  }
}

/** La historia ya revisada: los tres datos juntos, listos para comparar. */
type CurvaDeArete = {
  readonly ultimoPesoGramos: bigint
  readonly ultimoDia: string
  readonly gananciaPorDiaGramos: bigint
}

/**
 * Revisa la historia de un arete y la deja lista para comparar.
 *
 * Si falta cualquiera de los tres datos no hay curva: se devuelve `null` en vez
 * de suponer un peso esperado. Un texto que no es una cantidad de kilos sí es
 * un error, porque una historia mal formada no se puede usar en silencio.
 */
function curvaDe(historia: HistoriaDeArete): CurvaDeArete | null {
  const { ultimoPesoKilos, ultimoPesoEn, gananciaDiariaKilos } = historia

  if (ultimoPesoKilos === null || ultimoPesoEn === null || gananciaDiariaKilos === null) {
    return null
  }

  if (msDeDia(ultimoPesoEn) === null) {
    throw new RangeError(
      `El último peso del arete «${historia.arete}» trae un día que no es YYYY-MM-DD: «${ultimoPesoEn}».`,
    )
  }

  const ultimoPesoGramos = gramosDeTexto(ultimoPesoKilos)
  if (ultimoPesoGramos === null || ultimoPesoGramos <= 0n) {
    throw new RangeError(
      `El último peso del arete «${historia.arete}» no es un peso en kilos: «${ultimoPesoKilos}».`,
    )
  }

  const gananciaPorDiaGramos = gramosDeTexto(gananciaDiariaKilos)
  if (gananciaPorDiaGramos === null) {
    throw new RangeError(
      `La ganancia del arete «${historia.arete}» no son kilos por día: «${gananciaDiariaKilos}».`,
    )
  }

  return { ultimoPesoGramos, ultimoDia: ultimoPesoEn, gananciaPorDiaGramos }
}

/**
 * Compara el peso con lo que la curva del animal hacía esperar.
 *
 * Lo esperado es el último peso más la ganancia diaria por los días que
 * pasaron. La tolerancia es el mayor de `toleranciaDeCurvaKilos` y
 * `toleranciaDeCurvaProporcion` de lo esperado. Si el día del peso es anterior
 * al último pesaje, no se compara: no hay curva hacia atrás.
 */
function revisarCurva(
  peso: PesoEstable,
  curva: CurvaDeArete,
  resueltas: OpcionesResueltas,
): DudaDeFila | null {
  const diaDelPeso = diaEnMexico(peso.subioEn)
  if (diaDelPeso === null) {
    return null
  }

  const dias = diasEntre(curva.ultimoDia, diaDelPeso)
  if (dias === null || dias < 0) {
    return null
  }

  const esperado = curva.ultimoPesoGramos + curva.gananciaPorDiaGramos * BigInt(dias)
  if (esperado <= 0n) {
    return null
  }

  const real = gramosDeTexto(peso.kilos)
  if (real === null) {
    return null
  }

  const proporcional =
    (esperado * BigInt(Math.round(resueltas.toleranciaDeCurvaProporcion * 1000))) / 1000n
  const tolerancia =
    proporcional > resueltas.toleranciaDeCurvaGramos
      ? proporcional
      : resueltas.toleranciaDeCurvaGramos

  const diferencia = real - esperado
  if (absoluto(diferencia) <= tolerancia) {
    return null
  }

  const sentido = diferencia > 0n ? 'más' : 'menos'
  return {
    tipo: 'fuera-de-curva',
    detalle:
      `Se esperaban ${textoDeGramos(esperado)} kg ± ${textoDeGramos(tolerancia)} por el último peso ` +
      `del ${curva.ultimoDia}; llegó con ${peso.kilos} kg, ` +
      `${textoDeGramos(absoluto(diferencia))} kg ${sentido}.`,
  }
}

/**
 * Empareja cada peso con su animal y arma las filas candidatas de la sesión.
 *
 * No guarda nada: devuelve las filas y los aretes esperados que no se pesaron.
 * Es determinista: mismas entradas y mismas opciones dan las mismas filas.
 */
export function emparejarSesion(
  entrada: EntradaDeEmparejamiento,
  opciones: OpcionesDelEmparejador = {},
): ResultadoDeEmparejamiento {
  const resueltas = resolverOpciones(opciones)

  const pesos: readonly PesoConHora[] = [...entrada.pesos]
    .map((peso) => ({ peso, subidaMs: instanteValido(peso.subioEn) }))
    .sort((a, b) => a.subidaMs - b.subidaMs)

  const lecturas: readonly LecturaConHora[] = [...entrada.identidades]
    .map((lectura) => ({ lectura, ms: instanteValido(lectura.ocurridoEn) }))
    .sort((a, b) => a.ms - b.ms)

  const dudasPorPeso = new Map<number, DudaDeFila[]>()
  const identidadesPorPeso = new Map<number, LecturaDeIdentidad[]>()
  const sueltas: LecturaSuelta[] = []

  const dudasDe = (indice: number): DudaDeFila[] => {
    const actuales = dudasPorPeso.get(indice)
    if (actuales !== undefined) {
      return actuales
    }
    const nuevas: DudaDeFila[] = []
    dudasPorPeso.set(indice, nuevas)
    return nuevas
  }

  const identidadesDe = (indice: number): LecturaDeIdentidad[] => {
    const actuales = identidadesPorPeso.get(indice)
    if (actuales !== undefined) {
      return actuales
    }
    const nuevas: LecturaDeIdentidad[] = []
    identidadesPorPeso.set(indice, nuevas)
    return nuevas
  }

  /**
   * Voz: cada arete dicho va al peso cuya subida está más cerca dentro de su
   * ventana. El peso se guarda con la lista de lecturas que cayeron en él,
   * porque dos lecturas en la misma ventana son justo lo que hay que marcar.
   */
  const candidatosDeVoz = new Map<
    number,
    { readonly lectura: LecturaDeIdentidad; readonly distancia: number; readonly ms: number }[]
  >()

  for (const { lectura, ms } of lecturas) {
    if (lectura.fuente !== 'voz') {
      continue
    }

    const dentro: number[] = []
    pesos.forEach((candidato, indice) => {
      if (
        ms >= candidato.subidaMs - resueltas.adelantoDeVozMs &&
        ms <= candidato.subidaMs + resueltas.ventanaDeVozMs
      ) {
        dentro.push(indice)
      }
    })

    if (dentro.length === 0) {
      sueltas.push({
        lectura,
        detalle:
          `El arete ${lectura.arete} se dijo fuera de la ventana de cualquier peso: ` +
          'no hay ninguna subida cerca que le corresponda.',
      })
      continue
    }

    let elegido = -1
    let menorDistancia = Number.POSITIVE_INFINITY
    let segundaDistancia = Number.POSITIVE_INFINITY
    for (const indice of dentro) {
      const candidato = pesos[indice]
      if (candidato === undefined) {
        continue
      }
      const distancia = Math.abs(ms - candidato.subidaMs)
      if (distancia < menorDistancia) {
        segundaDistancia = menorDistancia
        menorDistancia = distancia
        elegido = indice
      } else if (distancia < segundaDistancia) {
        segundaDistancia = distancia
      }
    }

    if (elegido < 0) {
      continue
    }

    /**
     * Dos pesos en la ventana del mismo arete solo dudan cuando de verdad
     * compiten: si el más cercano gana por más de `ambiguedadMs`, el otro
     * animal está lejos y no hay nada que revisar. Así un arete dicho en la
     * subida de su animal no se marca por tener al vecino dentro de la ventana.
     */
    if (dentro.length > 1 && segundaDistancia - menorDistancia <= resueltas.ambiguedadMs) {
      dudasDe(elegido).push({
        tipo: 'baja-confianza',
        detalle:
          `El arete ${lectura.arete} se oyó casi a la misma distancia de dos pesos: ` +
          'se pegó al más cercano, pero no se sabe con certeza a cuál pertenece.',
      })
    }

    /**
     * Un arete dentro de `adelantoDeVozMs`/`retrasoEsperadoMs` es el de su
     * animal. Uno que llega más tarde —pero todavía dentro de
     * `ventanaDeVozMs`— se pega al peso más cercano y se marca: también pudo
     * ser el arete del animal anterior dicho tarde.
     */
    const subidaElegida = pesos[elegido]?.subidaMs
    if (subidaElegida !== undefined && ms - subidaElegida > resueltas.retrasoEsperadoMs) {
      dudasDe(elegido).push({
        tipo: 'baja-confianza',
        detalle:
          `El arete ${lectura.arete} se dijo ${((ms - subidaElegida) / 1000).toFixed(1)} s ` +
          'después de que el animal subió: se pegó a ese peso, pero pudo ser de otro.',
      })
    }

    /**
     * El otro lado del corrimiento: un arete que se oye varios segundos antes
     * de la subida tampoco es el de ese animal. Es el del anterior, dicho tarde
     * cuando su peso no se pudo fijar. Sin esta marca, un corrimiento sostenido
     * deja filas limpias con el animal equivocado.
     */
    if (subidaElegida !== undefined && subidaElegida - ms > resueltas.adelantoEsperadoMs) {
      dudasDe(elegido).push({
        tipo: 'baja-confianza',
        detalle:
          `El arete ${lectura.arete} se dijo ${((subidaElegida - ms) / 1000).toFixed(1)} s ` +
          'antes de que este animal subiera: se pegó a este peso, pero pudo ser del anterior.',
      })
    }

    const lista = candidatosDeVoz.get(elegido) ?? []
    lista.push({ lectura, distancia: menorDistancia, ms })
    candidatosDeVoz.set(elegido, lista)
  }

  for (const [indice, lista] of candidatosDeVoz) {
    const ordenadas = [...lista].sort((a, b) => a.distancia - b.distancia || a.ms - b.ms)
    const elegida = ordenadas[0]
    if (elegida === undefined) {
      continue
    }

    const resto = ordenadas.slice(1)
    const mismas = resto.filter((candidata) => candidata.lectura.arete === elegida.lectura.arete)
    const distintas = resto.filter((candidata) => candidata.lectura.arete !== elegida.lectura.arete)

    identidadesDe(indice).push(elegida.lectura)

    if (mismas.length > 0) {
      dudasDe(indice).push({
        tipo: 'arete-repetido',
        detalle:
          `El arete ${elegida.lectura.arete} se dijo ${mismas.length + 1} veces para el mismo peso: ` +
          'se guarda una y se marca para que se revise.',
      })
    }

    if (distintas.length > 0) {
      const otros = distintas.map((candidata) => candidata.lectura.arete).join(', ')
      dudasDe(indice).push({
        tipo: 'baja-confianza',
        detalle:
          `Para este peso se oyeron varios aretes (${elegida.lectura.arete} y ${otros}): ` +
          `se pegó ${elegida.lectura.arete}, el más cercano en tiempo.`,
      })
      for (const candidata of distintas) {
        sueltas.push({
          lectura: candidata.lectura,
          detalle:
            `El arete ${candidata.lectura.arete} se dijo casi al mismo tiempo que otro en el ` +
            'mismo peso y no le tocó ninguno: puede ser de otro animal.',
        })
      }
    }

    if (elegida.lectura.confianza < resueltas.confianzaMinimaDeIdentidad) {
      dudasDe(indice).push({
        tipo: 'baja-confianza',
        detalle:
          `El arete ${elegida.lectura.arete} se entendió con confianza ` +
          `${elegida.lectura.confianza.toFixed(2)}; revísalo antes de darlo por bueno.`,
      })
    }
  }

  /**
   * RFID: la lectura del bastón va al siguiente peso estable. Una lectura que
   * cae cuando la báscula ya tenía un animal se marca: el bastón pudo leer al
   * que estaba arriba y no al que sigue.
   */
  for (const { lectura, ms } of lecturas) {
    if (lectura.fuente !== 'rfid') {
      continue
    }

    let indice = -1
    for (let actual = 0; actual < pesos.length; actual += 1) {
      const candidato = pesos[actual]
      if (candidato === undefined) {
        continue
      }
      if (candidato.subidaMs >= ms - resueltas.rfidToleraAntesMs) {
        indice = actual
        break
      }
    }

    const candidato = indice >= 0 ? pesos[indice] : undefined
    if (candidato === undefined || candidato.subidaMs - ms > resueltas.ventanaRfidMs) {
      sueltas.push({
        lectura,
        detalle:
          `La lectura del bastón ${lectura.arete} no tuvo un peso estable después ` +
          'dentro de la ventana: puede ser un animal que pasó de largo.',
      })
      continue
    }

    const identidades = identidadesDe(indice)
    const previa = identidades[0]
    const previaDelBaston = identidades.find((leida) => leida.fuente === 'rfid')

    /**
     * Dos lecturas del bastón con aretes distintos para el mismo peso: se
     * guarda la primera y la segunda sale suelta, igual que en la voz. El
     * arete que se pierde así sigue contando en la sesión (y en los esperados),
     * porque sí se leyó; lo que no se hace es pegarle el peso.
     */
    if (previaDelBaston !== undefined && previaDelBaston.arete !== lectura.arete) {
      dudasDe(indice).push({
        tipo: 'baja-confianza',
        detalle:
          `El bastón leyó dos aretes para el mismo peso (${previaDelBaston.arete} y ` +
          `${lectura.arete}): se pegó ${previaDelBaston.arete}, la primera lectura; no se ` +
          'sabe cuál vale.',
      })
      sueltas.push({
        lectura,
        detalle:
          `El arete ${lectura.arete} se leyó en el bastón después de otro arete en el mismo ` +
          'peso y no le tocó ninguno: puede ser de otro animal.',
      })
      continue
    }

    if (previaDelBaston !== undefined) {
      dudasDe(indice).push({
        tipo: 'arete-repetido',
        detalle:
          `El bastón leyó el arete ${lectura.arete} dos veces para el mismo peso: ` +
          'se guarda una y se marca para que se revise.',
      })
    } else {
      identidades.push(lectura)
      if (previa !== undefined && previa.arete !== lectura.arete) {
        dudasDe(indice).push({
          tipo: 'baja-confianza',
          detalle:
            `La voz dijo ${previa.arete} y el bastón leyó ${lectura.arete} para el mismo peso: ` +
            'no se sabe cuál vale.',
        })
      }
    }

    if (lectura.confianza < resueltas.confianzaMinimaDeIdentidad) {
      dudasDe(indice).push({
        tipo: 'baja-confianza',
        detalle:
          `El arete ${lectura.arete} se leyó con confianza ` +
          `${lectura.confianza.toFixed(2)}; revísalo antes de darlo por bueno.`,
      })
    }

    /**
     * El bastón pudo leer al animal que estaba arriba y no al que sigue. Se
     * marca solo cuando la lectura cae mientras el animal anterior todavía se
     * estaba pesando —entre su subida y el momento en que el número se fijó—,
     * que es cuando de verdad no se sabe a cuál de los dos leyó. Una lectura
     * después de eso es el flujo normal de la manga: el anterior ya se bajó.
     */
    const anterior = indice >= 1 ? pesos[indice - 1] : undefined
    if (anterior !== undefined) {
      const subidaAnterior = anterior.subidaMs
      const fijadoAnterior = Date.parse(anterior.peso.seFijoEn)
      if (ms >= subidaAnterior && ms <= fijadoAnterior) {
        dudasDe(indice).push({
          tipo: 'baja-confianza',
          detalle:
            `El bastón leyó ${lectura.arete} mientras el animal anterior todavía estaba en la ` +
            'báscula. Se pegó al siguiente peso, pero pudo ser el que estaba arriba.',
        })
      }
    }
  }

  const filas: FilaCandidata[] = []

  pesos.forEach((candidato, indice) => {
    const identidades = identidadesDe(indice)
    const dudas = [...dudasDe(indice)]
    const elegida = identidades[0]
    const arete = elegida === undefined ? null : elegida.arete

    if (arete === null) {
      dudas.push({
        tipo: 'sin-identidad',
        detalle:
          'El peso quedó sin arete porque no se oyó ni se leyó ninguna identidad. ' +
          'El peso se conserva; el animal lo pone el dueño.',
      })
    }

    /**
     * Si el peso anterior quedó sin arete, el arete de este peso pudo ser el del
     * anterior dicho tarde: en la manga los dos animales están a un paso y la
     * hora, sola, no los separa. No se cambia el arete ni se adivina; se marca
     * para que el dueño lo confirme con la mano en la manga.
     */
    const anterior = indice >= 1 ? pesos[indice - 1] : undefined
    const identidadesAnteriores = indice >= 1 ? identidadesDe(indice - 1) : []
    if (
      resueltas.avisarDeVecinoSinArete &&
      arete !== null &&
      anterior !== undefined &&
      identidadesAnteriores.length === 0 &&
      elegida !== undefined &&
      instanteValido(elegida.ocurridoEn) > anterior.subidaMs
    ) {
      dudas.push({
        tipo: 'baja-confianza',
        detalle:
          `El peso anterior quedó sin arete y el arete ${arete} se dijo después de que ese ` +
          'animal subió: puede ser el suyo dicho tarde, o el de este peso. Confírmalo.',
      })
    }

    if (candidato.peso.confianza < resueltas.confianzaMinimaDePeso) {
      dudas.push({
        tipo: 'baja-confianza',
        detalle:
          `El peso se leyó con confianza ${candidato.peso.confianza.toFixed(2)}; ` +
          'la pantalla no estaba del todo clara.',
      })
    }

    filas.push({
      peso: candidato.peso,
      arete,
      identidades,
      dudas,
      ocurridoEn: candidato.peso.subioEn,
    })
  })

  for (const suelta of sueltas) {
    filas.push({
      peso: null,
      arete: suelta.lectura.arete,
      identidades: [suelta.lectura],
      dudas: [{ tipo: 'identidad-sin-peso', detalle: suelta.detalle }],
      ocurridoEn: suelta.lectura.ocurridoEn,
    })
  }

  filas.sort((a, b) => instanteValido(a.ocurridoEn) - instanteValido(b.ocurridoEn))

  /** Un arete que aparece en más de una fila se marca en todas. */
  const vecesPorArete = new Map<string, number>()
  for (const fila of filas) {
    if (fila.arete === null) {
      continue
    }
    vecesPorArete.set(fila.arete, (vecesPorArete.get(fila.arete) ?? 0) + 1)
  }

  const curvas = new Map<string, CurvaDeArete | null>()
  for (const historia of entrada.historia ?? []) {
    if (historia.arete.trim().length === 0) {
      throw new RangeError('Una historia de arete viene con el arete vacío.')
    }
    if (curvas.has(historia.arete)) {
      throw new RangeError(`El arete «${historia.arete}» viene dos veces en la historia.`)
    }
    curvas.set(historia.arete, curvaDe(historia))
  }

  const esperadosDelDia = new Set<string>(entrada.esperados ?? [])

  const filasConDudas: FilaCandidata[] = filas.map((fila) => {
    const dudas = [...fila.dudas]

    if (fila.arete !== null) {
      const veces = vecesPorArete.get(fila.arete) ?? 0
      if (veces > 1 && !dudas.some((duda) => duda.tipo === 'arete-repetido')) {
        dudas.push({
          tipo: 'arete-repetido',
          detalle:
            `El arete ${fila.arete} aparece en ${veces} filas de la sesión: ` +
            'puede ser el mismo animal pesado dos veces o un arete mal dicho.',
        })
      }

      const curva = curvas.get(fila.arete)
      if (fila.peso !== null && curva !== null && curva !== undefined) {
        const duda = revisarCurva(fila.peso, curva, resueltas)
        if (duda !== null) {
          dudas.push(duda)
        }
      }

      /**
       * Un número que se oyó completo y creíble puede no ser de nadie: un dígito
       * mal oído que formó otro arete. La hora no lo delata; la lista del dueño
       * sí. Solo se avisa cuando de verdad hay lista y el arete no está en ella.
       */
      if (
        resueltas.avisarDeAreteNoEsperado &&
        fila.peso !== null &&
        esperadosDelDia.size > 0 &&
        !esperadosDelDia.has(fila.arete)
      ) {
        dudas.push({
          tipo: 'baja-confianza',
          detalle:
            `El arete ${fila.arete} no es de los que el dueño esperaba hoy: puede estar mal ` +
            'oído. El peso se conserva; confirma a qué animal pertenece.',
        })
      }
    }

    return { ...fila, dudas }
  })

  const conPeso = new Set<string>()
  const sinPeso = new Set<string>()
  for (const fila of filasConDudas) {
    if (fila.arete === null) {
      continue
    }
    if (fila.peso === null) {
      sinPeso.add(fila.arete)
    } else {
      conPeso.add(fila.arete)
    }
  }

  const esperadosSinPeso: EsperadoSinPeso[] = []
  const vistos = new Set<string>()
  for (const arete of entrada.esperados ?? []) {
    if (arete.trim().length === 0) {
      throw new RangeError('Un arete esperado viene vacío.')
    }
    if (vistos.has(arete) || conPeso.has(arete)) {
      continue
    }
    vistos.add(arete)

    if (sinPeso.has(arete)) {
      esperadosSinPeso.push({
        arete,
        motivo: 'lectura-sin-peso',
        detalle:
          `El arete ${arete} se oyó o se leyó, pero no se le emparejó ningún peso. ` +
          'Es un hueco de pesaje: no es una baja.',
      })
    } else {
      esperadosSinPeso.push({
        arete,
        motivo: 'sin-lectura',
        detalle:
          `El arete ${arete} se esperaba y no se oyó ni se leyó en la sesión. ` +
          'Es un hueco de pesaje: no es una baja.',
      })
    }
  }

  return { filas: filasConDudas, esperadosSinPeso }
}
