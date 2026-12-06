import {
  comandoDePeticion,
  crearInterprete,
  escaparBytes,
  type Descarte,
  type LecturaDePeso,
  type PerfilValidado,
} from '@rancho/captura'

import { crearAparatoEmulado } from '../basculas/aparato.ts'
import { perfilDeEstilo, type EstiloDeBascula } from '../basculas/perfiles.ts'
import { hash } from './determinista.ts'
import type { Jornada, VacaDeJornada } from './jornada.ts'

/**
 * El panel del cable: los bytes de un indicador con RS-232 y lo que el
 * intérprete saca de ellos (R-70).
 *
 * La jornada (R-68) enseña la manga y las cámaras. Este archivo es la otra
 * mitad de la historia: **el cable**. Toma la misma sesión —los mismos animales,
 * los mismos pesos, los mismos instantes en que suben, se asientan y bajan— y
 * arma los bytes que mandaría un indicador de los tres estilos de R-54, para que
 * David vea el texto y el hexadecimal desplazándose con el reloj y, debajo, lo
 * que entrega el intérprete de R-53 con su perfil.
 *
 * Ver [INC-014](../../../../../docs/product/increments/INC-014-modo-jornada.md).
 *
 * Qué es de la verdad y qué es del laboratorio:
 * - **El animal, su arete y sus kilos** salen de la verdad de la corrida, tal
 *   como los trae el guion de la sesión.
 * - **Cuándo sube, cuándo se asienta y cuándo baja** sale del emulador de sesión
 *   de R-59, que es el mismo reloj con el que se mueve la cámara.
 * - **Cómo habla el indicador** sale de los perfiles de R-54: las tramas las
 *   arma `src/basculas/tramas.ts`, la misma pieza que usa el aparato emulado, así
 *   que los bytes del panel y los del aparato no pueden separarse.
 * - **La graduación del indicador** (1 g) es un supuesto del laboratorio, no una
 *   medida de campo: es la que deja que el cable y la pantalla del mismo peso
 *   digan el mismo número y se puedan comparar.
 *
 * El cable **no** copia las fallas de la cámara. El lodo tapa la pantalla que ve
 * el celular y eso no le pasa a un cable; los dos animales que suben juntos sí,
 * porque eso pesa en la plataforma. Lo que se compara entre cable y cámara es lo
 * que cada uno entregó del mismo animal, y cada uno con su calidad: el cable es
 * `measured` y la cámara es `observed`.
 *
 * Este archivo no toca el DOM, ni `three`, ni `node:`: se prueba con Vitest.
 */

/** La graduación con la que habla el indicador del panel, en gramos. */
export const GRADUACION_DEL_CABLE_GRAMOS = 1

/** Cada cuánto manda una trama un indicador de flujo, en milisegundos. */
export const INTERVALO_DE_TRAMA_MS = 100

/** Cada cuánto avanza el aparato del cable, en milisegundos. */
export const PASO_DE_TRAMA_MS = 25

/**
 * Cuánto se ve del cable en el panel: las últimas líneas y las últimas
 * lecturas. Un día de 100 animales son más de mil tramas y nadie lee un muro.
 */
export const LINEAS_VISIBLES = 18
export const LECTURAS_VISIBLES = 10

/** Una trama que el indicador mandó, con su instante de la jornada. */
export type LineaDelCable = {
  readonly indice: number
  /** Instante de la jornada, en milisegundos. */
  readonly ocurridoEnMs: number
  readonly animalId: string
  /** Los bytes tal como salieron del aparato. */
  readonly bytes: Uint8Array
  /** Los bytes con escapes (`Q,352.5,kg\r\n`), que es como se leen de un tirón. */
  readonly texto: string
  /** Los mismos bytes en hexadecimal y en mayúsculas, separados por espacio. */
  readonly hex: string
}

/** Una lectura que entregó el intérprete: siempre estable y siempre `measured`. */
export type LecturaDelCable = {
  readonly indice: number
  readonly ocurridoEnMs: number
  readonly animalId: string
  readonly lectura: LecturaDePeso
  /**
   * Cuántas tramas seguidas dijeron el mismo peso. Un indicador de flujo repite
   * el número congelado diez veces por segundo; el panel lo enseña una vez con su
   * cuenta, como el lector de R-54, en vez de llenar la lista con la misma línea.
   */
  readonly tramas: number
}

/** Lo que el intérprete no convirtió en peso, con su motivo de R-53. */
export type DescarteDelCable = {
  readonly indice: number
  readonly ocurridoEnMs: number
  readonly animalId: string
  readonly descarte: Descarte
}

