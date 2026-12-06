import { mediaKg, PARAMETROS_RAZA, RAZA_REFERENCIA, type ParametrosRaza } from '../../datos/razas.ts'
import { fraccion, fraccionEntre } from '../determinista.ts'

/**
 * La variante de vaca que se dibuja: raza, pelaje, proporciones y condición
 * corporal (R-74).
 *
 * Qué es y qué no es:
 * - **Presentación del laboratorio.** La raza sale de la verdad del animal
 *   (R-83) y el peso del día de la verdad; el pelaje, la variante y los
 *   desvíos chicos de proporción son dibujo, derivados de forma determinista
 *   del id del animal. El rancho no sabe nada de esto.
 * - **Determinista.** Misma raza y mismo id dan siempre la misma vaca. No usa
 *   `Math.random()` ni el reloj: dos corridas con la misma semilla se ven
 *   igual ([ADR-020](../../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 * - **La condición corporal no es un dato del rancho.** Sale del peso real del
 *   día de la verdad, comparado con el peso adulto esperado de la categoría y
 *   la raza, y solo sirve para engordar o adelgazar el dibujo. Un animal sin
 *   peso conocido se dibuja en condición media y no se le inventa un número.
 *
 * Este archivo no toca `three`, ni el DOM, ni la red: se prueba con Vitest.
 */

/**
 * Las cuatro familias de vaca que la vista sabe dibujar.
 *
 * Son menos que las doce razas del motor (R-83) porque el dibujo no necesita
 * distinguir un Angus de un Charolais: las dos son europeas de carne, sin
 * giba, y el pelaje las separa. Cada familia dice qué rasgos de malla se
 * prenden (giba, cuernos, orejas) y qué proporciones tiene.
 */
export const FAMILIAS = ['cebu', 'suizo', 'holstein', 'cruza'] as const

export type Familia = (typeof FAMILIAS)[number]

/**
 * El pelaje de una vaca: los colores de la malla de respaldo y la pista para
 * la textura del taller de R-75.
 */
export interface Pelaje {
  readonly nombre: string
  /** Color base del cuerpo, en hex `0xRRGGBB`. */
  readonly cuerpo: number
  /** Color de la panza, las patas y la cara; el mismo si no hay contraste. */
  readonly panza: number
  /** Color de la cabeza, cuando va aparte del cuerpo (Holstein, Hereford). */
  readonly cabeza: number
  /** Color de las pezuñas y los cuernos, casi siempre oscuro. */
  readonly cuerno: number
  /** 0 a 1: qué tanto mancha. Sirve para las razas de dos colores. */
  readonly manchas: number
}

/** Cómo se ve una familia de vaca. Todo esto es dibujo, no verdad. */
export interface RasgosDeFamilia {
  readonly familia: Familia
  readonly nombre: string
  /** Alto de la giba sobre la cruz, como parte del alto de la vaca. 0 = sin giba. */
  readonly giba: number
  /** Largo de las orejas, en proporción al ancho de la cabeza. */
  readonly orejas: number
  /** `true` si la familia lleva cuernos; las de leche y las cebuínas, no. */
  readonly cuernos: boolean
  /** Ancho del cuerpo contra una vaca de referencia. 1 = igual. */
  readonly ancho: number
  /** Largo del cuerpo contra una vaca de referencia. 1 = igual. */
  readonly largo: number
  /** Largo del cuello contra una vaca de referencia. */
  readonly cuello: number
  /** Largo de las patas contra una vaca de referencia. */
  readonly patas: number
  /** Los pelajes que puede tener esta familia, en orden estable. */
  readonly pelajes: readonly Pelaje[]
}

/** Un pelaje oscuro de trabajo, para razas de un solo color. */
function pelaje(
  nombre: string,
  cuerpo: number,
  panza: number,
  cabeza: number,
  manchas: number,
  cuerno = 0x2d2620,
): Pelaje {
  return { nombre, cuerpo, panza, cabeza, cuerno, manchas }
}

/**
 * Cebú: giba alta, orejas caídas y grandes, papada, sin cuernos en la mayoría
 * del hato comercial. El Brahman es el ejemplo del trópico de Tabasco.
 */
const PELAJE_CEBU: readonly Pelaje[] = [
  pelaje('gris claro', 0xb9b7b1, 0xd8d6d0, 0xa9a7a1, 0),
  pelaje('gris oscuro', 0x7d7f80, 0x9fa1a2, 0x6d6f70, 0),
  pelaje('rojo', 0xa4563a, 0xc07a5c, 0x8f4a32, 0),
  pelaje('bayo', 0xc9a878, 0xddc6a2, 0xb99768, 0),
]

/**
 * Suizo: el Simmental y el Jersey van aquí por el color, aunque el Jersey es
 * chico. Cuerpo más largo, cuernos cortos y orejas medianas.
 */
