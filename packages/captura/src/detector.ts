import { interpretarDeUnaVez } from './interprete'
import { normalizarAKilos, type UnidadDePeso } from './kilos'
import { FINES_DE_LINEA, type FinDeLinea, type PerfilValidado } from './perfil'

/**
 * El detector de perfil (R-55).
 *
 * Recibe los bytes que una báscula desconocida mandó —y, si se tiene, el peso
 * conocido que se puso en la plataforma— y ordena los perfiles que se le den
 * por qué tan bien explican esos bytes. No adivina un perfil que no está en la
 * lista y no inventa el formato de una marca: si ningún perfil explica la
 * captura, lo dice y no propone nada.
 *
 * Qué mira, y por qué:
 *
 * - **Cuántos mensajes traen un peso que el patrón reconoce.** Es la evidencia
 *   más fuerte: un perfil cuyo patrón casa con casi todas las tramas explica
 *   la captura; uno que no casa con ninguna, no.
 * - **Cuántas lecturas son estables.** Un indicador de verdad repite el mismo
 *   peso congelado mientras el animal está quieto; un patrón que solo casa por
 *   casualidad no produce lecturas estables.
 * - **Si el peso se repite.** Un indicador de flujo manda el mismo número
 *   varias veces por segundo.
 * - **Si los pesos se acercan al conocido,** cuando se dio uno. Comparar con
 *   un peso conocido es un supuesto del laboratorio: la tolerancia está abajo
 *   y el reporte la nombra.
 *
 * La velocidad del puerto **no** se puede deducir de los bytes: a destiempo,
 * los bytes ya llegan revueltos. Por eso el detector nunca elige una velocidad
 * por su cuenta; la propone a partir de la captura o del perfil y dice que no
 * la puede confirmar.
 *
 * El final de línea sí deja rastro en los bytes, así que se prueban los
 * comunes además del que declara el perfil. Cuando el que explica mejor la
 * captura no es el del perfil, el candidato lo reporta como un ajuste: cambia
 * la conexión, no el estilo.
 */

/** Velocidades que se probaron en el campo; no se deducen de los bytes. */
export const VELOCIDADES_COMUNES = [
  1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200,
] as const

/** Puntaje a partir del cual un perfil se propone como explicación. */
export const PUNTAJE_MINIMO = 50

/** Mensajes con peso que hacen falta para creer que un patrón explica la captura. */
export const MINIMO_DE_MENSAJES_CON_PESO = 2

/** Tolerancia mínima al comparar con el peso conocido: medio kilo. */
const TOLERANCIA_MINIMA_GRAMOS = 500n
/** Y dos partes por mil del conocido, para pesos grandes. */
const DIVISOR_DE_LA_TOLERANCIA_RELATIVA = 500n

/** Lo que la captura dice de los finales de línea; es lo que se ve, no un perfil. */
export type ResumenDeBytes = {
  readonly bytes: number
  readonly crlf: number
  readonly lf: number
  readonly cr: number
  /** El final de línea que más aparece; `ninguno` si no hay ninguno. */
  readonly predominante: FinDeLinea
}

export function resumirBytes(bytes: Uint8Array): ResumenDeBytes {
  let crlf = 0
  let lf = 0
  let cr = 0

  for (let indice = 0; indice < bytes.length; indice += 1) {
    const byte = bytes[indice]

    if (byte === 0x0d) {
      if (bytes[indice + 1] === 0x0a) {
        crlf += 1
        indice += 1
      } else {
        cr += 1
      }
    } else if (byte === 0x0a) {
      lf += 1
    }
  }

  const mayor = Math.max(crlf, lf, cr)
  const predominante: FinDeLinea =
    mayor === 0 ? 'ninguno' : crlf === mayor ? 'crlf' : lf === mayor ? 'lf' : 'cr'

  return { bytes: bytes.length, crlf, lf, cr, predominante }
}

