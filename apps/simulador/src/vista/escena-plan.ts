import { estadoEnDia, type Corrida } from './corrida'
import { fraccion, fraccionEntre } from './determinista'
import { posicionEnPotrero, potreroPorId, type Mundo, type Punto } from './mundo'

/**
 * Dónde se ve cada vaca en un día de la corrida (R-51).
 *
 * Es lógica pura, sin `three` ni DOM, para poder probar que la posición sale de
 * la verdad.
 *
 * Qué sale de la verdad y qué no:
 * - El **potrero** de la vaca sale de la verdad (`alta`, `movimiento`). Si la
 *   vaca no está en ninguno, no se dibuja.
 * - Si el animal **pasó por la báscula** ese día sale de la verdad (`pesaje`).
 * - El **metro exacto** dentro del potrero es presentación estable: la verdad
 *   dice el potrero, no la coordenada. Se deriva de un hash del animal y del
 *   potrero, nunca de `Math.random()`. Una parte del hato se dibuja junto al
 *   bebedero de su potrero, también por presentación.
 */

/** Cuántas vacas caben a la vez en la manga; las demás esperan en el corral. */
export const VACAS_EN_MANGA = 12

export interface VacaEnEscena {
  readonly id: string
  readonly indice: number
  readonly potrero: string
  readonly x: number
  readonly z: number
  /** Giro en radianes; estable por animal, para que no se vean todas iguales. */
  readonly giro: number
  /** Talla relativa de 0 a 1, para variar el tamaño de la figura. */
  readonly talla: number
  /** `true` si ese día la vaca pasó por la manga a pesarse. */
  readonly enManga: boolean
  readonly kilos: string | null
}

const COLORES_PELAJE = [
  0x8d5b3d, // bayo
  0x6d4429, // prieto
  0xc79a6b, // colorado claro
  0xa9734b, // castaño
  0x5b4d3f, // oscuro
] as const

/** Color de la vaca: estable por animal, no aleatorio. */
export function colorDeVaca(animalId: string): number {
  const indice = Math.floor(fraccion(`${animalId}:pelo`) * COLORES_PELAJE.length)
  return COLORES_PELAJE[Math.min(COLORES_PELAJE.length - 1, indice)] ?? 0x8d5b3d
}

/**
 * Lugar estable de un animal dentro de su potrero.
 *
 * Una de cada cuatro vacas se dibuja cerca del bebedero de su potrero (para que
 * el bebedero no quede de adorno); las demás se reparten por el potrero con un
 * desvío estable. Todo queda adentro del potrero verdadero del animal.
 */
export function lugarDeVaca(mundo: Mundo, potreroId: string, animalId: string): Punto {
  const potrero = potreroPorId(mundo, potreroId)
  if (potrero === undefined) {
    return posicionEnPotrero(mundo, potreroId, animalId)
  }

  if (fraccion(`${animalId}:bebedero`) < 0.24) {
    const angulo = fraccionEntre(`${animalId}:angulo`, 0, Math.PI * 2)
    const radio = Math.min(potrero.rect.ancho, potrero.rect.largo) * 0.12
    return {
      x: potrero.bebedero.x + Math.cos(angulo) * radio,
      z: potrero.bebedero.z + Math.sin(angulo) * radio,
    }
  }

  const base = posicionEnPotrero(mundo, potreroId, animalId)
  const amplitud = Math.min(potrero.rect.ancho, potrero.rect.largo) * 0.18
  return {
    x: base.x + fraccionEntre(`${animalId}:desvio-x`, -amplitud, amplitud),
    z: base.z + fraccionEntre(`${animalId}:desvio-z`, -amplitud, amplitud),
  }
}

/**
 * Lugar de espera en el corral y lugar dentro de la manga.
 *
 * Las vacas que ese día se pesan esperan en el corral y las primeras pasan por
 * la manga. Es la fila de trabajo, no un hecho del rancho: la verdad solo dice
 * que se pesaron ese día.
 */
