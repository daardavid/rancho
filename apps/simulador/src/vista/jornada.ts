import { emularLineaDeTiempo } from '../sesion/emulador'
import { temperamentoValido, type Temperamento } from '../motor/temperamento'
import type {
  FallasDeSesionParciales,
  LineaDeTiempoEmulada,
  MarcaDeSesion,
  PesajeDeLaVerdad,
} from '../sesion/tipos'
import type { AspectoDeVaca } from './vaca/index.ts'
import { aspectoDeVaca } from './vaca/variantes.ts'
import type { Corrida } from './corrida.ts'
import { fraccion, hash } from './determinista.ts'
import { sumarDias } from '../tiempo'

/**
 * Lógica pura de la jornada de pesaje (R-68).
 *
 * Un día de trabajo como se ve en campo: las vacas esperan en el corral, entran
 * a la manga una por una, suben a la báscula, el indicador oscila hasta quedar
 * fijo y salen. Ver [INC-014](../../../../../docs/product/increments/INC-014-modo-jornada.md)
 * y [ADR-022](../../../../../docs/architecture/adr/ADR-022-modo-jornada.md).
 *
 * Qué sale de la verdad y qué es presentación:
 * - **Qué animales se pesan, en qué orden y con qué kilos** sale del emulador de
 *   sesión de R-59 sobre los pesajes de ese día de la verdad.
 * - **Cuándo sube uno, cuándo se asienta, cuándo baja y qué marca el indicador
 *   en cada instante** sale del emulador de sesión. La vista no inventa esos
 *   tiempos ni ese número.
 * - **Dónde está el corral, la manga y la báscula, y cuántos segundos tarda una
 *   vaca en caminar de un lado a otro** es presentación: es un dibujo a escala
 *   humana, igual para todos los días y para todos los escenarios. El rancho no
 *   registra ni el metro ni el segundo en que una vaca camina.
 *
 * Unidades: metros. El reloj de la jornada trabaja en milisegundos desde la
 * medianoche de ese día.
 *
 * Este archivo no toca `three`, ni el DOM, ni la red: se prueba con Vitest.
 */

/** Un rectángulo en el plano del suelo, con el centro en `x`/`z`. */
export interface RectanguloJornada {
  readonly x: number
  readonly z: number
  readonly ancho: number
  readonly largo: number
}

/** Un punto del plano del suelo. */
export interface PuntoJornada {
  readonly x: number
  readonly z: number
}

/** El trazo de la manga a ras de suelo, en metros. */
export interface MundoDeJornada {
  /** Corral de espera, a la izquierda del callejón. */
  readonly corral: RectanguloJornada
  /** Callejón angosto entre el corral y la manga. */
  readonly callejon: RectanguloJornada
  /** La manga: el pasillo donde el animal espera su turno frente a la báscula. */
  readonly manga: RectanguloJornada
  /** La plataforma de la báscula, adentro de la manga. */
  readonly bascula: RectanguloJornada
  /** Dónde queda el indicador, al lado de la plataforma. */
  readonly indicador: PuntoJornada
  /** Por dónde sale el animal después de pesarse. */
  readonly salida: PuntoJornada
  /** Alto de la vaca de la escena, en metros. */
  readonly altoVaca: number
  /** Cuántas vacas caben esperando sin encimarse. */
  readonly lugaresDeEspera: number
}

/** Ancho del callejón y de la manga, en metros. Una vaca pasa justa por la manga. */
const ANCHO_MANGA = 1.5

/** Largo de la manga de la puerta de entrada a la puerta de salida. */
const LARGO_MANGA = 7.4

/** Largo y ancho de la plataforma de la báscula. */
const LARGO_PLATAFORMA = 2.6
const ANCHO_PLATAFORMA = 1.3

/** Separación entre vacas cuando esperan en el corral. */
const PASO_EN_CORRAL = 2.4

/** Cuánto tarda una vaca en caminar del corral a la plataforma, en milisegundos. */
export const CAMINATA_A_LA_BASCULA_MS = 2600

/** Cuánto tarda una vaca en salir de la plataforma a la puerta, en milisegundos. */
export const SALIDA_DE_LA_BASCULA_MS = 1700

/**
 * El trazo de la manga para `cantidad` vacas que se pesan ese día.
 *
 * El corral crece con el número de animales: con 100 cabezas un corral de tres
 * vacas de ancho las encima todas. La manga, la báscula y la salida no cambian:
 * son las mismas en todos los ranchos porque son el mismo equipo.
 */
