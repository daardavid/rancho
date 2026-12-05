import { decodificarBytes } from './bytes'
import { normalizarAKilos, type UnidadDePeso } from './kilos'
import { crearLecturaDePeso, type LecturaDePeso, type TipoDePeso } from './lectura'
import {
  textoAConBytes,
  textoDeFinDeLinea,
  type PerfilDeBascula,
  type PerfilValidado,
} from './perfil'

/**
 * El intérprete: perfiles adentro, pesos afuera.
 *
 * Recibe bytes tal como llegan del aparato (en pedazos, sin que los mensajes
 * respeten los pedidos) y entrega dos cosas separadas:
 *
 * - `lecturas`: pesos que se pueden anotar. Solo una lectura **estable** que
 *   llegó por conexión de datos sale aquí, y sale como `measured`.
 * - `descartes`: lo que no se convierte en peso, con el motivo. Bytes basura,
 *   mensajes cortados, mensajes sin peso, unidades que el perfil no reconoce,
 *   lecturas negativas o de cero, y lecturas inestables.
 *
 * Una lectura inestable **no** es una `LecturaDePeso` ni con calidad baja: va
 * en `descartes` con `motivo: 'inestable'` y su texto en `lecturaInestable`,
 * para que quien la lea pueda mostrar el peso que se mueve sin que se confunda
 * con un peso anotable.
 *
 * El intérprete no lee el reloj por su cuenta: recibe la hora de quien lo usa
 * (`reloj`), para que la misma trama con la misma hora dé el mismo resultado.
 */

export const MOTIVOS_DE_DESCARTE = [
  'mensaje-vacio',
  'no-coincide',
  'sin-peso',
  'unidad-desconocida',
  'peso-invalido',
  'inestable',
  'incompleto',
  'demasiado-largo',
] as const

export type MotivoDeDescarte = (typeof MOTIVOS_DE_DESCARTE)[number]

/** Una lectura que el indicador dio, todavía sin decidir si es anotable. */
export type PesoDelMensaje = {
  readonly kilos: string
  readonly unidadOriginal: UnidadDePeso
  readonly magnitudOriginal: string
  readonly estable: boolean
  readonly tipoDePeso: TipoDePeso | null
}

/** Lo que el perfil no alcanzó a convertir en peso. */
export type Descarte = {
  readonly motivo: MotivoDeDescarte
  /** El texto del mensaje, acotado. No es un peso. */
  readonly mensaje: string
  readonly detalle: string
  /**
   * Solo en `motivo: 'inestable'`: el peso que se estaba moviendo. Es un dato
   * para mostrar, nunca para anotar.
   */
  readonly lecturaInestable?: {
    readonly kilos: string
    readonly unidadOriginal: UnidadDePeso
    readonly magnitudOriginal: string
    readonly ocurridoEn: string
  }
}

export type ResultadoDeInterpretacion = {
  readonly lecturas: readonly LecturaDePeso[]
  readonly descartes: readonly Descarte[]
}

export type OpcionesDelInterprete = {
  /** Referencia opaca del aparato. El intérprete no sabe de marcas. */
  readonly referenciaInstrumento: string
  /** Hora de la lectura. Se inyecta para que el resultado sea reproducible. */
  readonly reloj: () => Date
}

export type Interprete = {
  /** Procesa bytes y devuelve lo completo que ya se pudo leer. */
  readonly empujar: (bytes: Uint8Array) => ResultadoDeInterpretacion
  /**
   * Cierra la lectura: lo que quedó a medias se cuenta como `incompleto`.
   * Después de esto el intérprete queda listo para otra conexión.
   */
  readonly terminar: () => ResultadoDeInterpretacion
}

/** Un mensaje no es más grande que esto; lo que pasa es basura sin fin de línea. */
const LARGO_MAXIMO_DE_MENSAJE = 4096
const LARGO_MAXIMO_DE_TEXTO_EN_DESCARTE = 120

function acotar(texto: string): string {
  return texto.length <= LARGO_MAXIMO_DE_TEXTO_EN_DESCARTE
    ? texto
    : `${texto.slice(0, LARGO_MAXIMO_DE_TEXTO_EN_DESCARTE)}…`
}

type AnalisisDelMensaje =
  | { readonly tipo: 'peso'; readonly peso: PesoDelMensaje }
  | { readonly tipo: 'descarte'; readonly descarte: Descarte }

type Contexto = {
  readonly perfil: PerfilDeBascula
  readonly patron: RegExp
}