/** Todo lo que el cable dijo en un día, con el estilo que se eligió. */
export type TrazaDelCable = {
  readonly estilo: EstiloDeBascula
  readonly perfil: PerfilValidado
  readonly graduacionGramos: number
  readonly lineas: readonly LineaDelCable[]
  readonly lecturas: readonly LecturaDelCable[]
  readonly descartes: readonly DescarteDelCable[]
}

export type OpcionesDeLaTraza = {
  /**
   * Graduación del indicador, en gramos. Por omisión 1 g: es la que hace que el
   * cable y la pantalla digan el mismo número para el mismo peso.
   */
  readonly graduacionGramos?: number
  readonly intervaloMs?: number
  readonly pasoMs?: number
  /** Probabilidad de que una trama salga como basura. Por omisión, ninguna. */
  readonly probabilidadDeBasura?: number
}

/** Los bytes en hexadecimal, en mayúsculas y separados por un espacio. */
export function hexadecimalDeBytes(bytes: Uint8Array): string {
  const partes: string[] = []
  for (const byte of bytes) {
    partes.push(byte.toString(16).padStart(2, '0').toUpperCase())
  }
  return partes.join(' ')
}

/**
 * Los tiempos de un animal en el cable, medidos desde que se sube.
 *
 * El aparato de R-54 sube en `subidaMs` y se asienta en `asentamientoMs`; para
 * que el cable y la pantalla se asienten en el mismo instante de la jornada, la
 * subida dura exactamente lo que tardó la sesión en asentarse y el asentamiento
 * del aparato queda en cero. Un animal que nunca se asentó (R-59) sube durante
 * todo su paso por la plataforma, así que el cable tampoco lo da por estable:
 * es el mismo animal moviéndose sobre la misma plataforma.
 */
type TiemposDelCable = {
  /** Instante de la jornada en que el animal se sube. */
  readonly desdeMs: number
  readonly subidaMs: number
  readonly bajadaEnMs: number
  /** El otro animal que ya estaba encima cuando éste subió, si lo hubo. */
  readonly segundoAnimal: { readonly peso: string; readonly desdeMs: number } | null
}

function tiemposDelCable(jornada: Jornada, vaca: VacaDeJornada): TiemposDelCable | null {
  const desdeMs = vaca.subeEn
  if (desdeMs === null) {
    return null
  }

  const asentado = vaca.seAsientaEn
  const bajaEn = vaca.bajaEn
  /** Si nunca se asentó, sube hasta que se va: así el cable no lo ve estable. */
  const finDeLaSubida = asentado ?? bajaEn ?? desdeMs + 3000
  const subidaMs = Math.max(1, finDeLaSubida - desdeMs)
  /**
   * Un animal que sí se asentó tiene su bajada después del asentamiento, y por
   * eso la bajada del aparato nunca cae dentro de la subida. Uno que **nunca**
   * se asentó sube hasta que se va: su bajada empieza justo donde termina la
   * subida, sin un milímetro de diferencia. Si se dejara `subidaMs + 1`, en el
   * instante exacto `ms === subidaMs` el aparato caería en el tramo estable y
   * el cable entregaría un peso `measured` de un animal que jamás se asentó.
   */
  const bajadaEnMs =
    asentado === null
      ? subidaMs
      : Math.max(subidaMs + 1, (bajaEn ?? finDeLaSubida) - desdeMs)

  /**
   * La falla «dos animales»: el que llegó primero se lleva la báscula y el otro
   * sube encima, así que el número de la plataforma es la suma. El emulador de
   * sesión lo dice con `consumidoPor` en el animal que **se sumó**, apuntando al
   * que se quedó con la báscula. Aquí se busca al revés: el que está en la
   * plataforma mira si alguien se le subió, y lo agrega con su peso de la verdad.
   */
  let segundoAnimal: TiemposDelCable['segundoAnimal'] = null
  for (const otra of jornada.vacas) {
    if (otra.consumidoPor !== vaca.id || otra.subeEn === null) {
      continue
    }
    const encima = otra.subeEn - desdeMs
    if (encima >= 0) {
      segundoAnimal = { peso: otra.kilos, desdeMs: encima }
      break
    }
  }

  return {
    desdeMs,
    subidaMs,
    bajadaEnMs,
    segundoAnimal,
  }
}

