import { comandoDePeticion, codificarTexto, textoDeFinDeLinea } from '@rancho/captura'
import type { PerfilValidado } from '@rancho/captura'

import {
  decimalesDeGraduacion,
  esGraduacionMostrable,
  GRADUACIONES_VALIDAS,
  gramosDeKilosTexto,
  redondearAGraduacion,
  textoDeGramos,
} from './kilos.ts'
import { perfilDeEstilo, type EstiloDeBascula } from './perfiles.ts'

/**
 * Indicador de báscula emulado (R-54).
 *
 * Simula el aparato, no el cable: dado un instante devuelve los bytes que el
 * indicador mandaría en ese instante y, si se le pregunta, la contestación.
 * Es una **función del tiempo**: no guarda estado físico ni consume un
 * generador al avanzar, así que pedir dos veces el mismo instante da los
 * mismos bytes. El ruido sale de una mezcla de la semilla y el instante, no de
 * `Math.random()` ni del reloj, y por eso la misma semilla da la misma corrida
 * ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 *
 * Lo que simula, con el peso en gramos enteros:
 *
 * - un animal que sube: el peso oscila y el indicador todavía no marca
 *   estable;
 * - la plataforma se asienta y el indicador marca estable en el peso redondeado
 *   a su graduación;
 * - ruido de lectura, siempre dentro de la graduación cuando ya está estable;
 * - una tara configurada en la plataforma;
 * - un segundo animal que se sube mientras el primero sigue encima;
 * - el animal que se baja;
 * - el cable que se cae y vuelve;
 * - bytes basura que el intérprete tiene que descartar sin inventar un peso.
 *
 * El aparato no decide qué peso es del rancho: solo habla como hablaría el
 * indicador. Quien separa el peso anotable del que no lo es es el lector con el
 * intérprete de `@rancho/captura`.
 */

/** Un animal que se sube a la plataforma. */
export type AnimalEmulado = {
  readonly peso: string
  /** Cuándo empieza a subir, en milisegundos desde el inicio de la corrida. */
  readonly desdeMs: number
  readonly subidaMs?: number
}

/** El cable que se cae y vuelve. */
export type VentanaSinCable = {
  readonly enMs: number
  readonly duracionMs: number
}

export type OpcionesDelAparato = {
  readonly estilo: EstiloDeBascula
  /** Semilla del ruido. La misma semilla da la misma corrida. */
  readonly semilla: number
  /** Peso del animal, en kilos como texto (`"352.4"`). */
  readonly peso: string
  /** Graduación del indicador en gramos: una de `GRADUACIONES_VALIDAS`. */
  readonly graduacionGramos?: number
  /** Cada cuánto manda una trama un indicador de flujo, en ms. */
  readonly intervaloMs?: number
  /** Cada cuánto avanza el aparato, en ms. Tiene que dividir a `intervaloMs`. */
  readonly pasoMs?: number
  /** Lo que tarda el animal en subir. */
  readonly subidaMs?: number
  /** Lo que tarda la plataforma en asentarse después de la subida. */
  readonly asentamientoMs?: number
  /** Cuándo se baja el animal; `null` es que ya no se baja. */
  readonly bajadaEnMs?: number | null
  /** Un segundo animal que se sube mientras el primero sigue encima. */
  readonly segundoAnimal?: AnimalEmulado | null
  /** Ventana en la que el cable está desconectado. */
  readonly desconexion?: VentanaSinCable | null
  /** Probabilidad de que una trama salga como basura, de 0 a 1. */
  readonly probabilidadDeBasura?: number
  /** Cuánto dura la corrida. */
  readonly duracionMs?: number
  /** Tara configurada en la plataforma, en kilos como texto. Se suma a lo que muestra. */
  readonly tara?: string
  /** Lo que el paquete dice del peso: `neto` o `bruto`. Solo lo dice ese estilo. */
  readonly tipoDePeso?: 'neto' | 'bruto'
}

