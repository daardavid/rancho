import type { GeneradorAzar } from '../azar.ts'
import type { Escenario, Raza, TipoRancho } from '../escenario/esquema.ts'
import type { Temperamento } from './temperamento.ts'

/**
 * Piezas comunes del motor de vida y de los paquetes de tipo de rancho (R-48).
 *
 * El motor no sabe de engorda ni de cría: sabe de animales, días y de un
 * vocabulario chico de hechos. Cada paquete decide qué categorías tiene, con
 * qué frecuencia pasan sus eventos y con qué parámetros.
 *
 * Desde R-83 también sabe de razas: el escenario declara una mezcla, el motor le
 * toca una a cada animal y la raza ajusta el peso al nacer, el peso adulto y la
 * ganancia diaria. El manejo —cuándo se pesa, cuándo se vende— sigue siendo del
 * paquete.
 */

/** Sexo en el lenguaje del rancho. */
export type Sexo = 'macho' | 'hembra'

/** Lo que le pasó al animal dentro de la corrida. */
export type EstadoAnimal = 'presente' | 'vendido' | 'muerto' | 'faltante'

export type MotivoAlta = 'inicial' | 'compra' | 'nacimiento'

export type TipoEvento =
  | 'alta'
  | 'compra'
  | 'parto'
  | 'arete'
  | 'destete'
  | 'movimiento'
  | 'pesaje'
  | 'venta'
  | 'muerte'
  | 'faltante'

/**
 * Animal tal como lo mantiene el motor durante la corrida.
 *
 * El peso real vive en gramos enteros; kilos y dinero se guardan como texto
 * decimal cuando salen a la verdad. `madreId` es `null` cuando no se conoce.
 */
export interface Animal {
  readonly id: string
  arete: string | null
  chip: boolean
  readonly sexo: Sexo
  readonly categoria: string
  readonly fechaNacimiento: string | null
  pesoGramos: number
  potrero: string
  readonly madreId: string | null
  estado: EstadoAnimal
  readonly motivoAlta: MotivoAlta
  /** Raza que le tocó del escenario (R-83). Es supuesto del laboratorio. */
  readonly raza: Raza
  /**
   * Temperamento del 1 al 5 (R-78). Supuesto del laboratorio: no se manda a
   * RANCHO. Es fijo por animal y determinista por semilla.
   */
  readonly temperamento: Temperamento
}

/** Los datos del animal que viajan dentro de un evento de la verdad. */
export interface AnimalEnVerdad {
  readonly id: string
  readonly arete: string | null
  readonly chip: boolean
  readonly sexo: Sexo
  readonly categoria: string
  readonly fechaNacimiento: string | null
  readonly kilos: string
  readonly potrero: string
  readonly madreId: string | null
  readonly raza: Raza
  /**
   * Temperamento del animal (R-78), del 1 al 5. Es un dato del laboratorio y
   * no viaja a RANCHO. Va opcional porque una verdad escrita antes de R-78 no
   * lo trae: `undefined` es «no se declaró» y se lee como el más tranquilo, en
   * vez de inventarle un número.
   */
  readonly temperamento?: Temperamento | undefined
}

interface EventoBase {
  readonly tipo: TipoEvento
  readonly dia: string
}

export interface EventoAlta extends EventoBase {
  readonly tipo: 'alta'
  readonly motivo: 'inicial'
  readonly animal: AnimalEnVerdad
}

export interface EventoCompra extends EventoBase {
  readonly tipo: 'compra'
  readonly precioPorKilo: string
  readonly animales: readonly AnimalEnVerdad[]
}

export interface EventoParto extends EventoBase {
  readonly tipo: 'parto'
  readonly madreId: string
  readonly cria: AnimalEnVerdad
}

export interface EventoArete extends EventoBase {
  readonly tipo: 'arete'
  readonly animalId: string
  readonly arete: string
  readonly chip: boolean
}

export interface EventoDestete extends EventoBase {
  readonly tipo: 'destete'
  readonly criaId: string
  readonly madreId: string | null
}

export interface EventoMovimiento extends EventoBase {
  readonly tipo: 'movimiento'
  readonly animalId: string
  readonly de: string
  readonly a: string
}

export interface EventoPesaje extends EventoBase {
  readonly tipo: 'pesaje'
  readonly animalId: string
  readonly arete: string | null
  readonly kilos: string
  readonly calidad: 'measured'
  readonly potrero: string
}

export interface EventoVenta extends EventoBase {
  readonly tipo: 'venta'
  readonly animalId: string
  readonly kilos: string
  readonly precioPorKilo: string
  readonly importe: string
}

