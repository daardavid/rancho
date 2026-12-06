import { crearAzar, type GeneradorAzar } from '../azar.ts'
import { parametrosDeRaza, mediaKg, RAZA_REFERENCIA } from '../datos/razas.ts'
import type { Raza, RazaMezcla } from '../escenario/esquema.ts'
import type { Sexo } from './tipos.ts'

/**
 * Razas dentro del motor (R-83, [ADR-024](../../../../../docs/architecture/adr/ADR-024-taller-y-regiones.md)).
 *
 * El escenario declara una mezcla de razas. El motor reparte esa mezcla entre
 * los animales de forma determinista —misma semilla, mismas razas— y de ahí
 * saca los factores con los que la raza ajusta la biología del animal: cuánto
 * pesa al nacer, cuánto llega a pesar de adulto y cuánto gana por día.
 *
 * La raza **no** decide el manejo. Cada cuánto se pesa, cuándo se vende y qué
 * peso se busca siguen siendo del paquete del tipo de rancho. La raza solo
 * cambia lo que al animal le pasa en el cuerpo.
 *
 * Todo factor se mide contra `cruzas`, la raza de referencia: su factor es 1 en
 * todo, así que un escenario que no declara mezcla se comporta igual que antes
 * de R-83. Los números de cada raza son supuestos del laboratorio y viven en
 * `src/datos/razas.ts`.
 */

/** Cuánto pesa, cuánto mide y cuánto gana una raza, como factor contra `cruzas`. */
export interface FactoresDeRaza {
  /** Peso al nacer. */
  readonly nacimiento: number
  /** Peso adulto por sexo. */
  readonly adulto: Readonly<Record<Sexo, number>>
  /** Ganancia diaria por categoría del paquete. */
  readonly ganancia: Readonly<Record<string, number>>
}

/** Mezcla ya resuelta en tramos acumulados, para sortear sin repetir cuentas. */
export interface PerfilRazas {
  readonly mezcla: readonly RazaMezcla[]
  readonly tramos: readonly { readonly raza: Raza; readonly hasta: number }[]
}

/**
 * Prepara la mezcla del escenario. El esquema ya garantizó que las
 * proporciones suman 1 y que no hay razas repetidas; aquí solo se acumulan.
 */
export function crearPerfilRazas(mezcla: readonly RazaMezcla[]): PerfilRazas {
  const tramos: { raza: Raza; hasta: number }[] = []
  let acumulado = 0
  for (const entrada of mezcla) {
    acumulado += entrada.proporcion
    tramos.push({ raza: entrada.raza, hasta: acumulado })
  }
  return { mezcla, tramos }
}

/**
 * Azar propio de las razas, separado del azar del manejo.
 *
 * Va en su propio flujo porque repartir razas es una decisión de quién es cada
 * animal, no de qué le pasa: si compartiera el flujo del paquete, cambiar la
 * mezcla movería también los partos y los pesajes, y comparar dos escenarios
 * dejaría de decir nada sobre las razas.
 */
export function azarDeRazas(semilla: number): GeneradorAzar {
  return crearAzar((semilla ^ 0x9e37_79b9) >>> 0)
}

/** La raza que le toca al siguiente animal, con la proporción del escenario. */
export function elegirRaza(perfil: PerfilRazas, azar: GeneradorAzar): Raza {
  const primero = perfil.tramos[0]
  if (primero === undefined) {
    // El esquema no deja pasar una mezcla vacía; si llegara aquí es un error.
    throw new Error('La mezcla de razas del escenario está vacía.')
  }
  if (perfil.tramos.length === 1) {
    // Un solo tramo no necesita sortear ni consumir azar.
    return primero.raza
  }
  const sorteo = azar.siguiente()
  for (const tramo of perfil.tramos) {
    if (sorteo < tramo.hasta) {
      return tramo.raza
    }
  }
  // El último tramo cierra en 1; el redondeo de punto flotante puede dejar
  // `sorteo` un pelo arriba. Se queda con la última raza en lugar de fallar.
  return perfil.tramos[perfil.tramos.length - 1]?.raza ?? primero.raza
}

const CACHE_FACTORES = new Map<Raza, FactoresDeRaza>()

/** Los factores de una raza contra `cruzas`. Se calculan una vez por raza. */
export function factoresDeRaza(raza: Raza): FactoresDeRaza {
  const enCache = CACHE_FACTORES.get(raza)
  if (enCache !== undefined) {
    return enCache
  }

  const propia = parametrosDeRaza(raza)
  const referencia = parametrosDeRaza(RAZA_REFERENCIA)

  const ganancia: Record<string, number> = {}
  for (const categoria of Object.keys(referencia.gananciaGramosPorDia)) {
    const base = referencia.gananciaGramosPorDia[
      categoria as keyof typeof referencia.gananciaGramosPorDia
    ]
    const valor = propia.gananciaGramosPorDia[
      categoria as keyof typeof propia.gananciaGramosPorDia
    ]
    if (base !== undefined && base !== 0 && valor !== undefined) {
      ganancia[categoria] = valor / base
    }
  }

  const factores: FactoresDeRaza = {
    nacimiento: mediaKg(propia.pesoNacimientoKg) / mediaKg(referencia.pesoNacimientoKg),
    adulto: {
      hembra: mediaKg(propia.pesoAdultoKg.hembra) / mediaKg(referencia.pesoAdultoKg.hembra),
      macho: mediaKg(propia.pesoAdultoKg.macho) / mediaKg(referencia.pesoAdultoKg.macho),
    },
    ganancia,
  }
  CACHE_FACTORES.set(raza, factores)
  return factores
}

/** Factor de ganancia de una raza en una categoría; 1 si la categoría no aplica. */
export function factorDeGanancia(raza: Raza, categoria: string): number {
  return factoresDeRaza(raza).ganancia[categoria] ?? 1
}