export type AparatoEmulado = {
  readonly estilo: EstiloDeBascula
  readonly perfil: PerfilValidado
  readonly pasoMs: number
  readonly intervaloMs: number
  readonly duracionMs: number
  readonly graduacionGramos: number
  /** Los bytes que el indicador manda en ese instante. Vacío si no le toca. */
  readonly tramasEn: (ms: number) => readonly Uint8Array[]
  /** Los bytes que contesta a lo que le llegó. Vacío si no contesta nada. */
  readonly recibir: (bytes: Uint8Array, ms: number) => readonly Uint8Array[]
  /** Si en ese instante el cable está caído. */
  readonly cableCaido: (ms: number) => boolean
}

const PASO_POR_OMISION = 25
const INTERVALO_POR_OMISION = 100
const SUBIDA_POR_OMISION = 300
const ASENTAMIENTO_POR_OMISION = 250
const GRADUACION_POR_OMISION = 500
const MAXIMO_SEMILLA = 0xffff_ffff
const DOS_PI = Math.PI * 2

/** Mezcla entera de semilla, instante y canal: un número en `[0, 1)`. */
function ruido(semilla: number, ms: number, canal: number): number {
  let mezcla = (semilla >>> 0) ^ Math.imul(ms | 0, 0x9e3779b1) ^ Math.imul(canal | 0, 0x85ebca6b)
  mezcla = Math.imul(mezcla ^ (mezcla >>> 16), 0x7feb352d)
  mezcla = Math.imul(mezcla ^ (mezcla >>> 15), 0x846ca68b)
  mezcla ^= mezcla >>> 16
  return (mezcla >>> 0) / 4294967296
}

/** Ruido en `[-1, 1)`. */
function ruidoConSigno(semilla: number, ms: number, canal: number): number {
  return ruido(semilla, ms, canal) * 2 - 1
}

/** Suaviza un avance de 0 a 1 para que la subida no empiece de golpe. */
function suavizar(avance: number): number {
  const acotado = Math.min(1, Math.max(0, avance))
  return acotado * acotado * (3 - 2 * acotado)
}

type AnimalEnPlataforma = {
  readonly gramos: bigint
  readonly desdeMs: number
  readonly subidaMs: number
  readonly asentamientoMs: number
  readonly bajadaEnMs: number | null
  readonly canal: number
}

type PesoFisico = {
  readonly gramos: number
  readonly estable: boolean
}

/**
 * Lo que ese animal aporta a la plataforma en ese instante.
 *
 * Mientras sube o se asienta el indicador no puede decir que está estable: el
 * animal todavía se mueve. Solo cuando la plataforma ya se quedó quieta el
 * aporte es exacto y estable.
 */
function aporteDelAnimal(
  animal: AnimalEnPlataforma,
  ms: number,
  semilla: number,
  graduacion: number,
): PesoFisico {
  const peso = Number(animal.gramos)

  if (ms < animal.desdeMs) {
    return { gramos: 0, estable: true }
  }

  const desde = ms - animal.desdeMs
  const frecuencia = 1.2 + 1.1 * ruido(semilla, 11, animal.canal)
  const fase = DOS_PI * ruido(semilla, 12, animal.canal)
  const temblor = 0.01 + 0.02 * ruido(semilla, 13, animal.canal)
  const oscilacion = (amplitud: number): number =>
    amplitud * Math.sin((DOS_PI * frecuencia * desde) / 1000 + fase)

  if (animal.bajadaEnMs !== null && ms >= animal.bajadaEnMs) {
    const bajando = ms - animal.bajadaEnMs
    const avance = bajando / animal.subidaMs
    if (avance >= 1) {
      return { gramos: 0, estable: true }
    }
    const base = peso * (1 - suavizar(avance))
    const ruidoDeLectura = ruidoConSigno(semilla, ms, animal.canal + 40) * graduacion
    return {
      gramos: base + oscilacion(peso * temblor * (1 - avance)) + ruidoDeLectura,
      estable: false,
    }
  }

  if (desde < animal.subidaMs) {
    const avance = desde / animal.subidaMs
    const base = peso * suavizar(avance)
    const ruidoDeLectura = ruidoConSigno(semilla, ms, animal.canal + 20) * graduacion * 1.5
    return {
      gramos: base + oscilacion(peso * temblor * (1 - avance)) + ruidoDeLectura,
      estable: false,
    }
  }

  const asentando = desde - animal.subidaMs
  if (asentando < animal.asentamientoMs) {
    const avance = asentando / animal.asentamientoMs
    const ruidoDeLectura = ruidoConSigno(semilla, ms, animal.canal + 30) * graduacion * 0.6
    return {
      gramos: peso + oscilacion(peso * temblor * (1 - avance)) + ruidoDeLectura,
      estable: false,
    }
  }

  return { gramos: peso, estable: true }
}

