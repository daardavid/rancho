import type { Raza } from '../escenario/esquema.ts'

/**
 * Parámetros por raza del laboratorio de captura (R-83, ADR-024).
 *
 * **Todo esto es supuesto del laboratorio.** No es verdad de ningún rancho, no
 * es una recomendación de manejo y no está medido en el repositorio: son rangos
 * típicos reportados para cada raza, redondeados, que sirven para que un
 * escenario del norte árido o del altiplano se vea y se comporte distinto al
 * trópico de Tabasco. Cada raza dice en `supuesto` de dónde sale y qué no
 * cubre; `fuente` queda en `null` mientras no haya una fuente citada y
 * verificada dentro del repositorio.
 *
 * Cómo lo usa el motor: los paquetes de tipo de rancho siguen mandando en el
 * manejo (cada cuánto se pesa, cuándo se vende, qué peso se busca). La raza
 * aporta la **biología del animal**, y lo hace como un factor relativo contra
 * `cruzas`, la raza de referencia del laboratorio:
 *
 * - Ganancia diaria de cada categoría = la del paquete × (ganancia de la raza ÷
 *   ganancia de `cruzas`).
 * - Peso al nacer y peso adulto = el rango del paquete × (media de la raza ÷
 *   media de `cruzas`).
 *
 * Por eso `cruzas` tiene factor exactamente 1 en todo: los escenarios que ya
 * existían se declaran con esa raza y su verdad no cambia más que por la raza.
 */

/** Un rango de kilos, cerrado en los dos extremos. */
export interface RangoKg {
  readonly minimo: number
  readonly maximo: number
}

/** Ganancia diaria esperada por categoría del motor, en gramos por día. */
export interface GananciaPorCategoria {
  readonly becerro: number
  readonly vaca: number
  readonly toro: number
}

export interface ParametrosRaza {
  readonly raza: Raza
  /** Nombre con el que se dice en el rancho. */
  readonly nombre: string
  readonly pesoNacimientoKg: RangoKg
  readonly pesoAdultoKg: {
    readonly hembra: RangoKg
    readonly macho: RangoKg
  }
  readonly gananciaGramosPorDia: GananciaPorCategoria
  /** `null` mientras no haya una fuente citada y verificable en el repositorio. */
  readonly fuente: string | null
  /** Qué cubre el supuesto y qué no. */
  readonly supuesto: string
}

/** La raza contra la que se mide todo lo demás: factor 1 en cada parámetro. */
export const RAZA_REFERENCIA: Raza = 'cruzas'

const SUPUESTO_GENERAL =
  'Supuesto del laboratorio: rango típico reportado para la raza, redondeado; no está medido en ningún rancho del repositorio ni es una recomendación de manejo.'