/** Lo que ese perfil alcanzó a leer en la captura, sin decidir aún si sirve. */
export type SondeoDePerfil = {
  /** Mensajes que la captura trajo (sin contar lo que quedó a medias). */
  readonly mensajes: number
  /** Mensajes donde el patrón reconoció un peso, esté estable o no. */
  readonly mensajesConPeso: number
  /** Lecturas que el intérprete entregaría como `measured`. */
  readonly estables: number
  /** Peso que se estaba moviendo: cuenta como formato, no como peso anotable. */
  readonly inestables: number
  /** Los kilos distintos que se leyeron, en orden de aparición. */
  readonly valores: readonly string[]
  /** El peso que más se repitió, si alguno se repitió. */
  readonly masRepetido: { readonly kilos: string; readonly veces: number } | null
}

export type CandidatoDePerfil = {
  readonly id: string
  readonly nombre: string
  /** De 0 a 100, con un decimal. */
  readonly puntaje: number
  readonly sondeo: SondeoDePerfil
  /** El final de línea con el que se probó este candidato. */
  readonly finDeLineaDeLaPrueba: FinDeLinea
  /** El final de línea que el perfil declara, cuando la prueba usó otro. */
  readonly ajusteDeFinDeLinea: FinDeLinea | null
  /** Distancia al peso conocido; `null` si no se dio uno o no hubo pesos. */
  readonly distanciaAlPesoConocido: string | null
  /** Los motivos del puntaje, en español y en orden de importancia. */
  readonly motivos: readonly string[]
  /** El perfil como está escrito, para quien quiera ver o comparar el formato. */
  readonly perfil: PerfilValidado
}

export type ResultadoDelDetector = {
  /** Todos los perfiles probados, de mejor a peor. */
  readonly candidatos: readonly CandidatoDePerfil[]
  /** El perfil que mejor explica los bytes; `null` si ninguno lo logra. */
  readonly propuesta: CandidatoDePerfil | null
  /** El peso conocido con el que se comparó, ya en kilos con tres decimales. */
  readonly pesoConocidoKilos: string | null
  /** Tolerancia usada al comparar, en kilos con tres decimales. */
  readonly toleranciaKilos: string | null
  /** Por qué no hay propuesta. `null` cuando sí la hay. */
  readonly motivoSinPropuesta: string | null
  /** Qué probar en el puerto con la propuesta; `null` si no hay propuesta. */
  readonly planDeConexion: PlanDeConexion | null
  /**
   * Si toca decir que la lectura por cámara es la salida. Hoy esa lectura no
   * existe: la propuesta es que llegue después.
   */
  readonly sugerirCamara: boolean
}

/**
 * Qué probar en el puerto cuando ya se tiene una propuesta.
 *
 * Los bytes no dicen la velocidad: a destiempo llegan revueltos, y una captura
 * no conserva los tiempos. Por eso la velocidad **no** se confirma desde los
 * bytes; se propone en un orden que ahorra intentos y se prueba en el aparato.
 * El final de línea sí lo dice la captura y por eso sí va confirmado.
 */
export type PlanDeConexion = {
  readonly finDeLinea: FinDeLinea
  /** Las velocidades a probar, en orden. La primera es la más probable. */
  readonly velocidades: readonly number[]
  /** Siempre `false`: el detector no puede afirmar la velocidad. */
  readonly velocidadConfirmada: false
  /** La velocidad que trae el archivo de captura, si se anotó. */
  readonly velocidadDelArchivo: number | null
  /** Si el perfil fija la velocidad, la que declara. */
  readonly velocidadDelPerfil: number | null
}

export type OpcionesDelDetector = {
  /** El peso que se puso en la báscula, en kilos como texto (`"352.4"`). */
  readonly pesoConocidoKilos?: string | undefined
  /** La velocidad con la que se grabó la captura. No se usa para puntuar. */
  readonly velocidadDeLaCaptura?: number | null | undefined
  readonly minimoDeMensajesConPeso?: number | undefined
  readonly puntajeMinimo?: number | undefined
}

const OPCIONES_DEL_SONDEO = {
  referenciaInstrumento: 'captura',
  /** Instante fijo: el detector no mira el reloj y la misma captura da lo mismo. */
  reloj: (): Date => new Date(0),
} as const

