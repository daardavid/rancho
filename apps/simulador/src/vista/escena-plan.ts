import { estadoEnDia, type Corrida } from './corrida.ts'
import { fraccion, fraccionEntre } from './determinista.ts'
import { posicionEnPotrero, potreroPorId, type Mundo, type Punto } from './mundo.ts'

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
 *   dice el potrero, no la coordenada. Las vacas se reparten en una cuadrícula
 *   que llena el potrero, con un desvío estable por animal, nunca con
 *   `Math.random()`. Así 1,000 cabezas no se ven como un montón.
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
 * Lugar estable de cada animal dentro de su potrero.
 *
 * Se reparten en una cuadrícula que llena el potrero: con 1,000 cabezas en
 * pocos corrales, tirar posiciones al azar amontona unas vacas y deja huecos.
 * La cuadrícula se ajusta al ancho y largo del potrero y cada vaca lleva un
 * desvío chico derivado de su id para que no se vea como tablero de ajedrez.
 * La verdad dice el potrero; el acomodo exacto es presentación estable.
 */
export function lugaresEnPotrero(
  mundo: Mundo,
  potreroId: string,
  ids: readonly string[],
): ReadonlyMap<string, Punto> {
  const lugares = new Map<string, Punto>()
  if (ids.length === 0) {
    return lugares
  }

  const potrero = potreroPorId(mundo, potreroId)
  if (potrero === undefined) {
    for (const id of ids) {
      lugares.set(id, posicionEnPotrero(mundo, potreroId, id))
    }
    return lugares
  }

  const margen = 0.1
  const ancho = Math.max(0.001, potrero.rect.ancho * (1 - 2 * margen))
  const largo = Math.max(0.001, potrero.rect.largo * (1 - 2 * margen))
  const columnas = Math.max(1, Math.ceil(Math.sqrt(ids.length * (ancho / largo))))
  const filas = Math.max(1, Math.ceil(ids.length / columnas))
  const pasoX = ancho / columnas
  const pasoZ = largo / filas

  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i]
    if (id === undefined) {
      continue
    }
    const columna = i % columnas
    const fila = Math.floor(i / columnas)
    lugares.set(id, {
      x:
        potrero.rect.x -
        ancho / 2 +
        (columna + 0.5) * pasoX +
        fraccionEntre(`${potreroId}:${id}:desvio-x`, -0.3, 0.3) * pasoX,
      z:
        potrero.rect.z -
        largo / 2 +
        (fila + 0.5) * pasoZ +
        fraccionEntre(`${potreroId}:${id}:desvio-z`, -0.3, 0.3) * pasoZ,
    })
  }
  return lugares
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

/**
 * Lugares de espera dentro del corral, para las que no caben en la manga.
 *
 * Se reparten en una cuadrícula que usa todo el corral. Antes cada vaca elegía
 * su renglón con su propia posición y, con cientos esperando, las últimas se
 * salían del corral y se encimaban.
 */
function lugaresEnCorral(mundo: Mundo, cantidad: number): readonly Punto[] {
  if (cantidad <= 0) {
    return []
  }
  const ancho = mundo.corral.ancho * 0.8
  const largo = mundo.corral.largo * 0.8
  const columnas = Math.max(1, Math.ceil(Math.sqrt(cantidad * (ancho / largo))))
  const filas = Math.max(1, Math.ceil(cantidad / columnas))
  const pasoX = ancho / columnas
  const pasoZ = largo / filas

  const puntos: Punto[] = []
  for (let i = 0; i < cantidad; i += 1) {
    const columna = i % columnas
    const fila = Math.floor(i / columnas)
    puntos.push({
      x: mundo.corral.x - ancho / 2 + (columna + 0.5) * pasoX,
      z: mundo.corral.z - largo / 2 + (fila + 0.5) * pasoZ,
    })
  }
  return puntos
}

/**
 * Las vacas presentes en un día de la corrida, listas para dibujarse.
 *
 * Devuelve solo las que ya aparecieron y no han salido. Una vaca vendida,
 * muerta o faltante deja de dibujarse el día en que la verdad lo dice.
 */
export function vacasEnDia(corrida: Corrida, mundo: Mundo, dia: number): readonly VacaEnEscena[] {
  const presentes: { id: string; estado: ReturnType<typeof estadoEnDia> }[] = []
  const porPotrero = new Map<string, string[]>()

  for (const id of corrida.orden) {
    const resumen = corrida.animales.get(id)
    if (resumen === undefined) {
      continue
    }
    const estado = estadoEnDia(resumen, dia)
    if (!estado.presente || estado.potrero === null) {
      continue
    }
    presentes.push({ id, estado })
    const idsDelPotrero = porPotrero.get(estado.potrero) ?? []
    idsDelPotrero.push(id)
    porPotrero.set(estado.potrero, idsDelPotrero)
  }

  // Primero se decide el lugar de todos los que comparten potrero, para que la
  // cuadrícula conozca cuántas vacas hay; después se arma la lista en el orden
  // estable de la corrida.
  const lugares = new Map<string, Punto>()
  for (const [potreroId, ids] of porPotrero) {
    for (const [id, punto] of lugaresEnPotrero(mundo, potreroId, ids)) {
      lugares.set(id, punto)
    }
  }

  const vacas: VacaEnEscena[] = []
  const pesadasHoy: string[] = []
  for (const { id, estado } of presentes) {
    if (estado.diaUltimoPesaje === dia) {
      pesadasHoy.push(id)
    }
    const lugar =
      lugares.get(id) ?? posicionEnPotrero(mundo, estado.potrero ?? 'sin-potrero', id)
    vacas.push({
      id,
      indice: vacas.length,
      potrero: estado.potrero ?? 'sin-potrero',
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

    const esperando = Math.max(0, pesadasHoy.length - VACAS_EN_MANGA)
    const lugaresDeEspera = lugaresEnCorral(mundo, esperando)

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
        i < VACAS_EN_MANGA
          ? lugarEnManga(mundo, i)
          : lugaresDeEspera[i - VACAS_EN_MANGA]
      if (lugar === undefined) {
        continue
      }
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

