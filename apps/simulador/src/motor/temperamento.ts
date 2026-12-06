import { crearAzar, type GeneradorAzar } from '../azar.ts'

/**
 * Temperamento de cada animal dentro del motor (R-78, INC-015,
 * [ADR-023](../../../../../docs/architecture/adr/ADR-023-vacas-realistas.md)).
 *
 * Un animal del laboratorio tiene un temperamento del 1 al 5, en una escala tipo
 * «chute score»: 1 es una vaca tranquila y 5 una que no deja trabajar. **Es un
 * supuesto del laboratorio**, no un dato del rancho: no se mide en Balancán, no
 * se captura en RANCHO y no viaja en ningún comando. Vive en la verdad del
 * simulador para que el resto del laboratorio —la sesión de báscula, la cámara,
 * la voz y el árbitro— pueda usar el mismo número, y en ese sentido es un dato
 * del laboratorio y no una columna inventada de la verdad del rancho.
 *
 * El temperamento es fijo por animal y determinista por semilla: el mismo
 * escenario y la misma semilla le dan a cada animal el mismo temperamento, y la
 * corrida se puede repetir. La distribución sale del escenario, con una mezcla
 * general y una por categoría, porque un toro de tres años no se comporta como
 * un becerro destetado.
 */

/** Los cinco temperamentos, de tranquila a brava. */
export const TEMPERAMENTOS = [1, 2, 3, 4, 5] as const

export type Temperamento = (typeof TEMPERAMENTOS)[number]

/**
 * La distribución por omisión: un hato con mayoría de animales tranquilos, unos
 * cuantos nerviosos y pocos bravos.
 *
 * Es un supuesto del laboratorio como todos los demás. No pretende describir a
 * Balancán ni a ningún rancho real: sin una medición del corral, lo honesto es
 * declararlo y ofrecer la perilla del escenario para cambiarlo.
 *
 * Los pesos no tienen que sumar 1; el reparto los normaliza. Se usan cinco
 * números, uno por temperamento del 1 al 5.
 */
export const DISTRIBUCION_POR_OMISION: readonly number[] = Object.freeze([
  0.35, 0.3, 0.2, 0.1, 0.05,
])

/** La configuración del escenario, tal como la valida el esquema. */
export interface ConfiguracionTemperamento {
  /** Los pesos para los temperamentos 1 a 5 del hato en general. */
  readonly distribucion?: readonly number[] | undefined
  /** Pesos propios de una categoría; lo que no se declare usa `distribucion`. */
  readonly porCategoria?: Readonly<Record<string, readonly number[]>> | undefined
}

/**
 * Cuánto pesa cada temperamento en la sesión de pesaje y en la voz del vaquero.
 *
 * El 1 es la referencia y vale exactamente 1 para que el laboratorio pueda
 * comparar contra un animal tranquilo sin cambiar nada más. Todos los números
 * son supuestos: no hay una tasa medida de cuánto tarda una vaca brava en
 * asentarse, ni de cuántas veces tapa el arete con la cabeza.
 */
const FACTORES: Readonly<Record<Temperamento, number>> = Object.freeze({
  1: 1,
  2: 1.2,
  3: 1.6,
  4: 2.2,
  5: 3,
})

/**
 * El factor de un temperamento: cuántas veces más mueve la situación.
 *
 * Se usa como multiplicador de tasas de falla (una tasa de 0 sigue en 0, así
 * que una manga perfecta lo sigue siendo) y de tiempos de la báscula.
 */
export function factorDeTemperamento(temperamento: Temperamento): number {
  return FACTORES[temperamento]
}

/**
 * Cuánto se estira la oscilación de la báscula, como factor del tiempo base.
 *
 * Una vaca brava pisa, se golpea contra la puerta y sacude la cabeza: el número
 * tarda más en quedarse quieto. A 1 vale exactamente 1, así que un animal
 * tranquilo se comporta igual que antes de R-78; a 5 el tiempo casi se dobla
 * (1.48 veces).
 */
export function estiramientoDeOscilacion(temperamento: Temperamento): number {
  return 1 + 0.12 * (temperamento - 1)
}

/**
 * Cuánto se agranda el temblor del indicador, como factor de la amplitud base.
 *
 * A 1 el temblor es el de siempre; a 5 es 2.4 veces más amplio. La amplitud no
 * cambia el peso fijado, solo lo que cuesta llegar a él.
 */
export function amplitudDeTemblor(temperamento: Temperamento): number {
  return 1 + 0.35 * (temperamento - 1)
}

/** Un tramo acumulado de la mezcla, para sortear sin repetir cuentas. */
interface Tramo {
  readonly temperamento: Temperamento
  readonly hasta: number
}

/** El reparto ya resuelto: la mezcla general y la de cada categoría. */
export interface PerfilTemperamento {
  readonly general: readonly Tramo[]
  readonly porCategoria: Readonly<Record<string, readonly Tramo[]>>
}

/** Normaliza unos pesos en tramos acumulados que cierran en 1. */
function tramosDe(pesos: readonly number[]): readonly Tramo[] {
  const positivos: { temperamento: Temperamento; peso: number }[] = []
  for (let i = 0; i < TEMPERAMENTOS.length; i += 1) {
    const temperamento = TEMPERAMENTOS[i]
    const peso = pesos[i] ?? 0
    if (temperamento !== undefined && peso > 0) {
      positivos.push({ temperamento, peso })
    }
  }

  const total = positivos.reduce((suma, entrada) => suma + entrada.peso, 0)
  if (total <= 0) {
    // El esquema no deja pasar una distribución vacía; si llegara aquí, es el
    // temperamento más tranquilo y el laboratorio lo ve en la verdad.
    return [{ temperamento: 1, hasta: 1 }]
  }

  const tramos: Tramo[] = []
  let acumulado = 0
  for (const entrada of positivos) {
    acumulado += entrada.peso / total
    tramos.push({ temperamento: entrada.temperamento, hasta: acumulado })
  }
  return tramos
}