function sondear(perfil: PerfilValidado, bytes: Uint8Array): SondeoDePerfil {
  const resultado = interpretarDeUnaVez(perfil, bytes, OPCIONES_DEL_SONDEO)

  let mensajes = 0
  let mensajesConPeso = 0
  let inestables = 0
  const cuentas = new Map<string, number>()

  const contarValor = (kilos: string): void => {
    cuentas.set(kilos, (cuentas.get(kilos) ?? 0) + 1)
  }

  for (const descarte of resultado.descartes) {
    /** Lo que la conexión cortó a la mitad no es un mensaje del indicador. */
    if (descarte.motivo === 'incompleto') {
      continue
    }

    mensajes += 1

    if (descarte.motivo === 'inestable') {
      mensajesConPeso += 1
      inestables += 1
      if (descarte.lecturaInestable !== undefined) {
        contarValor(descarte.lecturaInestable.kilos)
      }
    } else if (descarte.motivo === 'peso-invalido') {
      /**
       * El patrón reconoció un peso y el peso no sirve (cero o negativo). Es
       * evidencia del formato, no de un pesaje.
       */
      mensajesConPeso += 1
    }
  }

  const estables = resultado.lecturas.length
  mensajes += estables
  mensajesConPeso += estables
  for (const lectura of resultado.lecturas) {
    contarValor(lectura.kilos)
  }

  let masRepetido: SondeoDePerfil['masRepetido'] = null
  for (const [kilos, veces] of cuentas) {
    if (veces > 1 && (masRepetido === null || veces > masRepetido.veces)) {
      masRepetido = { kilos, veces }
    }
  }

  return {
    mensajes,
    mensajesConPeso,
    estables,
    inestables,
    valores: [...cuentas.keys()],
    masRepetido,
  }
}

/** Gramos de un texto de kilos que ya salió del intérprete (`"352.500"`). */
function gramosDeKilosTexto(kilos: string): bigint {
  const partes = /^(\d+)\.(\d{3})$/.exec(kilos)
  if (partes === null) {
    return 0n
  }
  return BigInt(partes[1] ?? '0') * 1000n + BigInt(partes[2] ?? '0')
}

function textoDeGramos(gramos: bigint): string {
  const negativo = gramos < 0n
  const absoluto = negativo ? -gramos : gramos
  const enteros = absoluto / 1000n
  const milesimas = (absoluto % 1000n).toString().padStart(3, '0')
  return `${negativo ? '-' : ''}${enteros}.${milesimas}`
}

type PesoConocido = {
  readonly kilos: string
  readonly gramos: bigint
  readonly toleranciaGramos: bigint
}

function leerPesoConocido(texto: string | undefined): PesoConocido | null {
  if (texto === undefined || texto.trim() === '') {
    return null
  }

  const normalizado = normalizarAKilos(texto, 'kg')
  if (!normalizado.ok) {
    throw new RangeError(
      `El peso conocido no sirve: ${normalizado.detalle}. Escribe los kilos con punto decimal, por ejemplo 352.4.`,
    )
  }

  const gramos = gramosDeKilosTexto(normalizado.kilos)
  const relativa = gramos / DIVISOR_DE_LA_TOLERANCIA_RELATIVA
  const tolerancia = relativa > TOLERANCIA_MINIMA_GRAMOS ? relativa : TOLERANCIA_MINIMA_GRAMOS

  return { kilos: normalizado.kilos, gramos, toleranciaGramos: tolerancia }
}

function distanciaAlConocido(
  valores: readonly string[],
  conocido: PesoConocido,
): { readonly gramos: bigint | null; readonly acuerdo: number } {
  let minima: bigint | null = null

  for (const valor of valores) {
    const gramos = gramosDeKilosTexto(valor)
    const distancia = gramos >= conocido.gramos ? gramos - conocido.gramos : conocido.gramos - gramos
    if (minima === null || distancia < minima) {
      minima = distancia
    }
  }

  if (minima === null) {
    return { gramos: null, acuerdo: 0 }
  }

  const dentro = Number(minima) / Number(conocido.toleranciaGramos)
  return { gramos: minima, acuerdo: Math.max(0, 1 - Math.min(1, dentro)) }
}