function lugarEnManga(mundo: Mundo, posicion: number): Punto {
  const filas = 3
  const columnas = Math.ceil(VACAS_EN_MANGA / filas)
  const fila = Math.floor(posicion / columnas)
  const columna = posicion % columnas
  const ancho = mundo.manga.ancho * 0.7
  const largo = mundo.manga.largo * 0.7
  return {
    x: mundo.manga.x - ancho / 2 + (columna + 0.5) * (ancho / columnas),
    z: mundo.manga.z - largo / 2 + (fila + 0.5) * (largo / filas),
  }
}

/** Lugar de espera dentro del corral, para las que no caben en la manga. */
function lugarEnCorral(mundo: Mundo, posicion: number): Punto {
  const columnas = Math.max(1, Math.ceil(Math.sqrt(posicion + 1)))
  const fila = Math.floor(posicion / columnas)
  const columna = posicion % columnas
  const ancho = mundo.corral.ancho * 0.8
  const largo = mundo.corral.largo * 0.8
  const pasoX = ancho / Math.max(1, columnas)
  const pasoZ = largo / Math.max(1, columnas)
  return {
    x: mundo.corral.x - ancho / 2 + (columna + 0.5) * pasoX,
    z: mundo.corral.z - largo / 2 + (fila + 0.5) * pasoZ,
  }
}

/**
 * Las vacas presentes en un día de la corrida, listas para dibujarse.
 *
 * Devuelve solo las que ya aparecieron y no han salido. Una vaca vendida,
 * muerta o faltante deja de dibujarse el día en que la verdad lo dice.
 */
export function vacasEnDia(corrida: Corrida, mundo: Mundo, dia: number): readonly VacaEnEscena[] {
  const vacas: VacaEnEscena[] = []
  const pesadasHoy: string[] = []

  for (const id of corrida.orden) {
    const resumen = corrida.animales.get(id)
    if (resumen === undefined) {
      continue
    }
    const estado = estadoEnDia(resumen, dia)
    if (!estado.presente || estado.potrero === null) {
      continue
    }
    if (estado.diaUltimoPesaje === dia) {
      pesadasHoy.push(id)
    }
    const lugar = lugarDeVaca(mundo, estado.potrero, id)
    vacas.push({
      id,
      indice: vacas.length,
      potrero: estado.potrero,
      x: lugar.x,
      z: lugar.z,
      giro: fraccionEntre(`${id}:giro`, -Math.PI, Math.PI),
      talla: fraccion(`${id}:talla`),
      enManga: false,
      kilos: estado.kilos,
    })
  }

  // Las que se pesaron hoy van a la manga; el resto se queda en su potrero. Si
  // son más que el espacio de la manga, esperan en el corral.
  if (pesadasHoy.length > 0) {
    const indicePorId = new Map<string, number>()
    for (let i = 0; i < vacas.length; i += 1) {
      const vaca = vacas[i]
      if (vaca !== undefined) {
        indicePorId.set(vaca.id, i)
      }
    }
    for (let i = 0; i < pesadasHoy.length; i += 1) {
      const id = pesadasHoy[i]
      if (id === undefined) {
        continue
      }
      const indiceEnLista = indicePorId.get(id)
      if (indiceEnLista === undefined) {
        continue
      }
      const vaca = vacas[indiceEnLista]
      if (vaca === undefined) {
        continue
      }
      const lugar =
        i < VACAS_EN_MANGA ? lugarEnManga(mundo, i) : lugarEnCorral(mundo, i - VACAS_EN_MANGA)
      vacas[indiceEnLista] = { ...vaca, x: lugar.x, z: lugar.z, enManga: true }
    }
  }

  return vacas
}

/**
 * Cuánto se mueve una vaca entre el día dibujado y el siguiente.
 *
 * Sirve para animar sin que las vacas "salten" de un potrero a otro: el
 * renderizador interpola entre `vacasEnDia(dia)` y este mapa. Una vaca que ya
 * no está el día siguiente no aparece aquí y se desvanece.
 */
export function destinosDeDia(
  corrida: Corrida,
  mundo: Mundo,
  dia: number,
): ReadonlyMap<string, Punto> {
  const destinos = new Map<string, Punto>()
  if (dia >= corrida.dias) {
    return destinos
  }
  for (const vaca of vacasEnDia(corrida, mundo, dia + 1)) {
    destinos.set(vaca.id, { x: vaca.x, z: vaca.z })
  }
  return destinos
}