export function trazarJornada(cantidad: number): MundoDeJornada {
  const vacas = Math.max(0, Math.floor(cantidad))
  const columnas = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, vacas) * 1.5)))
  const filas = Math.max(1, Math.ceil(Math.max(1, vacas) / columnas))
  const anchoCorral = columnas * PASO_EN_CORRAL + 1.6
  const largoCorral = filas * PASO_EN_CORRAL + 1.6

  /** La manga empieza en x = 0 y la plataforma queda a 5 m de la entrada. */
  const manga: RectanguloJornada = {
    x: LARGO_MANGA / 2,
    z: 0,
    ancho: LARGO_MANGA,
    largo: ANCHO_MANGA,
  }
  const callejon: RectanguloJornada = {
    x: -2.2,
    z: 0,
    ancho: 4.4,
    largo: ANCHO_MANGA * 0.85,
  }
  const corral: RectanguloJornada = {
    x: -4.4 - anchoCorral / 2,
    z: 0,
    ancho: anchoCorral,
    largo: Math.max(largoCorral, ANCHO_MANGA * 2.4),
  }

  return {
    corral,
    callejon,
    manga,
    bascula: {
      x: 5.1,
      z: 0,
      ancho: LARGO_PLATAFORMA,
      largo: ANCHO_PLATAFORMA,
    },
    indicador: { x: 5.1, z: ANCHO_MANGA / 2 + 0.55 },
    salida: { x: LARGO_MANGA + 1.6, z: 0 },
    altoVaca: 1.45,
    lugaresDeEspera: vacas,
  }
}

/** El día de la jornada arranca a la medianoche de ese día, no a la hora del reloj. */
export function inicioDelDia(fecha: string): string {
  return `${fecha}T12:00:00.000Z`
}

/** Un día de la corrida que tiene pesajes, para el selector de la vista. */
export interface DiaConPesaje {
  readonly dia: number
  readonly fecha: string
  readonly pesajes: number
}

/** Los días con pesaje de la corrida, en orden. Es lo que ofrece el selector. */
export function diasConPesaje(corrida: Corrida): readonly DiaConPesaje[] {
  const conteo = new Map<number, number>()
  for (const pesaje of corrida.pesajes) {
    conteo.set(pesaje.dia, (conteo.get(pesaje.dia) ?? 0) + 1)
  }
  return [...conteo.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([dia, pesajes]) => ({
      dia,
      fecha: sumarDias(corrida.fechaInicio, dia),
      pesajes,
    }))
}

/**
 * Los pesajes de un día, en el orden en que la verdad los registró, con el arete
 * y los kilos tal como están en la corrida. No se recalcula nada.
 */
export function pesajesDelDia(corrida: Corrida, dia: number): readonly PesajeDeLaVerdad[] {
  const pesajes: PesajeDeLaVerdad[] = []
  for (const pesaje of corrida.pesajes) {
    if (pesaje.dia !== dia) {
      continue
    }
    const resumen = corrida.animales.get(pesaje.animalId)
    pesajes.push({
      animalId: pesaje.animalId,
      arete: resumen?.arete ?? null,
      kilos: pesaje.kilos,
      /**
       * El temperamento es del animal (R-78) y la sesión lo necesita para que la
       * vaca brava se mueva más y tape más. Una verdad anterior a R-78 no lo
       * trae y el animal se simula tranquilo, sin inventarle un número.
       */
      ...(resumen?.temperamento != null
        ? { temperamento: temperamentoValido(resumen.temperamento) }
        : {}),
    })
  }
  return pesajes
}

/**
 * La semilla de la sesión de un día.
 *
 * Sale del escenario y de la fecha, así que dos días distintos no se ven
 * idénticos y el mismo día se ve igual siempre. Es presentación: la verdad no
 * trae una semilla por día.
 */
export function semillaDelDia(corrida: Corrida, fecha: string): number {
  return hash(`${corrida.escenario.id}:jornada:${fecha}`) >>> 0
}