type Puntuado = {
  readonly puntaje: number
  readonly motivos: readonly string[]
  readonly distancia: bigint | null
}

/**
 * El puntaje de un sondeo, de 0 a 100, con sus motivos.
 *
 * Las partes suman uno entre todas: qué tanto explica la captura (lo que más
 * pesa), si hay lecturas estables, si el peso se repite y, cuando se dio uno,
 * qué tanto se acercan los pesos al conocido. Se reparten distinto según haya
 * o no peso conocido, para que el puntaje siempre tenga el mismo techo.
 */
function puntuar(sondeo: SondeoDePerfil, conocido: PesoConocido | null): Puntuado {
  const motivos: string[] = []

  const fraccion =
    sondeo.mensajes === 0 ? 0 : sondeo.mensajesConPeso / sondeo.mensajes
  const evidencia = Math.min(1, sondeo.mensajesConPeso / 4)
  const explica = fraccion * evidencia

  const fraccionEstable =
    sondeo.mensajesConPeso === 0 ? 0 : sondeo.estables / sondeo.mensajesConPeso
  const repeticion =
    sondeo.mensajesConPeso === 0
      ? 0
      : (sondeo.masRepetido?.veces ?? 0) / sondeo.mensajesConPeso

  const distancia = conocido === null ? null : distanciaAlConocido(sondeo.valores, conocido)
  const acuerdo = distancia?.acuerdo ?? 0

  const partes =
    conocido === null
      ? 0.62 * explica + 0.23 * fraccionEstable + 0.15 * Math.min(1, repeticion)
      : 0.5 * explica + 0.15 * fraccionEstable + 0.1 * Math.min(1, repeticion) + 0.25 * acuerdo

  if (sondeo.mensajes === 0) {
    motivos.push('No se reconoció ni un mensaje completo con este perfil.')
  } else if (sondeo.mensajesConPeso === 0) {
    motivos.push(
      `Ninguno de los ${sondeo.mensajes} mensajes trae un peso que este perfil reconozca.`,
    )
  } else {
    motivos.push(
      `${sondeo.mensajesConPeso} de ${sondeo.mensajes} mensajes traen un peso que el patrón reconoce.`,
    )
    if (sondeo.estables === 0) {
      motivos.push('Ninguno de esos pesos llegó estable.')
    } else {
      const moviendose =
        sondeo.inestables === 0 ? '' : ` y ${sondeo.inestables} todavía se movían`
      motivos.push(`${sondeo.estables} de esos pesos llegaron estables${moviendose}.`)
    }
    if (sondeo.masRepetido !== null) {
      motivos.push(
        `El peso se repite: ${sondeo.masRepetido.kilos} kg salió ${sondeo.masRepetido.veces} veces.`,
      )
    }

    if (conocido !== null) {
      if (distancia === null || distancia.gramos === null) {
        motivos.push(`Ningún peso se puede comparar con el conocido (${conocido.kilos} kg).`)
      } else if (distancia.acuerdo > 0) {
        motivos.push(
          `El peso leído queda a ${textoDeGramos(distancia.gramos)} kg del conocido (${conocido.kilos} kg).`,
        )
      } else {
        motivos.push(
          `El peso leído no se acerca al conocido (${conocido.kilos} kg): queda a ${textoDeGramos(distancia.gramos)} kg.`,
        )
      }
    }
  }

  const puntaje = Math.round(partes * 1000) / 10
  return { puntaje, motivos, distancia: distancia?.gramos ?? null }
}

type Variante = {
  readonly perfil: PerfilValidado
  readonly fin: FinDeLinea
  /** El final de línea del perfil, cuando la prueba lo cambió. */
  readonly ajuste: FinDeLinea | null
}

function conFinDeLinea(
  perfil: PerfilValidado,
  fin: FinDeLinea,
  cambiaSeparador: boolean,
): PerfilValidado {
  return {
    ...perfil,
    conexion: { ...perfil.conexion, finDeLinea: fin },
    formato: {
      ...perfil.formato,
      separadorDeMensajes: cambiaSeparador
        ? { tipo: 'fin-de-linea' }
        : perfil.formato.separadorDeMensajes,
    },
  }
}

