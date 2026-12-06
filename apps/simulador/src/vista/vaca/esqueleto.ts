/**
 * El esqueleto base de la vaca de la vista (R-74).
 *
 * Todas las vacas del simulador comparten estos huesos: la giba, los cuernos,
 * las orejas y el pelaje cambian por raza, pero el esqueleto no. Así el taller
 * de vacas (R-75) puede ajustar cada malla que genera la IA al mismo juego de
 * huesos y el movimiento de R-76 puede mover cualquier vaca con el mismo
 * código. Ver [INC-015](../../../../../../docs/product/increments/INC-015-vacas-realistas-y-temperamento.md)
 * y [ADR-023](../../../../../../docs/architecture/adr/ADR-023-vacas-realistas.md).
 *
 * Qué es y qué no es:
 * - Es **presentación del laboratorio**. No es verdad de ningún rancho: el
 *   rancho no sabe de huesos de una vaca dibujada.
 * - Los nombres son los del archivo de datos, en español, y el taller de R-75
 *   mapea a ellos lo que devuelva UniRig. El mapeo vive en el taller y no aquí.
 * - La vaca mira hacia **+X**, con el piso en `y = 0`. El hueso `raiz` queda
 *   entre las cuatro patas, en el origen de la escena.
 * - Las medidas están en **metros** de una vaca de referencia (cruz a 1.45 m):
 *   una vaca grande de carne. La malla de `malla.ts` usa estas mismas
 *   posiciones y después se lleva a la escala de la escena con
 *   `FACTOR_DE_ESCALA`.
 */

/** Una medida en metros, con el sistema de la escena: `[x, y, z]`. */
export type Punto = readonly [number, number, number]

/** Alto de la vaca de referencia a la cruz, en metros. */
export const ALTO_DE_REFERENCIA_M = 1.45

/**
 * Convierte metros a unidades de la escena (1 unidad = el alto de la cruz).
 *
 * La vista dibuja la vaca de 1 unidad de alto y la escala al alto del animal
 * (`altoVaca` en `jornada.ts`). El esqueleto y la malla usan el mismo factor,
 * así un hueso y su pedazo de malla nunca se separan.
 */
export const FACTOR_DE_ESCALA = 1 / ALTO_DE_REFERENCIA_M

/** De qué parte del cuerpo es el hueso. Sirve para agrupar y para documentar. */
export type ParteDelCuerpo =
  | 'raiz'
  | 'columna'
  | 'cuello'
  | 'cabeza'
  | 'cola'
  | 'pata-delantera'
  | 'pata-trasera'

export interface HuesoBase {
  readonly nombre: NombreHueso
  /** El hueso del que cuelga; `null` solo en la raíz. */
  readonly padre: NombreHueso | null
  /** Posición del hueso respecto a su padre, en metros. */
  readonly posicion: Punto
  readonly parte: ParteDelCuerpo
  /** Qué mueve este hueso, dicho para el taller y para el movimiento. */
  readonly descripcion: string
}

/**
 * Los nombres de hueso del esqueleto base.
 *
 * Cuatro patas con sus articulaciones: `pata` (hombro o cadera), codo o
 * rodilla, caña y pezuña. El miembro delantero tiene codo y el trasero
 * rodilla, como en el animal de verdad.
 */
export const NOMBRES_HUESO = [
  'raiz',
  'pelvis',
  'columna-lumbar',
  'columna-toracica',
  'cuello',
  'cabeza',
  'mandibula',
  'cola-1',
  'cola-2',
  'cola-3',
  'pata-delantera-izq',
  'codo-delantera-izq',
  'cana-delantera-izq',
  'pezuna-delantera-izq',
  'pata-delantera-der',
  'codo-delantera-der',
  'cana-delantera-der',
  'pezuna-delantera-der',
  'pata-trasera-izq',
  'rodilla-trasera-izq',
  'cana-trasera-izq',
  'pezuna-trasera-izq',
  'pata-trasera-der',
  'rodilla-trasera-der',
  'cana-trasera-der',
  'pezuna-trasera-der',
] as const

export type NombreHueso = (typeof NOMBRES_HUESO)[number]

/** Una pata completa, del hombro o la cadera a la pezuña. */
export interface PataBase {
  readonly nombre: 'delantera-izq' | 'delantera-der' | 'trasera-izq' | 'trasera-der'
  readonly pata: NombreHueso
  readonly segunda: NombreHueso
  readonly cana: NombreHueso
  readonly pezuna: NombreHueso
}