/** Lo que se puede ajustar al armar la jornada. */
export interface OpcionesDeJornada {
  /** Las fallas del laboratorio. Por omisión, ninguna. */
  readonly fallas?: FallasDeSesionParciales
  /** Estilo del indicador. Por omisión, LED. */
  readonly estilo?: 'led' | 'lcd'
  /** Cada cuánto toma un cuadro el emulador. Por omisión 500 ms. */
  readonly intervaloDeCuadroMs?: number
}

/** Una vaca de la jornada, con sus tiempos y su lugar de espera. */
export interface VacaDeJornada {
  readonly id: string
  readonly arete: string | null
  readonly kilos: string
  /** Lo que mostró la báscula al fijarse; `null` si nunca se fijó. */
  readonly kilosMostrados: string | null
  readonly fallas: readonly string[]
  /** El animal que se llevó la báscula y absorbió este pesaje. */
  readonly consumidoPor: string | null
  /** Instante en que empieza a caminar del corral a la manga. */
  readonly saleDelCorralEn: number
  /** Instante en que se sube a la plataforma, según la sesión emulada. */
  readonly subeEn: number | null
  readonly seAsientaEn: number | null
  /** Instante en que empieza a bajar de la plataforma, según la sesión emulada. */
  readonly bajaEn: number | null
  /** Instante en que termina de salir por la puerta. */
  readonly saleEn: number | null
  readonly espera: PuntoJornada
  /**
   * Temperamento del animal (R-78), del 1 al 5. Lo usa la vista para las
   * reacciones de R-77 y la ficha de R-79; es del laboratorio y no cambia.
   */
  readonly temperamento: Temperamento
  /** `true` si el animal se regresó de la manga y nunca subió a la báscula. */
  readonly seRegreso: boolean
  /**
   * Raza que dice la verdad del animal (R-83), o `null` si la verdad no la trae.
   * La vista la usa para elegir la variante de vaca (R-74); no la inventa.
   */
  readonly raza: string | null
  /** Categoría del animal (`becerro`, `vaca`, `toro`), para su condición corporal. */
  readonly categoria: string
  /**
   * Cómo se ve esta vaca: familia, pelaje y condición corporal (R-74).
   * Sale de la raza y del peso real del día de la verdad; es presentación.
   */
  readonly aspecto: AspectoDeVaca
}

/** Un tramo en que una vaca ocupa la plataforma de la báscula. */
export interface OcupacionDeBascula {
  readonly animalId: string
  readonly desdeMs: number
  readonly hastaMs: number
  /** `true` si comparte la plataforma con otro animal (falla «dos animales»). */
  readonly compartida: boolean
}

/** La jornada de un día, lista para dibujarse. */
export interface Jornada {
  readonly corrida: Corrida
  readonly mundo: MundoDeJornada
  readonly dia: number
  readonly fecha: string
  readonly semilla: number
  readonly sesion: LineaDeTiempoEmulada
  readonly vacas: readonly VacaDeJornada[]
  readonly inicioMs: number
  readonly finMs: number
  readonly duracionMs: number
  /** La plataforma que ocupa cada vaca; sirve para probar que no se enciman. */
  readonly ocupaciones: readonly OcupacionDeBascula[]
}

/** Un lugar de espera en el corral, en rejilla y con un desvío estable. */
function lugarDeEspera(mundo: MundoDeJornada, indice: number, total: number): PuntoJornada {
  const ancho = mundo.corral.ancho - PASO_EN_CORRAL
  const largo = mundo.corral.largo - PASO_EN_CORRAL
  const columnas = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, total) * 1.5)))
  const filas = Math.max(1, Math.ceil(Math.max(1, total) / columnas))
  const pasoX = ancho / columnas
  const pasoZ = largo / filas
  const columna = indice % columnas
  const fila = Math.floor(indice / columnas)
  return {
    x:
      mundo.corral.x - ancho / 2 +
      (columna + 0.5) * pasoX +
      (fraccion(`jornada:espera:${indice}:x`) - 0.5) * pasoX * 0.18,
    z:
      mundo.corral.z - largo / 2 +
      (fila + 0.5) * pasoZ +
      (fraccion(`jornada:espera:${indice}:z`) - 0.5) * pasoZ * 0.18,
  }
}

/**
 * Arma la jornada de un día.
 *
 * Si el día no tiene pesajes, la jornada queda vacía: la báscula marca cero y no
 * hay vacas que meter a la manga. La vista lo dice, no inventa un pesaje.
 */