/**
 * La semilla del cable de un animal: sale de la semilla del día y del id, así que
 * el mismo día y el mismo animal dan siempre los mismos bytes, y dos animales no
 * sueltan la misma basura en el mismo instante.
 */
export function semillaDelCable(jornada: Jornada, animalId: string): number {
  return hash(`${String(jornada.semilla)}:cable:${animalId}`) >>> 0
}

/** Las tramas de un animal y lo que el intérprete hace con ellas. */
function trazarAnimal(
  jornada: Jornada,
  vaca: VacaDeJornada,
  perfil: PerfilValidado,
  estilo: EstiloDeBascula,
  opciones: Required<OpcionesDeLaTraza>,
  lineas: LineaDelCable[],
  lecturas: LecturaDelCable[],
  descartes: DescarteDelCable[],
): void {
  /**
   * El animal que se sumó a otro no tiene cable propio: su peso ya entró en la
   * suma que leyó el anfitrión. Armarle una conexión aparte inventaría una
   * plataforma que en la manga no existió.
   */
  if (vaca.consumidoPor !== null) {
    return
  }

  const tiempos = tiemposDelCable(jornada, vaca)
  if (tiempos === null) {
    return
  }

  /**
   * El cable del animal no pasa del final de la jornada: la vista no enseña
   * bytes de un día que ya se terminó. Si el último animal se lleva toda su
   * bajada encima del final, se corta ahí y el panel lo dice con sus totales.
   */
  const duracionDelAparato = tiempos.bajadaEnMs + tiempos.subidaMs + opciones.intervaloMs
  const duracionMs = Math.max(
    opciones.pasoMs,
    Math.min(duracionDelAparato, jornada.finMs - tiempos.desdeMs),
  )

  const aparato = crearAparatoEmulado({
    estilo,
    semilla: semillaDelCable(jornada, vaca.id),
    peso: vaca.kilos,
    graduacionGramos: opciones.graduacionGramos,
    intervaloMs: opciones.intervaloMs,
    pasoMs: opciones.pasoMs,
    subidaMs: tiempos.subidaMs,
    asentamientoMs: 0,
    bajadaEnMs: tiempos.bajadaEnMs,
    duracionMs,
    probabilidadDeBasura: opciones.probabilidadDeBasura,
    ...(tiempos.segundoAnimal === null
      ? {}
      : {
          segundoAnimal: {
            peso: tiempos.segundoAnimal.peso,
            desdeMs: tiempos.segundoAnimal.desdeMs,
          },
        }),
  })

  /**
   * La hora de cada lectura es el instante de la jornada, no el del reloj de la
   * pared: es lo que hace que la misma trama dé el mismo resultado en la prueba
   * y en la vista.
   */
  let instante = tiempos.desdeMs
  const interprete = crearInterprete(perfil, {
    referenciaInstrumento: `cable-${estilo}`,
    reloj: () => new Date(instante),
  })

  const comando = comandoDePeticion(perfil)
  const cadaMsDePeticion =
    perfil.formato.peticion.tipo === 'comando' ? perfil.formato.peticion.cadaMs : undefined

  /**
   * La última lectura de este animal. Un indicador de flujo repite el mismo peso
   * congelado diez veces por segundo; el panel lo enseña una vez y le cuenta las
   * tramas, como hace el lector de R-54, en vez de apilar la misma línea.
   */
  let ultima: LecturaDelCable | null = null

  const anotarLectura = (momento: number, lectura: LecturaDePeso): void => {
    if (ultima !== null && ultima.lectura.kilos === lectura.kilos) {
      const contada: LecturaDelCable = { ...ultima, tramas: ultima.tramas + 1 }
      lecturas[lecturas.length - 1] = contada
      ultima = contada
      return
    }

    const nueva: LecturaDelCable = {
      indice: lecturas.length,
      ocurridoEnMs: momento,
      animalId: vaca.id,
      lectura,
      tramas: 1,
    }
    lecturas.push(nueva)
    ultima = nueva
  }

  const anotar = (bytes: readonly Uint8Array[], momento: number): void => {
    instante = momento
    for (const trama of bytes) {
      lineas.push({
        indice: lineas.length,
        ocurridoEnMs: momento,
        animalId: vaca.id,
        bytes: trama,
        texto: escaparBytes(trama),
        hex: hexadecimalDeBytes(trama),
      })

      const resultado = interprete.empujar(trama)
      for (const lectura of resultado.lecturas) {
        anotarLectura(momento, lectura)
      }
      for (const descarte of resultado.descartes) {
        descartes.push({
          indice: descartes.length,
          ocurridoEnMs: momento,
          animalId: vaca.id,
          descarte,
        })
      }
    }
  }

  for (let local = 0; local <= duracionMs; local += opciones.pasoMs) {
    const momento = tiempos.desdeMs + local

    /**
     * Un indicador de pregunta y respuesta no manda nada si nadie le pregunta:
     * el panel pregunta como lo hace el lector de R-54, cada `cadaMs`.
     */
    if (comando !== null && cadaMsDePeticion !== undefined) {
      if (local % cadaMsDePeticion === 0) {
        anotar(aparato.recibir(comando, local), momento)
      }
      continue
    }

    anotar(aparato.tramasEn(local), momento)
  }

  /** Lo que quedó a medias al irse el animal no es un peso. */
  instante = tiempos.desdeMs + duracionMs
  for (const descarte of interprete.terminar().descartes) {
    descartes.push({
      indice: descartes.length,
      ocurridoEnMs: instante,
      animalId: vaca.id,
      descarte,
    })
  }
}