export const PARAMETROS_RAZA: Readonly<Record<Raza, ParametrosRaza>> = {
  brahman: {
    raza: 'brahman',
    nombre: 'Brahman',
    pesoNacimientoKg: { minimo: 30, maximo: 38 },
    pesoAdultoKg: {
      hembra: { minimo: 450, maximo: 600 },
      macho: { minimo: 700, maximo: 950 },
    },
    gananciaGramosPorDia: { becerro: 700, vaca: 130, toro: 165 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Cebú de carne de clima cálido; aguanta calor y garrapata mejor que las razas europeas.`,
  },
  gyr: {
    raza: 'gyr',
    nombre: 'Gyr',
    pesoNacimientoKg: { minimo: 28, maximo: 36 },
    pesoAdultoKg: {
      hembra: { minimo: 400, maximo: 520 },
      macho: { minimo: 600, maximo: 800 },
    },
    gananciaGramosPorDia: { becerro: 650, vaca: 120, toro: 150 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Cebú de doble propósito; aquí solo se modela su peso y su ganancia de carne, no la leche.`,
  },
  suizo: {
    raza: 'suizo',
    nombre: 'Suizo Europeo',
    pesoNacimientoKg: { minimo: 32, maximo: 42 },
    pesoAdultoKg: {
      hembra: { minimo: 480, maximo: 620 },
      macho: { minimo: 750, maximo: 1_000 },
    },
    gananciaGramosPorDia: { becerro: 800, vaca: 145, toro: 185 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Doble propósito de origen europeo, muy usado en cruzamiento con cebú en el trópico.`,
  },
  holstein: {
    raza: 'holstein',
    nombre: 'Holstein',
    pesoNacimientoKg: { minimo: 35, maximo: 45 },
    pesoAdultoKg: {
      hembra: { minimo: 550, maximo: 680 },
      macho: { minimo: 800, maximo: 1_000 },
    },
    gananciaGramosPorDia: { becerro: 600, vaca: 110, toro: 140 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Raza lechera: crece más pesada pero engorda menos que una de carne. La leche no se modela.`,
  },
  jersey: {
    raza: 'jersey',
    nombre: 'Jersey',
    pesoNacimientoKg: { minimo: 22, maximo: 30 },
    pesoAdultoKg: {
      hembra: { minimo: 350, maximo: 450 },
      macho: { minimo: 550, maximo: 700 },
    },
    gananciaGramosPorDia: { becerro: 500, vaca: 90, toro: 115 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Raza lechera chica; la más liviana de la lista. La leche no se modela.`,
  },
  charolais: {
    raza: 'charolais',
    nombre: 'Charolais',
    pesoNacimientoKg: { minimo: 38, maximo: 48 },
    pesoAdultoKg: {
      hembra: { minimo: 550, maximo: 700 },
      macho: { minimo: 900, maximo: 1_100 },
    },
    gananciaGramosPorDia: { becerro: 1_000, vaca: 175, toro: 220 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Raza europea de carne, la de mayor peso y ganancia de la lista; suele usarse en cruzamiento terminal.`,
  },
  angus: {
    raza: 'angus',
    nombre: 'Angus',
    pesoNacimientoKg: { minimo: 30, maximo: 40 },
    pesoAdultoKg: {
      hembra: { minimo: 500, maximo: 600 },
      macho: { minimo: 800, maximo: 950 },
    },
    gananciaGramosPorDia: { becerro: 950, vaca: 165, toro: 210 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Raza europea de carne, de las preferidas para engorda y cruzamiento en el norte.`,
  },
  brangus: {
    raza: 'brangus',
    nombre: 'Brangus',
    pesoNacimientoKg: { minimo: 30, maximo: 40 },
    pesoAdultoKg: {
      hembra: { minimo: 480, maximo: 600 },
      macho: { minimo: 800, maximo: 1_000 },
    },
    gananciaGramosPorDia: { becerro: 850, vaca: 150, toro: 190 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Cruza sintética de Brahman y Angus: mezcla el aguante del cebú con la canal europea.`,
  },
  beefmaster: {
    raza: 'beefmaster',
    nombre: 'Beefmaster',
    pesoNacimientoKg: { minimo: 30, maximo: 40 },
    pesoAdultoKg: {
      hembra: { minimo: 480, maximo: 620 },
      macho: { minimo: 800, maximo: 1_000 },
    },
    gananciaGramosPorDia: { becerro: 850, vaca: 150, toro: 190 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Cruza de tres vías con base cebú, de carne; se usa en agostadero del norte.`,
  },
  simmental: {
    raza: 'simmental',
    nombre: 'Simmental',
    pesoNacimientoKg: { minimo: 36, maximo: 46 },
    pesoAdultoKg: {
      hembra: { minimo: 550, maximo: 680 },
      macho: { minimo: 900, maximo: 1_100 },
    },
    gananciaGramosPorDia: { becerro: 1_000, vaca: 175, toro: 220 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Raza europea de carne y doble propósito; aquí se modela como carne.`,
  },
  criollo: {
    raza: 'criollo',
    nombre: 'Criollo',
    pesoNacimientoKg: { minimo: 22, maximo: 30 },
    pesoAdultoKg: {
      hembra: { minimo: 350, maximo: 450 },
      macho: { minimo: 550, maximo: 700 },
    },
    gananciaGramosPorDia: { becerro: 450, vaca: 80, toro: 100 },
    fuente: null,
    supuesto: `${SUPUESTO_GENERAL} Ganado adaptado localmente: chico y de ganancia baja, pero rústico en agostadero pobre.`,
  },
  cruzas: {
    raza: 'cruzas',
    nombre: 'Cruzas',
    pesoNacimientoKg: { minimo: 28, maximo: 42 },
    pesoAdultoKg: {
      hembra: { minimo: 360, maximo: 480 },
      macho: { minimo: 700, maximo: 850 },
    },
    gananciaGramosPorDia: { becerro: 650, vaca: 120, toro: 150 },
    fuente: null,
    supuesto:
      'Raza de referencia del laboratorio: sin raza definida, con los valores que ya usaban los paquetes antes de R-83. Todo se compara contra ella, así que su factor es 1.',
  },
}

/** Los parámetros de una raza. Rechaza un id que no exista. */
export function parametrosDeRaza(raza: Raza): ParametrosRaza {
  const parametros = PARAMETROS_RAZA[raza]
  if (parametros === undefined) {
    throw new RangeError(`Raza desconocida: «${String(raza)}».`)
  }
  return parametros
}

/** Punto medio de un rango, en kilos. */
export function mediaKg(rango: RangoKg): number {
  return (rango.minimo + rango.maximo) / 2
}

/**
 * Nombre para mostrar de una raza. Acepta el id que trae la verdad y no falla
 * con uno desconocido: una verdad vieja o de otro taller se lee como es.
 */
export function nombreDeRaza(raza: string | null | undefined): string {
  if (raza === null || raza === undefined || raza === '') {
    return 'Sin raza declarada'
  }
  const parametros = (PARAMETROS_RAZA as Record<string, ParametrosRaza | undefined>)[raza]
  return parametros?.nombre ?? raza
}