export function construirJornada(
  corrida: Corrida,
  dia: number,
  opciones: OpcionesDeJornada = {},
): Jornada {
  const fecha = sumarDias(corrida.fechaInicio, dia)
  const semilla = semillaDelDia(corrida, fecha)
  const pesajes = pesajesDelDia(corrida, dia)
  const sesion = emularLineaDeTiempo(pesajes, {
    semilla,
    inicio: inicioDelDia(fecha),
    estilo: opciones.estilo ?? 'led',
    ...(opciones.fallas === undefined ? {} : { fallas: opciones.fallas }),
    ...(opciones.intervaloDeCuadroMs === undefined
      ? {}
      : { intervaloDeCuadroMs: opciones.intervaloDeCuadroMs }),
  })

  const mundo = trazarJornada(sesion.guion.length)
  const inicioMs = Date.parse(sesion.inicio)
  const finMs = Date.parse(sesion.fin)
  const guionPorId = new Map<string, (typeof sesion.guion)[number]>()
  for (const animal of sesion.guion) {
    guionPorId.set(animal.animalId, animal)
  }

  const vacas = sesion.guion.map((animal, indice): VacaDeJornada => {
    const subePropio = animal.subioEn === null ? null : Date.parse(animal.subioEn)
    const bajaPropio = animal.bajoEn === null ? null : Date.parse(animal.bajoEn)
    /**
     * La raza y la categoría salen de la verdad del animal (R-83 y el alta).
     * Si la verdad es vieja y no las trae, se guarda el desconocido: no se
     * inventa una raza ni una categoría.
     */
    const resumen = corrida.animales.get(animal.animalId)
    const raza = resumen?.raza ?? null
    const categoria = resumen?.categoria ?? 'desconocida'

    /**
     * La vaca que se fue con otra subió encima de su pareja: su cuerpo está en
     * la plataforma desde que la pareja se asienta hasta que las dos bajan, y
     * por eso las dos ocupan la báscula a la vez. Es el único caso en que se
     * comparte la plataforma, y sus tiempos salen del guion de la sesión.
     */
    let sube = subePropio
    let baja = bajaPropio
    if (animal.consumidoPor !== null) {
      const pareja = guionPorId.get(animal.consumidoPor)
      if (pareja !== undefined) {
        const desdeLaPareja = pareja.seAsentoEn ?? pareja.subioEn
        sube = desdeLaPareja === null ? null : Date.parse(desdeLaPareja)
        baja = pareja.bajoEn === null ? sube : Date.parse(pareja.bajoEn)
      }
    }

    return {
      id: animal.animalId,
      arete: animal.arete,
      kilos: animal.kilos,
      kilosMostrados: animal.kilosMostrados,
      fallas: animal.fallas,
      consumidoPor: animal.consumidoPor,
      saleDelCorralEn:
        sube === null ? inicioMs : Math.max(inicioMs, sube - CAMINATA_A_LA_BASCULA_MS),
      subeEn: sube,
      seAsientaEn: animal.seAsentoEn === null ? null : Date.parse(animal.seAsentoEn),
      bajaEn: baja,
      saleEn: baja === null ? null : baja + SALIDA_DE_LA_BASCULA_MS,
      espera: lugarDeEspera(mundo, indice, sesion.guion.length),
      temperamento: animal.temperamento,
      seRegreso: animal.fallas.includes('se-regreso'),
      raza,
      categoria,
      aspecto: aspectoDeVaca({
        id: animal.animalId,
        raza,
        categoria,
        /** El peso del día de la verdad es el del pesaje; no se interpola. */
        kilos: Number.parseFloat(animal.kilos),
      }),
    }
  })

  const ocupaciones: OcupacionDeBascula[] = []
  for (let i = 0; i < vacas.length; i += 1) {
    const vaca = vacas[i]
    if (vaca === undefined || vaca.subeEn === null || vaca.bajaEn === null) {
      continue
    }
    if (vaca.bajaEn < vaca.subeEn) {
      continue
    }
    let compartida = vaca.consumidoPor !== null
    for (let j = 0; j < vacas.length && !compartida; j += 1) {
      if (i === j) {
        continue
      }
      const otra = vacas[j]
      if (otra === undefined || otra.subeEn === null || otra.bajaEn === null) {
        continue
      }
      compartida = otra.subeEn < vaca.bajaEn && otra.bajaEn > vaca.subeEn
    }
    ocupaciones.push({
      animalId: vaca.id,
      desdeMs: vaca.subeEn,
      hastaMs: vaca.bajaEn,
      compartida,
    })
  }

  return {
    corrida,
    mundo,
    dia,
    fecha,
    semilla,
    sesion,
    vacas,
    inicioMs,
    finMs,
    duracionMs: Math.max(0, finMs - inicioMs),
    ocupaciones,
  }
}