/** Prepara la distribución del escenario. Sin configuración, usa la de omisión. */
export function crearPerfilTemperamento(
  configuracion: ConfiguracionTemperamento | undefined,
): PerfilTemperamento {
  const general = tramosDe(configuracion?.distribucion ?? DISTRIBUCION_POR_OMISION)
  const porCategoria: Record<string, readonly Tramo[]> = {}
  for (const [categoria, pesos] of Object.entries(configuracion?.porCategoria ?? {})) {
    porCategoria[categoria] = tramosDe(pesos)
  }
  return { general, porCategoria }
}

/**
 * Azar propio del temperamento, separado del azar del manejo y del de las razas.
 *
 * Va aparte por la misma razón que el de las razas: el temperamento es quién es
 * el animal, no qué le pasa. Si compartiera el flujo del paquete, cambiar la
 * distribución movería también los partos y los pesajes, y comparar dos hatos
 * dejaría de decir algo sobre el temperamento.
 */
export function azarDeTemperamento(semilla: number): GeneradorAzar {
  return crearAzar((semilla ^ 0x2545_f491) >>> 0)
}

/** El temperamento que le toca al siguiente animal de `categoria`. */
export function elegirTemperamento(
  perfil: PerfilTemperamento,
  categoria: string,
  azar: GeneradorAzar,
): Temperamento {
  const tramos = perfil.porCategoria[categoria] ?? perfil.general
  const primero = tramos[0]
  if (primero === undefined) {
    return 1
  }
  if (tramos.length === 1) {
    // Un solo tramo no necesita sortear ni consumir azar.
    return primero.temperamento
  }

  const sorteo = azar.siguiente()
  for (const tramo of tramos) {
    if (sorteo < tramo.hasta) {
      return tramo.temperamento
    }
  }
  // El último tramo cierra en 1; el redondeo de punto flotante puede dejar
  // `sorteo` un pelo arriba. Se queda con el último en lugar de fallar.
  return tramos[tramos.length - 1]?.temperamento ?? primero.temperamento
}

/** El temperamento como número, ya validado: cualquier otro valor cae en 1. */
export function temperamentoValido(valor: number | undefined | null): Temperamento {
  if (valor === 2 || valor === 3 || valor === 4 || valor === 5) {
    return valor
  }
  return 1
}

/** Una curva de probabilidad por temperamento, con el 1 en la posición 0. */
type CurvaDeTemperamento = Readonly<Record<Temperamento, number>>

/** De una lista de cinco números, la curva por temperamento. */
function curva(valores: readonly [number, number, number, number, number]): CurvaDeTemperamento {
  return Object.freeze({
    1: valores[0],
    2: valores[1],
    3: valores[2],
    4: valores[3],
    5: valores[4],
  })
}

/**
 * Lo que el temperamento provoca por sí solo, con la manga del día impecable.
 *
 * Esta es la parte que hace que el temperamento cambie lo que se captura aunque
 * no haya barro, ni cámara sucia, ni vaquero apurado: una vaca brava tapa el
 * arete con la cabeza, no deja que el número se asiente y, de vez en cuando, se
 * regresa de la manga. Son **supuestos del laboratorio** —no hay una sola
 * medición de esto en Balancán— y por eso el 1 vale cero en todas: un animal
 * tranquilo se captura igual que antes de R-78.
 *
 * Cada curva se suma a la tasa del nivel con `1 - (1 - a)(1 - b)`, así que ni
 * desaparece con una manga limpia ni vuelve imposible una manga mala.
 */
export const INTRINSECAS: Readonly<{
  readonly sinAsentar: CurvaDeTemperamento
  readonly seRegresa: CurvaDeTemperamento
  readonly lodo: CurvaDeTemperamento
  readonly dosAnimales: CurvaDeTemperamento
  readonly noRegresaACero: CurvaDeTemperamento
}> = Object.freeze({
  /**
   * Que el indicador no se asiente. A 5 es uno de cada cinco animales: la vaca
   * que pisa, patea y sacude la cabeza hasta que la dejan bajar sin fijar.
   */
  sinAsentar: curva([0, 0.03, 0.07, 0.13, 0.2]),
  /**
   * Que el animal se regrese de la manga. A 5 es uno de cada veinte: se planta,
   * recula y se va sin subir. Es el hueco de pesaje que INC-015 pide.
   */
  seRegresa: curva([0, 0.01, 0.02, 0.035, 0.05]),
  /**
   * Que la cabeza tape el arete en la foto de la cámara. Es solo la cámara: el
   * peso se lee, lo que se pierde es la identidad.
   */
  lodo: curva([0, 0.02, 0.05, 0.09, 0.14]),
  /**
   * Que entre con otro animal encima de la báscula: el bravo empuja al de
   * adelante y suben los dos.
   */
  dosAnimales: curva([0, 0.01, 0.02, 0.03, 0.04]),
  /**
   * Que la báscula no regrese a cero después de su turno: el animal sale de
   * golpe y la plataforma se queda con lectura.
   */
  noRegresaACero: curva([0, 0.01, 0.02, 0.03, 0.04]),
})