/**
 * Arma la traza del cable de un día completo.
 *
 * Recorre los animales en el orden en que pasaron. Un animal que nunca subió a
 * la plataforma —el que se regresó de la manga— no tiene bytes: no hubo peso
 * que mandar, y el panel no se lo inventa.
 */
export function construirTrazaDelCable(
  jornada: Jornada,
  estilo: EstiloDeBascula,
  opciones: OpcionesDeLaTraza = {},
): TrazaDelCable {
  const resueltas: Required<OpcionesDeLaTraza> = {
    graduacionGramos: opciones.graduacionGramos ?? GRADUACION_DEL_CABLE_GRAMOS,
    intervaloMs: opciones.intervaloMs ?? INTERVALO_DE_TRAMA_MS,
    pasoMs: opciones.pasoMs ?? PASO_DE_TRAMA_MS,
    probabilidadDeBasura: opciones.probabilidadDeBasura ?? 0,
  }

  const perfil = perfilDeEstilo(estilo)
  const lineas: LineaDelCable[] = []
  const lecturas: LecturaDelCable[] = []
  const descartes: DescarteDelCable[] = []

  for (const vaca of jornada.vacas) {
    trazarAnimal(jornada, vaca, perfil, estilo, resueltas, lineas, lecturas, descartes)
  }

  /**
   * Dos animales pueden pisarse en la plataforma (`dos-animales`), así que el
   * orden se fija por instante y no por animal. Es presentación: el intérprete
   * ya leyó las tramas en el orden en que salieron.
   */
  const porInstante = <T extends { readonly ocurridoEnMs: number; readonly indice: number }>(
    lista: T[],
  ): T[] => lista.sort((uno, otro) => uno.ocurridoEnMs - otro.ocurridoEnMs || uno.indice - otro.indice)

  return {
    estilo,
    perfil,
    graduacionGramos: resueltas.graduacionGramos,
    lineas: porInstante(lineas),
    lecturas: porInstante(lecturas),
    descartes: porInstante(descartes),
  }
}

/** Lo que el panel muestra del cable en un instante de la jornada. */
export type VentanaDelCable = {
  /** Las últimas tramas hasta ese instante, en orden. */
  readonly lineas: readonly LineaDelCable[]
  /** Las últimas lecturas hasta ese instante, en orden. */
  readonly lecturas: readonly LecturaDelCable[]
  /** Los últimos descartes hasta ese instante, en orden. */
  readonly descartes: readonly DescarteDelCable[]
  /** Cuántas tramas lleva el cable en total, para el contador del panel. */
  readonly totalDeLineas: number
  readonly totalDeLecturas: number
  readonly totalDeDescartes: number
  /** El instante que se está viendo, ya recortado a lo que hay. */
  readonly hastaMs: number
}

function recortarHasta<T extends { readonly ocurridoEnMs: number }>(
  lista: readonly T[],
  hastaMs: number,
): readonly T[] {
  let corte = lista.length
  while (corte > 0) {
    const anterior = lista[corte - 1]
    if (anterior === undefined || anterior.ocurridoEnMs <= hastaMs) {
      break
    }
    corte -= 1
  }
  return lista.slice(0, corte)
}

/**
 * La ventana del cable en un instante de la jornada.
 *
 * Antes del primer animal no hay nada que mostrar y el panel lo dice; después,
 * van entrando las tramas conforme el reloj las alcanza. Los totales son del día
 * completo, para que se vea cuánto falta y no parezca que el cable se acabó.
 */