/** La marca de la sesión en un instante: el número que muestra el indicador. */
export function marcaEn(jornada: Jornada, ms: number): MarcaDeSesion | null {
  const marcas = jornada.sesion.marcas
  if (marcas.length === 0) {
    return null
  }
  const indice = Math.floor((ms - jornada.inicioMs) / jornada.sesion.intervaloDeCuadroMs)
  const recortado = Math.min(marcas.length - 1, Math.max(0, indice))
  return marcas[recortado] ?? null
}

/** El número del indicador en un instante, como texto de la pantalla. */
export function numeroEn(jornada: Jornada, ms: number): string {
  return marcaEn(jornada, ms)?.texto ?? '0'
}

/** Las vacas cuyo cuerpo está sobre la plataforma en un instante. */
export function vacasEnBascula(jornada: Jornada, ms: number): readonly VacaDeJornada[] {
  const vacas: VacaDeJornada[] = []
  for (const ocupacion of jornada.ocupaciones) {
    if (ms < ocupacion.desdeMs || ms >= ocupacion.hastaMs) {
      continue
    }
    const vaca = jornada.vacas.find((otra) => otra.id === ocupacion.animalId)
    if (vaca !== undefined) {
      vacas.push(vaca)
    }
  }
  return vacas
}

/** Una vaca ya colocada en el cuadro de la jornada. */
export interface VacaDibujadaJornada {
  readonly id: string
  readonly x: number
  readonly z: number
  /** Giro en radianes sobre el eje Y; mira hacia la salida (+X) al caminar. */
  readonly giro: number
  /** 0 a 1; sirve para desvanecer la que ya salió. */
  readonly opacidad: number
  /** Si su cuerpo está sobre la plataforma en este instante. */
  readonly enBascula: boolean
  /** Cómo se ve: raza, pelaje y condición corporal (R-74). */
  readonly aspecto: AspectoDeVaca
  /** Escala del animal contra la vaca de referencia, por su talla. */
  readonly escala: number
  /**
   * `true` mientras la vaca camina. Quieta en su lugar de espera o parada sobre
   * la plataforma no camina, y la vista no le mueve las patas.
   */
  readonly caminando: boolean
  /**
   * Qué tanto lleva andado su paso, de 0 a 1. La vista lo usa para que la
   * animación de caminar (R-73) avance con la distancia y no con el reloj de la
   * pared: así las patas no patinan a x1 ni vuelan a x20, y en pausa se quedan
   * quietas.
   */
  readonly zancada: number
}

function interpolar(
  desde: PuntoJornada,
  hasta: PuntoJornada,
  avance: number,
): PuntoJornada {
  return {
    x: desde.x + (hasta.x - desde.x) * avance,
    z: desde.z + (hasta.z - desde.z) * avance,
  }
}

function recortar01(valor: number): number {
  return Math.min(1, Math.max(0, valor))
}

/**
 * Cuánto avanza una vaca en un paso completo, en metros.
 *
 * Es presentación, como el tamaño del corral: el rancho no mide la zancada de sus
 * vacas. Sirve para que las patas de la animación de caminar (R-73) avancen con
 * la distancia recorrida y no con el reloj, así no patinan a ninguna velocidad.
 */
export const PASO_DE_ZANCADA_M = 1.15

/** La zancada de un tramo: qué tanto del paso va andado, de 0 a 1. */
function zancadaDe(distancia: number): number {
  if (!Number.isFinite(distancia) || distancia <= 0) {
    return 0
  }
  const pasos = distancia / PASO_DE_ZANCADA_M
  return pasos - Math.floor(pasos)
}

function distancia(desde: PuntoJornada, hasta: PuntoJornada): number {
  return Math.hypot(hasta.x - desde.x, hasta.z - desde.z)
}