function descarte(motivo: MotivoDeDescarte, mensaje: string, detalle: string): AnalisisDelMensaje {
  return { tipo: 'descarte', descarte: { motivo, mensaje: acotar(mensaje), detalle } }
}

function unidadDelMensaje(
  contexto: Contexto,
  grupos: Record<string, string | undefined>,
): UnidadDePeso | null {
  const { unidad } = contexto.perfil.formato

  if (unidad.tipo === 'fija') {
    return unidad.unidad
  }

  const texto = grupos[unidad.grupo]
  if (texto === undefined) {
    return null
  }

  const buscado = texto.trim().toLowerCase()
  const encontrado = unidad.valores.find((valor) => valor.texto.trim().toLowerCase() === buscado)
  return encontrado === undefined ? null : encontrado.unidad
}

function esEstable(contexto: Contexto, grupos: Record<string, string | undefined>): boolean {
  const { estable } = contexto.perfil.formato

  if (estable.tipo === 'siempre') {
    return true
  }

  const texto = grupos[estable.grupo]
  if (texto === undefined) {
    return false
  }

  const buscado = texto.trim()
  return estable.valoresEstables.some((valor) => valor.trim() === buscado)
}

function tipoDePeso(
  contexto: Contexto,
  grupos: Record<string, string | undefined>,
): TipoDePeso | null {
  const { netoBruto } = contexto.perfil.formato

  if (netoBruto.tipo === 'no-lo-dice') {
    return null
  }

  const texto = grupos[netoBruto.grupo]
  if (texto === undefined) {
    return null
  }

  const buscado = texto.trim()
  if (netoBruto.valoresNeto.some((valor) => valor.trim() === buscado)) {
    return 'neto'
  }
  if (netoBruto.valoresBruto.some((valor) => valor.trim() === buscado)) {
    return 'bruto'
  }

  /** El indicador dijo algo que el perfil no sabe leer. No se adivina. */
  return null
}

function analizarMensaje(contexto: Contexto, mensaje: string): AnalisisDelMensaje {
  if (mensaje.trim().length === 0) {
    return descarte('mensaje-vacio', '', 'El indicador mandó un mensaje sin contenido.')
  }

  contexto.patron.lastIndex = 0
  const coincidencia = contexto.patron.exec(mensaje)

  if (coincidencia === null || coincidencia.groups === undefined) {
    return descarte('no-coincide', mensaje, 'El mensaje no coincide con lo que el perfil espera.')
  }

  const grupos = coincidencia.groups
  const magnitud = grupos.peso

  if (magnitud === undefined) {
    return descarte('sin-peso', mensaje, 'El mensaje no trae un peso.')
  }

  const unidad = unidadDelMensaje(contexto, grupos)
  if (unidad === null) {
    return descarte('unidad-desconocida', mensaje, 'El mensaje no dice una unidad que el perfil reconozca.')
  }

  const kilos = normalizarAKilos(magnitud, unidad)
  if (!kilos.ok) {
    return descarte('peso-invalido', mensaje, kilos.detalle)
  }

  return {
    tipo: 'peso',
    peso: {
      kilos: kilos.kilos,
      unidadOriginal: unidad,
      magnitudOriginal: magnitud,
      estable: esEstable(contexto, grupos),
      tipoDePeso: tipoDePeso(contexto, grupos),
    },
  }
}

function separadorEnTexto(perfil: PerfilDeBascula): string {
  const separador = perfil.formato.separadorDeMensajes

  if (separador.tipo === 'fin-de-linea') {
    return textoDeFinDeLinea(perfil.conexion.finDeLinea)
  }
  if (separador.tipo === 'ninguno') {
    return ''
  }

  return decodificarBytes(textoAConBytes(separador.caracter))
}

type Acumulador = { lecturas: LecturaDePeso[]; descartes: Descarte[] }

/**
 * Crea el intérprete de un perfil ya validado.
 *
 * El perfil tiene que salir de `validarPerfil` / `parsearPerfil`: así el
 * patrón compila y los grupos que el formato nombra existen.
 */