/**
 * Las pruebas que se le hacen a un perfil.
 *
 * Si el perfil separa por un carácter o ya fija un final de línea real, se
 * prueba tal cual y además con los otros finales comunes: una báscula puede
 * mandar LF donde el perfil espera CR LF, y eso no cambia el estilo.
 *
 * Si el perfil no fija ningún final (separa por patrón), se prueban los
 * comunes, que es justo lo que la captura puede revelar.
 */
function variantesDe(perfil: PerfilValidado): readonly Variante[] {
  const separador = perfil.formato.separadorDeMensajes
  const declarado = perfil.conexion.finDeLinea

  if (separador.tipo === 'caracter') {
    return [{ perfil, fin: declarado, ajuste: null }]
  }

  if (separador.tipo === 'fin-de-linea' && declarado !== 'ninguno') {
    const original: FinDeLinea = declarado
    const otros = FINES_DE_LINEA.filter((fin) => fin !== original && fin !== 'ninguno')
    return [
      { perfil, fin: original, ajuste: null },
      ...otros.map(
        (fin): Variante => ({
          perfil: conFinDeLinea(perfil, fin, false),
          fin,
          ajuste: original,
        }),
      ),
    ]
  }

  return [
    { perfil, fin: 'ninguno', ajuste: null },
    ...(['lf', 'cr', 'crlf'] as const).map(
      (fin): Variante => ({
        perfil: conFinDeLinea(perfil, fin, true),
        fin,
        ajuste: 'ninguno',
      }),
    ),
  ]
}

function comparar(izquierda: CandidatoDePerfil, derecha: CandidatoDePerfil): number {
  if (derecha.puntaje !== izquierda.puntaje) {
    return derecha.puntaje - izquierda.puntaje
  }

  /** Un perfil que no necesita ajustes explica mejor que uno que sí. */
  const ajustesIzquierda = izquierda.ajusteDeFinDeLinea === null ? 0 : 1
  const ajustesDerecha = derecha.ajusteDeFinDeLinea === null ? 0 : 1
  if (ajustesIzquierda !== ajustesDerecha) {
    return ajustesIzquierda - ajustesDerecha
  }

  return izquierda.id < derecha.id ? -1 : izquierda.id > derecha.id ? 1 : 0
}

function evaluarPerfil(
  perfil: PerfilValidado,
  bytes: Uint8Array,
  conocido: PesoConocido | null,
): CandidatoDePerfil {
  let mejor: {
    variante: Variante
    sondeo: SondeoDePerfil
    puntuado: Puntuado
  } | null = null

  for (const variante of variantesDe(perfil)) {
    const sondeo = sondear(variante.perfil, bytes)
    const puntuado = puntuar(sondeo, conocido)

    if (mejor === null || puntuado.puntaje > mejor.puntuado.puntaje) {
      mejor = { variante, sondeo, puntuado }
    }
  }

  /**
   * `variantesDe` nunca devuelve una lista vacía, así que esto no pasa; el
   * perfil se devuelve con puntaje cero en vez de romper.
   */
  if (mejor === null) {
    return {
      id: perfil.id,
      nombre: perfil.nombre,
      puntaje: 0,
      sondeo: {
        mensajes: 0,
        mensajesConPeso: 0,
        estables: 0,
        inestables: 0,
        valores: [],
        masRepetido: null,
      },
      finDeLineaDeLaPrueba: perfil.conexion.finDeLinea,
      ajusteDeFinDeLinea: null,
      distanciaAlPesoConocido: null,
      motivos: ['No se pudo probar este perfil.'],
      perfil,
    }
  }

  const motivos = [...mejor.puntuado.motivos]
  if (mejor.variante.ajuste !== null) {
    motivos.push(
      `Los bytes se explican mejor con fin de línea «${mejor.variante.fin}» que con «${mejor.variante.ajuste}».`,
    )
  }

  return {
    id: perfil.id,
    nombre: perfil.nombre,
    puntaje: mejor.puntuado.puntaje,
    sondeo: mejor.sondeo,
    finDeLineaDeLaPrueba: mejor.variante.fin,
    ajusteDeFinDeLinea: mejor.variante.ajuste,
    distanciaAlPesoConocido:
      mejor.puntuado.distancia === null ? null : textoDeGramos(mejor.puntuado.distancia),
    motivos,
    perfil,
  }
}