/**
 * Dónde está cada vaca en un instante de la jornada.
 *
 * La ruta es siempre la misma: espera en el corral, camina al callejón, entra a
 * la manga, se sube a la plataforma, se queda quieta, baja y sale por la puerta.
 * Lo único que cambia de una vaca a otra son los instantes, y esos salen de la
 * sesión emulada. Una vaca que se fue con otra se dibuja encima de su pareja:
 * por eso las dos ocupan la plataforma cuando la falla «dos animales» está
 * activa.
 */
export function vacasEnJornada(
  jornada: Jornada,
  ms: number,
): readonly VacaDibujadaJornada[] {
  const mundo = jornada.mundo
  const entradaManga: PuntoJornada = { x: 0.2, z: 0 }
  const plataforma: PuntoJornada = { x: mundo.bascula.x, z: mundo.bascula.z }
  const salida: PuntoJornada = mundo.salida

  const enBascula = new Set(vacasEnBascula(jornada, ms).map((vaca) => vaca.id))

  const dibujadas: VacaDibujadaJornada[] = []
  for (let indice = 0; indice < jornada.vacas.length; indice += 1) {
    const vaca = jornada.vacas[indice]
    if (vaca === undefined) {
      continue
    }
    const giro = (fraccion(`jornada:${vaca.id}:giro`) - 0.5) * 0.16
    /** Lo que no cambia de un instante a otro del cuadro. */
    const fisico = {
      id: vaca.id,
      giro,
      aspecto: vaca.aspecto,
      escala: 1,
    } as const
    /**
     * Cuando dos vacas comparten la plataforma, la segunda se dibuja un poco
     * adelante y de lado para que se vea que son dos cuerpos y no uno gordo.
     */
    const encimada = enBascula.has(vaca.id) && vaca.consumidoPor !== null
    const desvio = encimada ? 0.55 : 0

    /**
     * La vaca que se regresó de la manga (R-78) nunca llega a la plataforma:
     * camina al callejón, se frena y se queda en su lugar de espera o vuelve a
     * él. La vista no la sube a la báscula porque la verdad dice que no subió.
     */
    if (vaca.seRegreso && vaca.subeEn === null) {
      const ida = recortar01(
        (ms - vaca.saleDelCorralEn) / Math.max(1, CAMINATA_A_LA_BASCULA_MS),
      )
      const vuelta = recortar01(ida * 2 - 1)
      const punto = interpolar(vaca.espera, entradaManga, ida * (1 - vuelta))
      const andado = distancia(vaca.espera, entradaManga) * ida * (1 - vuelta)
      dibujadas.push({
        ...fisico,
        x: punto.x,
        z: punto.z,
        opacidad: 1,
        enBascula: false,
        /** Se regresó: camina a la manga y vuelve, y la vista se lo muestra. */
        caminando: ida > 0 && ida < 1,
        zancada: zancadaDe(andado),
      })
      continue
    }

    if (ms < vaca.saleDelCorralEn) {
      dibujadas.push({
        ...fisico,
        x: vaca.espera.x,
        z: vaca.espera.z,
        opacidad: 1,
        enBascula: false,
        caminando: false,
        zancada: 0,
      })
      continue
    }

    const subeEn = vaca.subeEn ?? vaca.saleDelCorralEn
    const bajaEn = vaca.bajaEn ?? subeEn

    if (ms < subeEn) {
      const avance = recortar01(
        (ms - vaca.saleDelCorralEn) / Math.max(1, subeEn - vaca.saleDelCorralEn),
      )
      const punto =
        avance < 0.6
          ? interpolar(vaca.espera, entradaManga, avance / 0.6)
          : interpolar(entradaManga, plataforma, (avance - 0.6) / 0.4)
      /** La zancada corre con el camino andado, no con el reloj. */
      const hastaLaEntrada = distancia(vaca.espera, entradaManga)
      const andado =
        avance < 0.6
          ? hastaLaEntrada * (avance / 0.6)
          : hastaLaEntrada + distancia(entradaManga, plataforma) * ((avance - 0.6) / 0.4)
      dibujadas.push({
        ...fisico,
        x: punto.x,
        z: punto.z,
        opacidad: 1,
        enBascula: false,
        caminando: true,
        zancada: zancadaDe(andado),
      })
      continue
    }

    if (ms < bajaEn) {
      dibujadas.push({
        ...fisico,
        x: plataforma.x + desvio,
        z: plataforma.z + (encimada ? 0.12 : 0),
        opacidad: 1,
        enBascula: true,
        /** Quieta sobre la plataforma: si caminara, no se podría leer el peso. */
        caminando: false,
        zancada: 0,
      })
      continue
    }

    const saleEn = vaca.saleEn ?? bajaEn
    if (ms < saleEn) {
      const avance = recortar01((ms - bajaEn) / Math.max(1, saleEn - bajaEn))
      const punto = interpolar(plataforma, salida, avance)
      dibujadas.push({
        ...fisico,
        x: punto.x,
        z: punto.z,
        opacidad: 1 - avance * 0.8,
        enBascula: false,
        caminando: true,
        zancada: zancadaDe(distancia(plataforma, salida) * avance),
      })
      continue
    }

    /** Ya salió por la puerta: no se dibuja, pero sigue contada en la jornada. */
    dibujadas.push({
      ...fisico,
      x: salida.x,
      z: salida.z,
      opacidad: 0,
      enBascula: false,
      caminando: false,
      zancada: 0,
    })
  }
  return dibujadas
}