export function ventanaDelCable(
  traza: TrazaDelCable,
  hastaMs: number,
  opciones: { readonly maximoDeLineas?: number; readonly maximoDeLecturas?: number } = {},
): VentanaDelCable {
  const maximoDeLineas = opciones.maximoDeLineas ?? LINEAS_VISIBLES
  const maximoDeLecturas = opciones.maximoDeLecturas ?? LECTURAS_VISIBLES

  const lineas = recortarHasta(traza.lineas, hastaMs)
  const lecturas = recortarHasta(traza.lecturas, hastaMs)
  const descartes = recortarHasta(traza.descartes, hastaMs)

  const cola = <T>(lista: readonly T[], maximo: number): readonly T[] =>
    maximo >= lista.length ? lista : lista.slice(lista.length - maximo)

  return {
    lineas: cola(lineas, maximoDeLineas),
    lecturas: cola(lecturas, maximoDeLecturas),
    descartes: cola(descartes, maximoDeLecturas),
    totalDeLineas: lineas.length,
    totalDeLecturas: lecturas.length,
    totalDeDescartes: descartes.length,
    hastaMs,
  }
}

/** La última lectura estable del cable de un animal, o `null` si todavía no hay. */
export function lecturaDelCableDe(
  traza: TrazaDelCable,
  animalId: string,
  hastaMs: number,
): LecturaDelCable | null {
  let encontrada: LecturaDelCable | null = null
  for (const lectura of traza.lecturas) {
    if (lectura.ocurridoEnMs > hastaMs) {
      break
    }
    if (lectura.animalId === animalId) {
      encontrada = lectura
    }
  }
  return encontrada
}

/** Lo que la cámara entregó del animal que está en la báscula, para comparar. */
export type LecturaDeLaCamaraComparable = {
  /** El número que el lector creyó ver. */
  readonly texto: string
  /** El peso anotable que entregó, o `null` si no lo hay. */
  readonly kilos: string | null
}

/**
 * El cable contra la cámara, para el mismo animal.
 *
 * No se mezclan: cada uno se muestra con la calidad que le toca —el cable es
 * `measured`, la cámara es `observed`— y la nota dice qué falta cuando uno de
 * los dos todavía no da un peso. La verdad del animal va aparte, como referencia.
 */
export type ComparacionDelAnimal = {
  readonly animalId: string | null
  readonly arete: string | null
  /** Los kilos de la verdad, para saber de qué animal se habla. */
  readonly verdadKilos: string | null
  readonly cable: { readonly kilos: string; readonly calidad: 'measured' } | null
  readonly camara: { readonly kilos: string; readonly calidad: 'observed' } | null
  readonly nota: string
}

export function compararCableYCamara(
  vaca: VacaDeJornada | null,
  cable: LecturaDelCable | null,
  camara: LecturaDeLaCamaraComparable | null,
): ComparacionDelAnimal {
  if (vaca === null) {
    return {
      animalId: null,
      arete: null,
      verdadKilos: null,
      cable: null,
      camara: null,
      nota: 'No hay animal en la báscula: no hay qué comparar.',
    }
  }

  const delCable =
    cable === null
      ? null
      : { kilos: cable.lectura.kilos, calidad: 'measured' as const }
  const deLaCamara =
    camara === null || camara.kilos === null
      ? null
      : { kilos: camara.kilos, calidad: 'observed' as const }

  const base = {
    animalId: vaca.id,
    arete: vaca.arete,
    verdadKilos: vaca.kilos,
    cable: delCable,
    camara: deLaCamara,
  }

  if (delCable === null && deLaCamara === null) {
    return {
      ...base,
      nota: 'Ni el cable ni la cámara han entregado un peso de este animal todavía.',
    }
  }
  if (delCable !== null && deLaCamara === null) {
    return {
      ...base,
      nota: 'El cable ya entregó el peso medido; la cámara todavía no lo confirma.',
    }
  }
  if (delCable === null && deLaCamara !== null) {
    return {
      ...base,
      nota: 'La cámara ya leyó un número; el cable todavía no lo da por estable.',
    }
  }
  if (delCable !== null && deLaCamara !== null) {
    return {
      ...base,
      nota:
        delCable.kilos === deLaCamara.kilos
          ? `El cable y la cámara coinciden en ${delCable.kilos} kg.`
          : `El cable dio ${delCable.kilos} kg y la cámara ${deLaCamara.kilos} kg: no coinciden.`,
    }
  }

  return { ...base, nota: 'No hay nada que comparar todavía.' }
}