export function crearInterprete(perfil: PerfilValidado, opciones: OpcionesDelInterprete): Interprete {
  const contexto: Contexto = {
    perfil,
    patron: new RegExp(perfil.formato.peso.patron, 'u'),
  }
  const separador = separadorEnTexto(perfil)

  let pendiente = ''

  const procesar = (mensaje: string, acumulado: Acumulador): void => {
    const analisis = analizarMensaje(contexto, mensaje)

    if (analisis.tipo === 'descarte') {
      acumulado.descartes.push(analisis.descarte)
      return
    }

    const { peso } = analisis

    if (!peso.estable) {
      acumulado.descartes.push({
        motivo: 'inestable',
        mensaje: acotar(mensaje),
        detalle: 'El indicador todavía no marca estable; no se anota como peso.',
        lecturaInestable: {
          kilos: peso.kilos,
          unidadOriginal: peso.unidadOriginal,
          magnitudOriginal: peso.magnitudOriginal,
          ocurridoEn: opciones.reloj().toISOString(),
        },
      })
      return
    }

    acumulado.lecturas.push(
      crearLecturaDePeso({
        kilos: peso.kilos,
        unidadOriginal: peso.unidadOriginal,
        magnitudOriginal: peso.magnitudOriginal,
        ocurridoEn: opciones.reloj().toISOString(),
        estable: true,
        tipoDePeso: peso.tipoDePeso,
        referenciaInstrumento: opciones.referenciaInstrumento,
        origen: 'conexion-de-datos',
      }),
    )
  }

  const descartarAcumulado = (acumulado: Acumulador): void => {
    if (pendiente.length === 0) {
      return
    }

    acumulado.descartes.push({
      motivo: 'demasiado-largo',
      mensaje: acotar(pendiente),
      detalle: 'Lo acumulado pasó el tamaño de un mensaje y no se reconoció como peso.',
    })
    pendiente = ''
  }

  const empujar = (bytes: Uint8Array): ResultadoDeInterpretacion => {
    const acumulado: Acumulador = { lecturas: [], descartes: [] }

    pendiente += decodificarBytes(bytes)

    if (separador === '') {
      /**
       * Sin separador, el mensaje se reconoce por su patrón y no por su final.
       * Se intenta con todo lo acumulado; si no coincide, se espera más.
       */
      if (pendiente.length > LARGO_MAXIMO_DE_MENSAJE) {
        descartarAcumulado(acumulado)
        return acumulado
      }

      contexto.patron.lastIndex = 0
      if (contexto.patron.test(pendiente)) {
        const mensaje = pendiente
        pendiente = ''
        procesar(mensaje, acumulado)
      }

      return acumulado
    }

    let corte = pendiente.indexOf(separador)
    while (corte >= 0) {
      const mensaje = pendiente.slice(0, corte)
      pendiente = pendiente.slice(corte + separador.length)

      if (mensaje.length > LARGO_MAXIMO_DE_MENSAJE) {
        acumulado.descartes.push({
          motivo: 'demasiado-largo',
          mensaje: acotar(mensaje),
          detalle: 'El mensaje pasó el tamaño máximo y no se reconoció como peso.',
        })
      } else {
        procesar(mensaje, acumulado)
      }

      corte = pendiente.indexOf(separador)
    }

    if (pendiente.length > LARGO_MAXIMO_DE_MENSAJE) {
      descartarAcumulado(acumulado)
    }

    return acumulado
  }

  const terminar = (): ResultadoDeInterpretacion => {
    const acumulado: Acumulador = { lecturas: [], descartes: [] }

    if (pendiente.length > 0) {
      acumulado.descartes.push({
        motivo: 'incompleto',
        mensaje: acotar(pendiente),
        detalle: 'La conexión se cerró a media trama; no se entrega como peso.',
      })
      pendiente = ''
    }

    return acumulado
  }

  return { empujar, terminar }
}

/**
 * Atajo para una captura completa: procesa todos los bytes y cierra. Sirve
 * para probar una trama armada a mano y para el detector.
 */
export function interpretarDeUnaVez(
  perfil: PerfilValidado,
  bytes: Uint8Array,
  opciones: OpcionesDelInterprete,
): ResultadoDeInterpretacion {
  const interprete = crearInterprete(perfil, opciones)
  const primero = interprete.empujar(bytes)
  const segundo = interprete.terminar()

  return {
    lecturas: [...primero.lecturas, ...segundo.lecturas],
    descartes: [...primero.descartes, ...segundo.descartes],
  }
}

/** Los bytes de la pregunta del perfil, o `null` si el aparato no se pregunta. */
export function comandoDePeticion(perfil: PerfilDeBascula): Uint8Array | null {
  const { peticion } = perfil.formato
  return peticion.tipo === 'comando' ? textoAConBytes(peticion.comando) : null
}

/** Traduce el patrón del perfil a una expresión regular lista para usar. */
export function patronDelPerfil(perfil: PerfilDeBascula): RegExp {
  return new RegExp(perfil.formato.peso.patron, 'u')
}