export const PATAS: readonly PataBase[] = [
  {
    nombre: 'delantera-izq',
    pata: 'pata-delantera-izq',
    segunda: 'codo-delantera-izq',
    cana: 'cana-delantera-izq',
    pezuna: 'pezuna-delantera-izq',
  },
  {
    nombre: 'delantera-der',
    pata: 'pata-delantera-der',
    segunda: 'codo-delantera-der',
    cana: 'cana-delantera-der',
    pezuna: 'pezuna-delantera-der',
  },
  {
    nombre: 'trasera-izq',
    pata: 'pata-trasera-izq',
    segunda: 'rodilla-trasera-izq',
    cana: 'cana-trasera-izq',
    pezuna: 'pezuna-trasera-izq',
  },
  {
    nombre: 'trasera-der',
    pata: 'pata-trasera-der',
    segunda: 'rodilla-trasera-der',
    cana: 'cana-trasera-der',
    pezuna: 'pezuna-trasera-der',
  },
] as const

/**
 * El esqueleto base, hueso por hueso.
 *
 * El orden va del padre al hijo: cada hueso aparece después del suyo, así que
 * recorrer la lista hacia adelante siempre alcanza para calcular posiciones.
 * Las cuatro pezuñas caen en `y = 0`, que es el piso.
 */