/**
 * Ordena los perfiles conocidos por qué tan bien explican los bytes y
 * devuelve, además, cuál se propone.
 *
 * Los perfiles tienen que venir ya validados (`validarPerfil` o
 * `parsearPerfil`): el detector usa el intérprete, que exige un patrón que
 * compile y grupos que existan.
 */
export function detectarPerfil(
  bytes: Uint8Array,
  perfiles: readonly PerfilValidado[],
  opciones: OpcionesDelDetector = {},
): ResultadoDelDetector {
  if (perfiles.length === 0) {
    throw new RangeError('No hay perfiles conocidos que probar contra la captura.')
  }

  const conocido = leerPesoConocido(opciones.pesoConocidoKilos)
  const velocidadDelArchivo = opciones.velocidadDeLaCaptura ?? null
  const minimo = opciones.minimoDeMensajesConPeso ?? MINIMO_DE_MENSAJES_CON_PESO
  const puntajeMinimo = opciones.puntajeMinimo ?? PUNTAJE_MINIMO

  const candidatos = perfiles
    .map((perfil) => evaluarPerfil(perfil, bytes, conocido))
    .sort(comparar)

  const mejor = candidatos[0] ?? null

  let propuesta: CandidatoDePerfil | null = null
  let motivoSinPropuesta: string | null = null

  if (mejor === null) {
    motivoSinPropuesta = 'No hay perfiles conocidos que probar contra la captura.'
  } else if (mejor.sondeo.mensajesConPeso < minimo) {
    motivoSinPropuesta =
      `Ningún perfil reconoce suficientes pesos: el que más se acerca es «${mejor.id}» ` +
      `con ${mejor.sondeo.mensajesConPeso} mensaje(s) con peso y hacen falta al menos ${minimo}.`
  } else if (mejor.puntaje < puntajeMinimo) {
    motivoSinPropuesta =
      `Ningún perfil explica la captura: el que más se acerca es «${mejor.id}» ` +
      `con ${mejor.puntaje} de 100 y hace falta ${puntajeMinimo}.`
  } else {
    propuesta = mejor
  }

  return {
    candidatos,
    propuesta,
    pesoConocidoKilos: conocido?.kilos ?? null,
    toleranciaKilos: conocido === null ? null : textoDeGramos(conocido.toleranciaGramos),
    motivoSinPropuesta,
    planDeConexion: propuesta === null ? null : planearConexion(propuesta, velocidadDelArchivo),
    sugerirCamara: propuesta === null,
  }
}

/**
 * Las velocidades a probar, en orden. Primero la del archivo, luego la del
 * perfil y al final las comunes que no se hayan probado; una báscula que ya
 * se grabó con una velocidad conocida casi siempre es esa.
 */
function planearConexion(
  propuesta: CandidatoDePerfil,
  velocidadDelArchivo: number | null,
): PlanDeConexion {
  const conexion = propuesta.perfil.conexion
  const velocidadDelPerfil = conexion.tipo === 'serial' ? conexion.baudRate : null

  const ordenadas: number[] = []
  const agregar = (velocidad: number | null): void => {
    if (velocidad !== null && !ordenadas.includes(velocidad)) {
      ordenadas.push(velocidad)
    }
  }

  agregar(velocidadDelArchivo)
  agregar(velocidadDelPerfil)
  for (const velocidad of VELOCIDADES_COMUNES) {
    agregar(velocidad)
  }

  return {
    finDeLinea: propuesta.finDeLineaDeLaPrueba,
    velocidades: ordenadas,
    velocidadConfirmada: false,
    velocidadDelArchivo,
    velocidadDelPerfil,
  }
}

/** La unidad con la que el detector compara el peso conocido. */
export const UNIDAD_DEL_PESO_CONOCIDO: UnidadDePeso = 'kg'