export interface EventoMuerte extends EventoBase {
  readonly tipo: 'muerte'
  readonly animalId: string
  /** `null`: en la verdad no quedó anotada la causa. */
  readonly causa: string | null
}

export interface EventoFaltante extends EventoBase {
  readonly tipo: 'faltante'
  readonly animalId: string
}

export type Evento =
  | EventoAlta
  | EventoCompra
  | EventoParto
  | EventoArete
  | EventoDestete
  | EventoMovimiento
  | EventoPesaje
  | EventoVenta
  | EventoMuerte
  | EventoFaltante

/** Lo que un paquete pide al motor que cree. */
export interface DatosNuevoAnimal {
  readonly sexo: Sexo
  readonly categoria: string
  readonly fechaNacimiento: string | null
  readonly pesoGramos: number
  readonly potrero: string
  readonly madreId: string | null
  /** Si nace sin arete, el paquete lo pone después con `ponerArete`. */
  readonly conArete: boolean
  readonly conChip: boolean
  /**
   * Con qué parámetro de la raza se ajusta el peso que declaró el paquete
   * (R-83): `nacimiento` para la cría que nace y `adulto` para una vaca o un
   * toro ya crecidos. Sin él, el peso se usa tal cual: el de una compra es lo
   * que dijo la báscula, no un rasgo de la raza.
   *
   * El paquete sigue declarando el peso base de la raza de referencia
   * (`cruzas`), cuyo factor es 1; así los escenarios viejos no cambian.
   */
  readonly escalaPeso?: 'nacimiento' | 'adulto' | undefined
}

/**
 * Crecimiento de una categoría.
 *
 * `gramosPorDia` es la media y `ruidoGramos` la amplitud de un ruido uniforme
 * entero en gramos por día. Los dos son supuestos del paquete y se pueden
 * cambiar desde `parametros` del escenario. La raza multiplica la media (y el
 * ruido con ella), así que dos razas del mismo paquete no engordan igual.
 */
export interface ReglaCrecimiento {
  readonly gramosPorDia: number
  readonly ruidoGramos: number
}

/**
 * Lo que el motor le ofrece a un paquete.
 *
 * Las operaciones que cambian al animal también escriben el evento en la
 * verdad del día. Así el paquete decide qué pasa y el motor no repite esa
 * lógica en cada tipo de rancho.
 */
export interface ContextoMotor {
  readonly dia: number
  readonly fecha: string
  readonly escenario: Escenario
  readonly azar: GeneradorAzar
  readonly parametros: Readonly<Record<string, number>>
  readonly animales: readonly Animal[]
  readonly potreros: readonly string[]
  animalesPresentes(): readonly Animal[]
  buscarAnimal(id: string): Animal | undefined
  parametro(nombre: string): number
  potreroAleatorio(): string
  crearInicial(datos: DatosNuevoAnimal): Animal
  comprar(
    lote: readonly DatosNuevoAnimal[],
    precioPorKiloCentavos: number,
  ): readonly Animal[]
  nacer(datos: DatosNuevoAnimal): Animal
  pesar(animalId: string): void
  vender(animalId: string, precioPorKiloCentavos: number): void
  morir(animalId: string, causa: string | null): void
  faltar(animalId: string): void
  mover(animalId: string, potrero: string): void
  ponerArete(animalId: string, chip: boolean): void
  destetar(animalId: string): void
}

/** Lo que un paquete implementa para un tipo de rancho. */
export interface PaqueteTipoRancho {
  readonly crecimiento: Readonly<Record<string, ReglaCrecimiento>>
  /** Día 0: crea el hato inicial. */
  iniciar(contexto: ContextoMotor): void
  /** Cada día después de aplicar el crecimiento. */
  planearDia(contexto: ContextoMotor): void
}

/** Definición que el registro ofrece al motor. */
export interface DefinicionPaquete {
  readonly id: TipoRancho
  readonly categorias: readonly string[]
  readonly parametrosPorOmision: Readonly<Record<string, number>>
  readonly crear: (parametros: Readonly<Record<string, number>>) => PaqueteTipoRancho
}

export interface ResultadoSimulacion {
  readonly escenario: Escenario
  readonly paquete: TipoRancho
  readonly categorias: readonly string[]
  readonly parametros: Readonly<Record<string, number>>
  readonly eventos: readonly Evento[]
  readonly animales: readonly Animal[]
  /** El contenido exacto de `verdad.jsonl`. */
  readonly verdad: string
}