/** Instante del siguiente animal que sube a la báscula después de `ms`. */
export function siguienteAnimalEn(jornada: Jornada, ms: number): number | null {
  let siguiente: number | null = null
  for (const vaca of jornada.vacas) {
    if (vaca.subeEn === null || vaca.subeEn <= ms) {
      continue
    }
    if (siguiente === null || vaca.subeEn < siguiente) {
      siguiente = vaca.subeEn
    }
  }
  return siguiente
}

/** El índice de la vaca que está en la báscula o la siguiente por subir. */
export function animalEnTurno(jornada: Jornada, ms: number): VacaDeJornada | null {
  const enBascula = vacasEnBascula(jornada, ms)[0]
  if (enBascula !== undefined) {
    return enBascula
  }
  let candidata: VacaDeJornada | null = null
  for (const vaca of jornada.vacas) {
    if (vaca.subeEn === null || vaca.subeEn <= ms) {
      continue
    }
    if (candidata === null || (candidata.subeEn ?? 0) > vaca.subeEn) {
      candidata = vaca
    }
  }
  return candidata
}

/** Cuántas vacas ya pasaron por la báscula en un instante. */
export function pesadasHasta(jornada: Jornada, ms: number): number {
  let total = 0
  for (const ocupacion of jornada.ocupaciones) {
    if (ocupacion.desdeMs <= ms) {
      total += 1
    }
  }
  return total
}

/** Las velocidades del reloj de la jornada: de x1 a x20. */
export const VELOCIDADES_DE_JORNADA = [1, 2, 5, 10, 20] as const

/** Índice de la velocidad con la que abre la jornada. */
export const VELOCIDAD_DE_JORNADA_POR_OMISION = 0

/**
 * Reloj de la jornada.
 *
 * Como el de la corrida, no usa temporizadores ni lee la hora: la vista le pasa
 * los milisegundos reales que pasaron y el reloj dice en qué instante de la
 * jornada va. Así se puede probar la pausa, la velocidad y el salto sin
 * navegador.
 */
export class RelojDeJornada {
  readonly jornada: Jornada
  private momento: number
  private indiceVelocidad: number
  private activo: boolean

  constructor(
    jornada: Jornada,
    opciones: {
      readonly desdeMs?: number
      readonly velocidad?: number
      readonly reproduciendo?: boolean
    } = {},
  ) {
    this.jornada = jornada
    this.momento = recortar(
      opciones.desdeMs ?? jornada.inicioMs,
      jornada.inicioMs,
      jornada.finMs,
    )
    this.indiceVelocidad = recortar(
      opciones.velocidad ?? VELOCIDAD_DE_JORNADA_POR_OMISION,
      0,
      VELOCIDADES_DE_JORNADA.length - 1,
    )
    this.activo = opciones.reproduciendo ?? false
  }

  /** Instante de la jornada que se está viendo, en milisegundos. */
  get ms(): number {
    return this.momento
  }

  /** Milisegundos desde el inicio de la jornada. */
  get transcurridoMs(): number {
    return this.momento - this.jornada.inicioMs
  }

  get velocidad(): number {
    return VELOCIDADES_DE_JORNADA[this.indiceVelocidad] ?? 1
  }

  get indiceDeVelocidad(): number {
    return this.indiceVelocidad
  }

  get reproduciendo(): boolean {
    return this.activo
  }