export const ESQUELETO_BASE: readonly HuesoBase[] = [
  {
    nombre: 'raiz',
    padre: null,
    posicion: [0, 0, 0],
    parte: 'raiz',
    descripcion:
      'Origen de la vaca: entre las cuatro patas, a ras de suelo. Mueve el animal entero.',
  },
  {
    nombre: 'pelvis',
    padre: 'raiz',
    posicion: [-0.75, 1.33, 0],
    parte: 'columna',
    descripcion: 'Grupa y cadera. De aquí cuelgan la cola y las dos patas traseras.',
  },
  {
    nombre: 'columna-lumbar',
    padre: 'pelvis',
    posicion: [0.65, 0.06, 0],
    parte: 'columna',
    descripcion: 'Lomo: el tramo de columna entre la grupa y el costillar.',
  },
  {
    nombre: 'columna-toracica',
    padre: 'columna-lumbar',
    posicion: [0.65, 0.06, 0],
    parte: 'columna',
    descripcion: 'Cruz y costillar. De aquí cuelgan el cuello y las dos patas delanteras.',
  },
  {
    nombre: 'cuello',
    padre: 'columna-toracica',
    posicion: [0.34, 0, 0],
    parte: 'cuello',
    descripcion: 'Cuello, de la cruz a la nuca.',
  },
  {
    nombre: 'cabeza',
    padre: 'cuello',
    posicion: [0.32, -0.04, 0],
    parte: 'cabeza',
    descripcion:
      'Cabeza: cráneo, frente y mollera. La giba, los cuernos y las orejas son malla, no huesos.',
  },
  {
    nombre: 'mandibula',
    padre: 'cabeza',
    posicion: [0.22, -0.12, 0],
    parte: 'cabeza',
    descripcion: 'Quijada y hocico. Se abre al mugir.',
  },
  {
    nombre: 'cola-1',
    padre: 'pelvis',
    posicion: [-0.1, 0.1, 0],
    parte: 'cola',
    descripcion: 'Nacimiento de la cola, sobre la grupa.',
  },
  {
    nombre: 'cola-2',
    padre: 'cola-1',
    posicion: [-0.12, -0.3, 0],
    parte: 'cola',
    descripcion: 'Tramo de en medio de la cola.',
  },
  {
    nombre: 'cola-3',
    padre: 'cola-2',
    posicion: [-0.06, -0.32, 0],
    parte: 'cola',
    descripcion: 'Punta de la cola, con el mechón.',
  },
  {
    nombre: 'pata-delantera-izq',
    padre: 'columna-toracica',
    posicion: [0.02, -0.1, 0.21],
    parte: 'pata-delantera',
    descripcion: 'Hombro y brazo de la pata delantera izquierda.',
  },
  {
    nombre: 'codo-delantera-izq',
    padre: 'pata-delantera-izq',
    posicion: [0, -0.5, 0],
    parte: 'pata-delantera',
    descripcion: 'Codo de la pata delantera izquierda.',
  },
  {
    nombre: 'cana-delantera-izq',
    padre: 'codo-delantera-izq',
    posicion: [0, -0.55, 0],
    parte: 'pata-delantera',
    descripcion: 'Caña de la pata delantera izquierda.',
  },
  {
    nombre: 'pezuna-delantera-izq',
    padre: 'cana-delantera-izq',
    posicion: [0.02, -0.3, 0],
    parte: 'pata-delantera',
    descripcion: 'Pezuña delantera izquierda. Es la que pisa el suelo.',
  },
  {
    nombre: 'pata-delantera-der',
    padre: 'columna-toracica',
    posicion: [0.02, -0.1, -0.21],
    parte: 'pata-delantera',
    descripcion: 'Hombro y brazo de la pata delantera derecha.',
  },
  {
    nombre: 'codo-delantera-der',
    padre: 'pata-delantera-der',
    posicion: [0, -0.5, 0],
    parte: 'pata-delantera',
    descripcion: 'Codo de la pata delantera derecha.',
  },
  {
    nombre: 'cana-delantera-der',
    padre: 'codo-delantera-der',
    posicion: [0, -0.55, 0],
    parte: 'pata-delantera',
    descripcion: 'Caña de la pata delantera derecha.',
  },
  {
    nombre: 'pezuna-delantera-der',
    padre: 'cana-delantera-der',
    posicion: [0.02, -0.3, 0],
    parte: 'pata-delantera',
    descripcion: 'Pezuña delantera derecha.',
  },
  {
    nombre: 'pata-trasera-izq',
    padre: 'pelvis',
    posicion: [-0.02, -0.16, 0.2],
    parte: 'pata-trasera',
    descripcion: 'Muslo de la pata trasera izquierda.',
  },
  {
    nombre: 'rodilla-trasera-izq',
    padre: 'pata-trasera-izq',
    posicion: [-0.04, -0.52, 0],
    parte: 'pata-trasera',
    descripcion: 'Corva y rodilla de la pata trasera izquierda.',
  },
  {
    nombre: 'cana-trasera-izq',
    padre: 'rodilla-trasera-izq',
    posicion: [0.04, -0.44, 0],
    parte: 'pata-trasera',
    descripcion: 'Caña de la pata trasera izquierda.',
  },
  {
    nombre: 'pezuna-trasera-izq',
    padre: 'cana-trasera-izq',
    posicion: [0.02, -0.21, 0],
    parte: 'pata-trasera',
    descripcion: 'Pezuña trasera izquierda.',
  },
  {
    nombre: 'pata-trasera-der',
    padre: 'pelvis',
    posicion: [-0.02, -0.16, -0.2],
    parte: 'pata-trasera',
    descripcion: 'Muslo de la pata trasera derecha.',
  },
  {
    nombre: 'rodilla-trasera-der',
    padre: 'pata-trasera-der',
    posicion: [-0.04, -0.52, 0],
    parte: 'pata-trasera',
    descripcion: 'Corva y rodilla de la pata trasera derecha.',
  },
  {
    nombre: 'cana-trasera-der',
    padre: 'rodilla-trasera-der',
    posicion: [0.04, -0.44, 0],
    parte: 'pata-trasera',
    descripcion: 'Caña de la pata trasera derecha.',
  },
  {
    nombre: 'pezuna-trasera-der',
    padre: 'cana-trasera-der',
    posicion: [0.02, -0.21, 0],
    parte: 'pata-trasera',
    descripcion: 'Pezuña trasera derecha.',
  },
] as const

/** Los huesos de la columna, de la grupa a la cruz. */
export const HUESOS_DE_COLUMNA = ['pelvis', 'columna-lumbar', 'columna-toracica'] as const

/** Los huesos de la cola, de la grupa a la punta. */
export const HUESOS_DE_COLA = ['cola-1', 'cola-2', 'cola-3'] as const

/** Las cuatro pezuñas: los huesos que pisan el suelo. */
export const HUESOS_DE_PEZUNA = [
  'pezuna-delantera-izq',
  'pezuna-delantera-der',
  'pezuna-trasera-izq',
  'pezuna-trasera-der',
] as const

/** El hueso del esqueleto con ese nombre. Rompe si no existe: es un dato fijo. */
export function huesoPorNombre(
  nombre: NombreHueso,
  huesos: readonly HuesoBase[] = ESQUELETO_BASE,
): HuesoBase {
  for (const hueso of huesos) {
    if (hueso.nombre === nombre) {
      return hueso
    }
  }
  throw new RangeError(`El esqueleto base no tiene el hueso «${nombre}».`)
}