const PELAJE_SUIZO: readonly Pelaje[] = [
  pelaje('berrendo en rojo', 0xb4623c, 0xf0e6d8, 0xf0e6d8, 0.55),
  pelaje('berrendo en amarillo', 0xc58c4a, 0xf3ead9, 0xf3ead9, 0.5),
  pelaje('colorado', 0x9a5433, 0xba7551, 0x8a482b, 0),
]

/**
 * Holstein: blanco con manchas negras, o rojo con blanco. Es la de leche y la
 * que más se ve en el altiplano.
 */
const PELAJE_HOLSTEIN: readonly Pelaje[] = [
  pelaje('blanco y negro', 0x22201f, 0xf4f2ee, 0xf4f2ee, 0.6, 0x33302c),
  pelaje('blanco y rojo', 0x8e3c2a, 0xf4f2ee, 0xf4f2ee, 0.6, 0x33302c),
]

/**
 * Cruza: el hato honesto del rancho, sin raza definida. Se le pone la giba a
 * medias entre el cebú y la europea porque en el trópico casi todo es cruza
 * con algo de cebú; el pelaje es el más variado.
 */
const PELAJE_CRUZA: readonly Pelaje[] = [
  pelaje('prieto', 0x4a3a2c, 0x6a5747, 0x3d3025, 0),
  pelaje('colorado', 0x9c5c38, 0xb87752, 0x8a4d2e, 0),
  pelaje('bayo', 0xb99263, 0xd2b48c, 0xa9825a, 0),
  pelaje('overo', 0x7a6a5c, 0xe4dccd, 0x6f6053, 0.45),
  pelaje('hosco', 0x2f2b28, 0x4b4642, 0x282421, 0),
]

/** La tabla de familias, con los rasgos de cada una. */
export const RASGOS_POR_FAMILIA: Readonly<Record<Familia, RasgosDeFamilia>> = {
  cebu: {
    familia: 'cebu',
    nombre: 'Cebú',
    giba: 0.12,
    orejas: 1.9,
    cuernos: false,
    ancho: 1.08,
    largo: 1.02,
    cuello: 1.12,
    patas: 1.1,
    pelajes: PELAJE_CEBU,
  },
  suizo: {
    familia: 'suizo',
    nombre: 'Suizo',
    giba: 0.03,
    orejas: 1.1,
    cuernos: true,
    ancho: 1.02,
    largo: 1.08,
    cuello: 0.94,
    patas: 0.96,
    pelajes: PELAJE_SUIZO,
  },
  holstein: {
    familia: 'holstein',
    nombre: 'Holstein',
    giba: 0,
    orejas: 1,
    cuernos: true,
    ancho: 0.9,
    largo: 1.12,
    cuello: 1.04,
    patas: 1.06,
    pelajes: PELAJE_HOLSTEIN,
  },
  cruza: {
    familia: 'cruza',
    nombre: 'Cruza',
    giba: 0.06,
    orejas: 1.3,
    cuernos: true,
    ancho: 1,
    largo: 1,
    cuello: 1,
    patas: 1,
    pelajes: PELAJE_CRUZA,
  },
}

/**
 * La familia que le toca a una raza del motor.
 *
 * Las doce razas de `RAZAS` se agrupan en las cuatro familias del dibujo. Un
 * id que no se conoce —una verdad vieja o de otro taller— cae en `cruza`, que
 * es la caja honesta de lo que no está definido. No se inventa una raza.
 */
export function familiaDeRaza(raza: string | null | undefined): Familia {
  switch (raza) {
    case 'brahman':
    case 'gyr':
    case 'beefmaster':
      return 'cebu'
    case 'suizo':
    case 'simmental':
    case 'jersey':
      return 'suizo'
    case 'holstein':
      return 'holstein'
    case 'charolais':
    case 'angus':
    case 'brangus':
    case 'criollo':
    case 'cruzas':
    case null:
    case undefined:
      return 'cruza'
    default:
      return 'cruza'
  }
}

/** Lo que necesita la vaca para saber cómo se ve. */
export interface DatosDeAspecto {
  /** Id del animal: la única entrada del azar del pelaje y el desvío de talla. */
  readonly id: string
  /** Raza que dice la verdad, o `null` si no trae. */
  readonly raza: string | null
  /** Categoría del animal (`becerro`, `vaca`, `toro`). */
  readonly categoria: string
  /** Peso del día de la verdad, en kilos, o `null` si no se conoce. */
  readonly kilos: number | null
}

/** Todo lo que la escena necesita para dibujar una vaca en un instante. */
export interface AspectoDeVaca {
  readonly familia: Familia
  readonly rasgos: RasgosDeFamilia
  readonly pelaje: Pelaje
  /**
   * Condición corporal de 0 a 1: 0 = flaca, 0.5 = media, 1 = gorda. Sale del
   * peso contra el esperado de la categoría y la familia; se acota para que
   * una vaca no se deforme.
   */
  readonly condicion: number
  /** Escala de la vaca contra la de referencia (0.6 a 1.35). */
  readonly talla: number
  /** Giro en Y solo del dibujo, para que dos vacas no se vean idénticas. */
  readonly giroExtra: number
}