  get alFinal(): boolean {
    return this.momento >= this.jornada.finMs
  }

  /** De 0 a 1, para la barra de avance. */
  get avance(): number {
    if (this.jornada.duracionMs <= 0) {
      return 1
    }
    return (this.momento - this.jornada.inicioMs) / this.jornada.duracionMs
  }

  reproducir(): void {
    if (this.alFinal) {
      this.momento = this.jornada.inicioMs
    }
    this.activo = true
  }

  pausar(): void {
    this.activo = false
  }

  alternar(): void {
    if (this.activo) {
      this.pausar()
    } else {
      this.reproducir()
    }
  }

  ponerVelocidad(indice: number): void {
    this.indiceVelocidad = recortar(indice, 0, VELOCIDADES_DE_JORNADA.length - 1)
  }

  /** Salta a un instante de la jornada y se queda pausado, como al mover la barra. */
  saltarA(ms: number): void {
    this.momento = recortar(ms, this.jornada.inicioMs, this.jornada.finMs)
    this.activo = false
  }

  /** Salta al siguiente animal que sube a la báscula; al final si no hay más. */
  saltarAlSiguienteAnimal(): void {
    const siguiente = siguienteAnimalEn(this.jornada, this.momento)
    this.saltarA(siguiente ?? this.jornada.finMs)
  }

  /** Avanza lo que pide un cuadro real. Pausado no avanza. */
  avanzar(milisegundosReales: number): void {
    if (!this.activo || milisegundosReales <= 0) {
      return
    }
    this.momento = Math.min(
      this.jornada.finMs,
      this.momento + milisegundosReales * this.velocidad,
    )
    if (this.alFinal) {
      this.momento = this.jornada.finMs
      this.activo = false
    }
  }
}

function recortar(valor: number, minimo: number, maximo: number): number {
  if (!Number.isFinite(valor)) {
    return minimo
  }
  return Math.min(maximo, Math.max(minimo, valor))
}

/** «00:12.4»: el tiempo transcurrido de la jornada, para el reloj de la vista. */
export function tiempoEnPalabras(ms: number): string {
  const total = Math.max(0, Math.round(ms))
  const minutos = Math.floor(total / 60_000)
  const segundos = Math.floor((total % 60_000) / 1000)
  const decimas = Math.floor((total % 1000) / 100)
  return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}.${decimas}`
}

/** «#/jornada?corrida=balancan-hoy-7&dia=15»: la ruta de la vista de la jornada. */
export function rutaDeJornada(
  corridaId: string,
  dia: number,
  calidad?: string | null,
): string {
  const base = `#/jornada?corrida=${encodeURIComponent(corridaId)}&dia=${String(dia)}`
  const limpia = (calidad ?? '').trim()
  return limpia === '' ? base : `${base}&calidad=${encodeURIComponent(limpia)}`
}

/** Lo que dice la ruta: en qué modo está la vista y qué día y corrida pide. */
export interface RutaDeLaVista {
  readonly modo: 'calendario' | 'jornada'
  readonly corridaId: string | null
  readonly dia: number | null
  /**
   * La calidad pedida en la ruta, o `null` si no pide ninguna. No se valida aquí:
   * `materiales.ts` la interpreta y una calidad que no se entiende cae en la de
   * omisión (R-73).
   */
  readonly calidad: string | null
}

/**
 * Lee la ruta de la vista.
 *
 * El calendario es el modo por omisión (R-51) y la jornada es una pantalla
 * aparte con su propia ruta (`#/jornada`), como pide INC-014. Una ruta que no se
 * entiende abre el calendario en lugar de fallar.
 */
export function leerRuta(hash: string): RutaDeLaVista {
  const limpio = hash.replace(/^#/, '')
  const [camino, consulta = ''] = limpio.split('?')
  const modo = camino === '/jornada' ? 'jornada' : 'calendario'
  const parametros = new URLSearchParams(consulta)
  const corridaId = parametros.get('corrida')
  const diaCrudo = parametros.get('dia')
  const dia = diaCrudo === null ? null : Number(diaCrudo)
  const calidad = parametros.get('calidad')
  return {
    modo,
    corridaId: corridaId === null || corridaId === '' ? null : corridaId,
    dia: dia === null || !Number.isInteger(dia) || dia < 0 ? null : dia,
    calidad: calidad === null || calidad === '' ? null : calidad,
  }
}