/** Bytes de una línea de basura: signos y números que no arman una trama. */
function basuraDe(semilla: number, ms: number, canal: number): string {
  const alfabeto = '%&/()=?¿*+-.0123456789'
  const largo = 3 + Math.floor(ruido(semilla, ms, canal) * 14)
  let texto = ''
  for (let indice = 0; indice < largo; indice += 1) {
    const posicion = Math.floor(ruido(semilla, ms, canal * 100 + indice) * alfabeto.length)
    texto += alfabeto.charAt(Math.min(posicion, alfabeto.length - 1))
  }
  return texto
}

function exigeEntero(valor: number, nombre: string, minimo: number, maximo: number): void {
  if (!Number.isInteger(valor) || valor < minimo || valor > maximo) {
    throw new RangeError(`${nombre} debe ser un entero entre ${minimo} y ${maximo}; recibí ${valor}`)
  }
}

/**
 * Crea el aparato emulado de un estilo.
 *
 * Los formatos son los de `perfiles.ts`: aquí solo se arman las tramas que ese
 * perfil entiende.
 */
export function crearAparatoEmulado(opciones: OpcionesDelAparato): AparatoEmulado {
  const perfil = perfilDeEstilo(opciones.estilo)
  const conexion = perfil.conexion
  const finDeLinea = textoDeFinDeLinea(conexion.finDeLinea)

  exigeEntero(opciones.semilla, 'La semilla', 0, MAXIMO_SEMILLA)

  const pasoMs = opciones.pasoMs ?? PASO_POR_OMISION
  const intervaloMs = opciones.intervaloMs ?? INTERVALO_POR_OMISION
  const subidaMs = opciones.subidaMs ?? SUBIDA_POR_OMISION
  const asentamientoMs = opciones.asentamientoMs ?? ASENTAMIENTO_POR_OMISION
  const graduacion = opciones.graduacionGramos ?? GRADUACION_POR_OMISION
  const bajadaEnMs = opciones.bajadaEnMs ?? null
  const segundoAnimal = opciones.segundoAnimal ?? null
  const desconexion = opciones.desconexion ?? null
  const probabilidadDeBasura = opciones.probabilidadDeBasura ?? 0.06
  const tipoDePeso = opciones.tipoDePeso ?? 'neto'

  exigeEntero(pasoMs, 'El paso', 1, 60_000)
  exigeEntero(intervaloMs, 'El intervalo', 1, 60_000)
  if (intervaloMs % pasoMs !== 0) {
    throw new RangeError(
      `El intervalo (${intervaloMs} ms) tiene que ser múltiplo del paso (${pasoMs} ms)`,
    )
  }
  exigeEntero(subidaMs, 'La subida', 1, 600_000)
  exigeEntero(asentamientoMs, 'El asentamiento', 0, 600_000)
  exigeEntero(graduacion, 'La graduación', 1, 1000)
  if (!esGraduacionMostrable(graduacion)) {
    throw new RangeError(
      `La graduación de ${graduacion} g no se puede mostrar en milésimas de kilo; usa una que divida a 1000, por ejemplo ${GRADUACIONES_VALIDAS.join(', ')} g`,
    )
  }
  if (probabilidadDeBasura < 0 || probabilidadDeBasura > 1) {
    throw new RangeError('La probabilidad de basura va de 0 a 1')
  }
  if (tipoDePeso === 'bruto' && opciones.tara === undefined) {
    throw new RangeError('Un peso bruto necesita que la plataforma traiga una tara')
  }
  if (tipoDePeso === 'neto' && opciones.tara !== undefined) {
    throw new RangeError(
      'Un peso neto no puede traer tara: si la plataforma la trae, el paquete tiene que decir bruto',
    )
  }

  const primerAnimal: AnimalEnPlataforma = {
    gramos: gramosDeKilosTexto(opciones.peso),
    desdeMs: 0,
    subidaMs,
    asentamientoMs,
    bajadaEnMs,
    canal: 1,
  }

  const animales: readonly AnimalEnPlataforma[] =
    segundoAnimal === null
      ? [primerAnimal]
      : [
          primerAnimal,
          {
            gramos: gramosDeKilosTexto(segundoAnimal.peso),
            desdeMs: segundoAnimal.desdeMs,
            subidaMs: segundoAnimal.subidaMs ?? subidaMs,
            asentamientoMs,
            bajadaEnMs: null,
            canal: 2,
          },
        ]

  const taraGramos = opciones.tara === undefined ? 0 : Number(gramosDeKilosTexto(opciones.tara))
  const decimales = decimalesDeGraduacion(graduacion)

  const duracionPorOmision =
    (bajadaEnMs === null ? 0 : bajadaEnMs + subidaMs) + asentamientoMs + subidaMs + 300
  const duracionMs = opciones.duracionMs ?? Math.max(duracionPorOmision, 1600)

  /** El peso que la plataforma muestra en ese instante, ya redondeado. */
  const mostrado = (ms: number): { readonly gramos: bigint; readonly estable: boolean } => {
    let total = 0
    let estable = true

    for (const animal of animales) {
      const aporte = aporteDelAnimal(animal, ms, opciones.semilla, graduacion)
      total += aporte.gramos
      estable &&= aporte.estable
    }

    /** Una plataforma vacía muestra cero: el ruido de la celda de carga no es un peso. */
    const conTara = Math.max(0, total) + taraGramos
    const redondeado = redondearAGraduacion(BigInt(Math.round(conTara)), graduacion)
    return { gramos: redondeado, estable }
  }

  const cableCaido = (ms: number): boolean =>
    desconexion !== null && ms >= desconexion.enMs && ms < desconexion.enMs + desconexion.duracionMs

  const conFinDeLinea = (cuerpo: string): Uint8Array => codificarTexto(`${cuerpo}${finDeLinea}`)

  /** Arma la trama del estilo; puede salir basura si a la semilla le toca. */
  const tramaEn = (ms: number, canal: number): Uint8Array | null => {
    if (ruido(opciones.semilla, ms, canal + 900) < probabilidadDeBasura) {
      return conFinDeLinea(basuraDe(opciones.semilla, ms, canal + 700))
    }

    const { gramos, estable } = mostrado(ms)
    const kilos = textoDeGramos(gramos, decimales)

    switch (opciones.estilo) {
      case 'flujo-continuo':
        return conFinDeLinea(`${estable ? 'Q' : 'M'},${kilos},kg`)
      case 'pregunta-respuesta':
        return conFinDeLinea(`${estable ? '=' : '~'}${kilos}kg`)
      case 'paquete-con-estable':
        return conFinDeLinea(`#W;${tipoDePeso === 'bruto' ? 'B' : 'N'};${kilos};kg;${estable ? 'Q' : 'M'}`)
    }
  }

  const tramasEn = (ms: number): readonly Uint8Array[] => {
    if (cableCaido(ms) || opciones.estilo === 'pregunta-respuesta' || ms % intervaloMs !== 0) {
      return []
    }
    const trama = tramaEn(ms, 1)
    return trama === null ? [] : [trama]
  }

  const comando = comandoDePeticion(perfil)
  let pendienteRecibido = ''

  const recibir = (bytes: Uint8Array, ms: number): readonly Uint8Array[] => {
    if (comando === null || cableCaido(ms)) {
      return []
    }

    pendienteRecibido += String.fromCharCode(...bytes)
    const pregunta = String.fromCharCode(...comando)
    const respuestas: Uint8Array[] = []

    while (pendienteRecibido.includes(pregunta)) {
      pendienteRecibido = pendienteRecibido.slice(pendienteRecibido.indexOf(pregunta) + pregunta.length)
      const respuesta = tramaEn(ms, 2)
      if (respuesta !== null) {
        respuestas.push(respuesta)
      }
    }

    if (pendienteRecibido.length > 64) {
      pendienteRecibido = pendienteRecibido.slice(-64)
    }

    return respuestas
  }

  return {
    estilo: opciones.estilo,
    perfil,
    pasoMs,
    intervaloMs,
    duracionMs,
    graduacionGramos: graduacion,
    tramasEn,
    recibir,
    cableCaido,
  }
}