/**
 * Los kilos con los que una vaca de esa familia y categoría se ve "media".
 *
 * Son supuestos de presentación, no verdad del rancho: salen del peso adulto
 * típico que ya tiene `src/datos/razas.ts` para la raza, y para no meter otro
 * número se calculan de los extremos de ese rango. Un becerro no se mide
 * contra el peso adulto: se mide contra media vaca adulta menos un tercio.
 */
export function pesoMedioDeCategoria(
  familia: Familia,
  categoria: string,
  raza: string | null,
): number {
  const adulto = pesoAdultoDeFamilia(familia, raza)
  switch (categoria) {
    case 'becerro':
      /** Un becerro destetado anda por un tercio del adulto. */
      return adulto * 0.32
    case 'toro':
      /** El toro de la familia es un poco más pesado que la vaca. */
      return adulto * 1.32
    case 'vaca':
    default:
      return adulto
  }
}

/**
 * Peso adulto de hembra típico, en kilos.
 *
 * Sale de `src/datos/razas.ts`, la misma tabla con la que el motor decide
 * cuánto engorda cada raza, así que la condición corporal del dibujo crece con
 * el peso que la verdad ya trae. Si la verdad no dice la raza, o dice una que
 * el laboratorio no conoce, se usa el peso de la cruza, la referencia.
 */
export function pesoAdultoDeFamilia(
  familia: Familia,
  raza: string | null,
): number {
  const parametros =
    raza === null ? undefined : (PARAMETROS_RAZA as Record<string, ParametrosRaza | undefined>)[raza]
  if (parametros !== undefined) {
    return mediaKg(parametros.pesoAdultoKg.hembra)
  }
  switch (familia) {
    case 'cebu':
      return mediaKg(PARAMETROS_RAZA.brahman.pesoAdultoKg.hembra)
    case 'suizo':
      return mediaKg(PARAMETROS_RAZA.simmental.pesoAdultoKg.hembra)
    case 'holstein':
      return mediaKg(PARAMETROS_RAZA.holstein.pesoAdultoKg.hembra)
    case 'cruza':
    default:
      return mediaKg(PARAMETROS_RAZA[RAZA_REFERENCIA].pesoAdultoKg.hembra)
  }
}

/**
 * Condición corporal de 0 a 1 a partir del peso del día de la verdad.
 *
 * Es una curva suave y acotada: con la mitad del peso esperado la vaca se ve
 * flaca (0) y con una vez y media se ve gorda (1). Así una vaca que engorda
 * entre dos pesajes se ve engordar, y una que nunca se pesó se queda en media
 * en lugar de inventarle un estado. `null` no es cero: es desconocido.
 */
export function condicionCorporal(kilos: number | null, pesoMedio: number): number {
  if (kilos === null || !Number.isFinite(kilos) || kilos <= 0) {
    return 0.5
  }
  if (!Number.isFinite(pesoMedio) || pesoMedio <= 0) {
    return 0.5
  }
  const razon = kilos / pesoMedio
  /** De 0.5× a 1.5× del peso esperado, mapeado a 0..1 y acotado. */
  const cruda = (razon - 0.5) / 1
  return Math.min(1, Math.max(0, cruda))
}

/**
 * El aspecto de una vaca: familia, pelaje, condición y talla.
 *
 * Es determinista: la misma raza y el mismo id dan siempre lo mismo, y el
 * pelaje no depende del día, del clima ni del orden en que se dibujen las
 * vacas. Dos vacas del mismo hato con la misma raza se ven distintas porque
 * el id cambia el pelaje y el desvío de talla.
 */
export function aspectoDeVaca(datos: DatosDeAspecto): AspectoDeVaca {
  const familia = familiaDeRaza(datos.raza)
  const rasgos = RASGOS_POR_FAMILIA[familia]
  const pelaje = elegirPelaje(familia, datos.id)
  const pesoMedio = pesoMedioDeCategoria(familia, datos.categoria, datos.raza)
  return {
    familia,
    rasgos,
    pelaje,
    condicion: condicionCorporal(datos.kilos, pesoMedio),
    talla: fraccionEntre(`${datos.id}:talla-malla`, 0.94, 1.06),
    giroExtra: fraccionEntre(`${datos.id}:giro-malla`, -0.05, 0.05),
  }
}

/** El pelaje que le toca, estable por id dentro de los de su familia. */
export function elegirPelaje(familia: Familia, animalId: string): Pelaje {
  const pelajes = RASGOS_POR_FAMILIA[familia].pelajes
  const primero = pelajes[0]
  if (primero === undefined) {
    throw new RangeError(`La familia «${familia}» no tiene pelajes declarados.`)
  }
  const indice = Math.floor(fraccion(`${animalId}:pelaje`) * pelajes.length)
  return pelajes[Math.min(pelajes.length - 1, Math.max(0, indice))] ?? primero
}
