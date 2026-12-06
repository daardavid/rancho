import type { Region } from '../escenario/esquema.ts'

/**
 * Parámetros por región de México del laboratorio de captura (R-83, ADR-024).
 *
 * **Todo esto es supuesto del laboratorio.** Ningún dato de aquí está medido en
 * un rancho del repositorio ni viene de una fuente citada: son temporadas y
 * calidades de pasto redondeadas, puestas como **datos** para que el motor las
 * pueda usar cuando una tarea las pida. Hoy el motor **no** las usa para hacer
 * crecer a los animales: el crecimiento lo mandan el paquete y la raza. La
 * pantalla por región (vegetación, suelo, cielo y luz) es R-84 y no vive aquí.
 *
 * La calidad del pasto va de 0 a 1: 0 es agostadero seco sin nada que comer y 1
 * es el mejor mes de la región. Es una escala relativa dentro de la misma
 * región, no comparable entre regiones.
 */

/** Temporada del año en el lenguaje del rancho. */
export type Temporada = 'lluvias' | 'secas' | 'transicion'

/** Un mes del año con su temporada y la calidad del pasto. */
export interface MesDeRegion {
  /** 1 = enero, 12 = diciembre. */
  readonly mes: number
  readonly temporada: Temporada
  /** Calidad relativa del pasto de 0 a 1 dentro de la región. */
  readonly calidadPasto: number
}

export interface ParametrosRegion {
  readonly region: Region
  /** Nombre con el que se dice en el rancho. */
  readonly nombre: string
  /** Qué estados o zonas representa. */
  readonly cobertura: string
  /** Los doce meses, en orden de enero a diciembre. */
  readonly meses: readonly MesDeRegion[]
  /** `null` mientras no haya una fuente citada y verificable en el repositorio. */
  readonly fuente: string | null
  readonly supuesto: string
}

const SUPUESTO =
  'Supuesto del laboratorio: temporadas y calidad de pasto redondeadas de la práctica de la zona; no están medidas ni tienen fuente citada en el repositorio, y no son una recomendación de manejo.'

/** Un año de meses a partir de la temporada y la calidad de cada mes. */
function meses(
  calendario: readonly (readonly [Temporada, number])[],
): readonly MesDeRegion[] {
  return calendario.map(([temporada, calidadPasto], indice) => ({
    mes: indice + 1,
    temporada,
    calidadPasto,
  }))
}

export const PARAMETROS_REGION: Readonly<Record<Region, ParametrosRegion>> = {
  'tropico-humedo': {
    region: 'tropico-humedo',
    nombre: 'Trópico húmedo del Golfo y Sureste',
    cobertura: 'Tabasco, sur de Veracruz, Campeche, Quintana Roo, oriente de Chiapas y de Oaxaca.',
    meses: meses([
      ['secas', 0.45], // enero
      ['secas', 0.4], // febrero
      ['secas', 0.35], // marzo
      ['secas', 0.35], // abril
      ['lluvias', 0.7], // mayo
      ['lluvias', 0.95], // junio
      ['lluvias', 1], // julio
      ['lluvias', 1], // agosto
      ['lluvias', 1], // septiembre
      ['lluvias', 0.95], // octubre
      ['lluvias', 0.85], // noviembre
      ['transicion', 0.6], // diciembre
    ]),
    fuente: null,
    supuesto: `${SUPUESTO} Lluvias de mayo a noviembre, con los meses más secos de marzo y abril: el pasto no desaparece, baja.`,
  },
  'norte-arido': {
    region: 'norte-arido',
    nombre: 'Norte árido',
    cobertura: 'Sonora, Chihuahua, Coahuila, Nuevo León, Durango, Zacatecas y Baja California.',
    meses: meses([
      ['secas', 0.15], // enero
      ['secas', 0.15], // febrero
      ['secas', 0.1], // marzo
      ['secas', 0.1], // abril
      ['secas', 0.1], // mayo
      ['lluvias', 0.55], // junio
      ['lluvias', 0.9], // julio
      ['lluvias', 1], // agosto
      ['lluvias', 0.85], // septiembre
      ['transicion', 0.45], // octubre
      ['secas', 0.25], // noviembre
      ['secas', 0.2], // diciembre
    ]),
    fuente: null,
    supuesto: `${SUPUESTO} Lluvias de verano cortas y agostadero seco la mayor parte del año; la diferencia entre el mejor y el peor mes es la más grande de las cuatro regiones.`,
  },
  'altiplano-centro': {
    region: 'altiplano-centro',
    nombre: 'Altiplano y centro',
    cobertura: 'Estado de México, Hidalgo, Tlaxcala, Puebla, Querétaro, Guanajuato, Aguascalientes, San Luis Potosí y Jalisco alto.',
    meses: meses([
      ['secas', 0.3], // enero
      ['secas', 0.25], // febrero
      ['secas', 0.3], // marzo
      ['secas', 0.4], // abril
      ['transicion', 0.55], // mayo
      ['lluvias', 0.85], // junio
      ['lluvias', 1], // julio
      ['lluvias', 1], // agosto
      ['lluvias', 0.9], // septiembre
      ['transicion', 0.6], // octubre
      ['secas', 0.45], // noviembre
      ['secas', 0.35], // diciembre
    ]),
    fuente: null,
    supuesto: `${SUPUESTO} Lluvias de junio a septiembre y temporal de frío en invierno; es la región de la lista con la temporada de lluvias más corta.`,
  },
  occidente: {
    region: 'occidente',
    nombre: 'Occidente',
    cobertura: 'Jalisco, Michoacán, Colima, Nayarit, Sinaloa y sur de Zacatecas.',
    meses: meses([
      ['secas', 0.3], // enero
      ['secas', 0.25], // febrero
      ['secas', 0.2], // marzo
      ['secas', 0.2], // abril
      ['secas', 0.3], // mayo
      ['lluvias', 0.8], // junio
      ['lluvias', 1], // julio
      ['lluvias', 1], // agosto
      ['lluvias', 0.9], // septiembre
      ['transicion', 0.5], // octubre
      ['secas', 0.35], // noviembre
      ['secas', 0.3], // diciembre
    ]),
    fuente: null,
    supuesto: `${SUPUESTO} Lluvias de junio a septiembre y secas largas de marzo a mayo; es la región de la lista con el año más parejo fuera de lluvias.`,
  },
}

/** Los parámetros de una región. Rechaza un id que no exista. */
export function parametrosDeRegion(region: Region): ParametrosRegion {
  const parametros = PARAMETROS_REGION[region]
  if (parametros === undefined) {
    throw new RangeError(`Región desconocida: «${String(region)}».`)
  }
  return parametros
}

/**
 * Nombre para mostrar de una región. Acepta el id que trae el escenario y no
 * falla con uno desconocido: un escenario viejo se lee como es.
 */
export function nombreDeRegion(region: string | null | undefined): string {
  if (region === null || region === undefined || region === '') {
    return 'Sin región declarada'
  }
  const parametros = (PARAMETROS_REGION as Record<string, ParametrosRegion | undefined>)[
    region
  ]
  return parametros?.nombre ?? region
}

/** El mes de una región por su número (1 a 12). */
export function mesDeRegion(region: Region, mes: number): MesDeRegion {
  const parametros = parametrosDeRegion(region)
  const encontrado = parametros.meses[mes - 1]
  if (encontrado === undefined) {
    throw new RangeError(`Mes inválido: ${String(mes)}. Debe ser de 1 a 12.`)
  }
  return encontrado
}