/** Los hijos directos de un hueso. */
export function hijosDe(
  nombre: NombreHueso,
  huesos: readonly HuesoBase[] = ESQUELETO_BASE,
): readonly HuesoBase[] {
  return huesos.filter((hueso) => hueso.padre === nombre)
}

/**
 * Posición de cada hueso en el espacio de la vaca, en metros.
 *
 * Se suman las posiciones de los padres, así que el resultado es la posición
 * de reposo que usa la malla. Sirve para el taller de R-75 (dónde va cada
 * hueso de la malla que generó la IA) y para las pruebas.
 */
export function posicionesDeReposo(
  huesos: readonly HuesoBase[] = ESQUELETO_BASE,
): ReadonlyMap<NombreHueso, Punto> {
  const posiciones = new Map<NombreHueso, Punto>()
  for (const hueso of huesos) {
    const padre = hueso.padre === null ? undefined : posiciones.get(hueso.padre)
    if (hueso.padre !== null && padre === undefined) {
      throw new RangeError(
        `El hueso «${hueso.nombre}» cuelga de «${hueso.padre}», que todavía no está calculado. ` +
          'El esqueleto tiene que venir ordenado del padre al hijo.',
      )
    }
    const base = padre ?? ([0, 0, 0] as const)
    posiciones.set(hueso.nombre, [
      base[0] + hueso.posicion[0],
      base[1] + hueso.posicion[1],
      base[2] + hueso.posicion[2],
    ])
  }
  return posiciones
}

/**
 * Las mismas posiciones, en unidades de la escena.
 *
 * El movimiento de R-76 mueve huesos y la malla se dibuja a la escala de la
 * escena, así que los dos tienen que usar este factor.
 */
export function posicionesDeEscena(
  huesos: readonly HuesoBase[] = ESQUELETO_BASE,
): ReadonlyMap<NombreHueso, Punto> {
  const escena = new Map<NombreHueso, Punto>()
  for (const [nombre, punto] of posicionesDeReposo(huesos)) {
    escena.set(nombre, [
      punto[0] * FACTOR_DE_ESCALA,
      punto[1] * FACTOR_DE_ESCALA,
      punto[2] * FACTOR_DE_ESCALA,
    ])
  }
  return escena
}

/** Qué está mal en un esqueleto. Lista de problemas vacía = el esqueleto es válido. */
export interface RevisionDeEsqueleto {
  readonly valido: boolean
  readonly problemas: readonly string[]
}

/**
 * Revisa que un esqueleto se pueda usar: nombres completos, una sola raíz,
 * padres que existen y ninguna cadena que se persiga a sí misma.
 *
 * Se corre en las pruebas sobre `ESQUELETO_BASE`; el taller de R-75 puede correr
 * la misma revisión sobre lo que trajo la IA antes de aceptarlo.
 */
export function revisarEsqueleto(
  huesos: readonly HuesoBase[] = ESQUELETO_BASE,
): RevisionDeEsqueleto {
  const problemas: string[] = []
  const vistas = new Set<string>()
  const porNombre = new Map<string, HuesoBase>()

  for (const hueso of huesos) {
    if (vistas.has(hueso.nombre)) {
      problemas.push(`El hueso «${hueso.nombre}» aparece dos veces.`)
    }
    vistas.add(hueso.nombre)
    porNombre.set(hueso.nombre, hueso)
  }

  for (const nombre of NOMBRES_HUESO) {
    if (!vistas.has(nombre)) {
      problemas.push(`Falta el hueso «${nombre}».`)
    }
  }

  const raices = huesos.filter((hueso) => hueso.padre === null)
  if (raices.length !== 1) {
    problemas.push(
      `El esqueleto tiene ${String(raices.length)} huesos sin padre; tiene que tener exactamente uno.`,
    )
  }

  for (const hueso of huesos) {
    if (hueso.padre === null) {
      continue
    }
    if (!vistas.has(hueso.padre)) {
      problemas.push(`El hueso «${hueso.nombre}» cuelga de «${hueso.padre}», que no existe.`)
      continue
    }
    /** Se camina hacia arriba: si se vuelve al mismo hueso hay un ciclo. */
    let actual: string | null = hueso.padre
    let pasos = 0
    while (actual !== null && pasos <= huesos.length) {
      if (actual === hueso.nombre) {
        problemas.push(`El hueso «${hueso.nombre}» cuelga de sí mismo.`)
        break
      }
      actual = porNombre.get(actual)?.padre ?? null
      pasos += 1
    }
  }

  return { valido: problemas.length === 0, problemas }
}