/** Una vaca ya colocada para el cuadro, con el avance del día aplicado. */
export interface VacaDibujada {
  readonly id: string
  readonly indice: number
  readonly potrero: string
  /** Posición del cuadro; el cache la mueve en su lugar, sin crear objetos. */
  x: number
  z: number
  readonly giro: number
  readonly talla: number
  readonly enManga: boolean
  readonly kilos: string | null
  /** 0 = apenas apareció; sirve para desvanecer la que se va. */
  readonly opacidad: number
}

/**
 * Las vacas del cuadro, interpoladas entre hoy y mañana.
 *
 * `paso` es la fracción del día que ya pasó (0 a 1). Así la vaca camina de un
 * potrero al siguiente en lugar de teletransportarse. El estado que se muestra
 * (peso, manga) es el del día que corre el reloj, no el de mañana.
 */
export function vacasDelCuadro(
  corrida: Corrida,
  mundo: Mundo,
  dia: number,
  paso: number,
): readonly VacaDibujada[] {
  const hoy = vacasEnDia(corrida, mundo, dia)
  const avance = Math.min(1, Math.max(0, paso))
  if (avance === 0 || dia >= corrida.dias) {
    return hoy.map((vaca) => ({ ...vaca, opacidad: 1 }))
  }
  const destinos = destinosDeDia(corrida, mundo, dia)
  return hoy.map((vaca) => {
    const destino = destinos.get(vaca.id)
    if (destino === undefined) {
      return { ...vaca, opacidad: 1 }
    }
    return {
      ...vaca,
      x: vaca.x + (destino.x - vaca.x) * avance,
      z: vaca.z + (destino.z - vaca.z) * avance,
      opacidad: 1,
    }
  })
}

/**
 * Cuadro con memoria de un día.
 *
 * Con 1,000 vacas, recalcular el estado de cada una en cada cuadro es tirar
 * trabajo: el día entero solo cambia cuando el reloj cruza de día, y entre
 * cuadros lo único que cambia es el avance. Aquí se guarda lo del día dibujado y
 * sus destinos, y los objetos se reutilizan moviendo solo `x` y `z`.
 */
export interface CacheCuadro {
  cuadro(dia: number, paso: number): readonly VacaDibujada[]
}

export function crearCacheCuadro(corrida: Corrida, mundo: Mundo): CacheCuadro {
  let diaEnCache = -1
  let hoy: readonly VacaEnEscena[] = []
  let destinos: ReadonlyMap<string, Punto> = new Map()
  const filas: VacaDibujada[] = []
  const reutilizables: VacaDibujada[] = []

  const cargar = (dia: number): void => {
    if (dia === diaEnCache) {
      return
    }
    diaEnCache = dia
    hoy = vacasEnDia(corrida, mundo, dia)
    destinos = dia >= corrida.dias ? new Map() : destinosDeDia(corrida, mundo, dia)
    filas.length = 0
    for (let i = 0; i < hoy.length; i += 1) {
      const vaca = hoy[i]
      if (vaca === undefined) {
        continue
      }
      const fila = reutilizables[i]
      if (fila === undefined) {
        const nueva: VacaDibujada = { ...vaca, opacidad: 1 }
        reutilizables[i] = nueva
        filas.push(nueva)
      } else {
        Object.assign(fila, vaca)
        filas.push(fila)
      }
    }
  }

  return {
    cuadro(dia, paso) {
      cargar(dia)
      const avance = Math.min(1, Math.max(0, paso))
      for (let i = 0; i < filas.length; i += 1) {
        const fila = filas[i]
        const vaca = hoy[i]
        if (fila === undefined || vaca === undefined) {
          continue
        }
        if (avance === 0) {
          fila.x = vaca.x
          fila.z = vaca.z
          continue
        }
        const destino = destinos.get(vaca.id)
        fila.x = destino === undefined ? vaca.x : vaca.x + (destino.x - vaca.x) * avance
        fila.z = destino === undefined ? vaca.z : vaca.z + (destino.z - vaca.z) * avance
      }
      return filas
    },
  }
}

/** El número que se lee en el indicador de la báscula. */
export function textoBascula(ultimo: { readonly kilos: string } | null): string {
  if (ultimo === null) {
    return '—'
  }
  return `${Number(ultimo.kilos).toFixed(1)} kg`
}

