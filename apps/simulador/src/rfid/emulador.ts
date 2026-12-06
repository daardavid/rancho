import { crearAzar, type GeneradorAzar } from '../azar'
import { leerIdentidadDeRfid, type LecturaDeIdentidad } from '@rancho/captura'
import type { GuionDeAnimal, SesionEmulada } from '../sesion/index'
import { chipDeAnimal, lineaDelChip } from './chip'
import type {
  FallaDeRfid,
  FallasDeRfid,
  FallasDeRfidParciales,
  LecturaDelBaston,
  LineaDeRfid,
  OpcionesDelEmuladorDeRfid,
  RfidEmulado,
} from './tipos'

/**
 * Emulador de un bastón lector de aretes electrónicos (R-62).
 *
 * Toma la sesión de pesaje que armó R-59 —quién subió, con qué arete y a qué
 * hora— y escribe lo que un bastón de manga entregaría: una línea de texto con
 * el número de quince dígitos del arete electrónico y su hora. No hay Bluetooth
 * ni un protocolo propio: el bastón escribe como un teclado, y el lector de
 * `@rancho/captura` lo entiende. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Lo que se prueba con esto es comparar la identidad por RFID contra la
 * identidad por voz de R-60: el mismo animal, leído por dos caminos, con sus
 * fallas de manga. Las fallas son supuestos del laboratorio y se configuran con
 * una tasa de 0 a 1: lectura perdida, lectura doble, lectura del animal vecino
 * y bastón sin batería. Un animal que no trae chip no tiene nada que leer y eso
 * no es una falla del aparato.
 *
 * El bastón lee **antes** de que el animal suba a la báscula, que es como se
 * trabaja en la manga y como el emparejador de R-61 espera la lectura.
 *
 * Mismo escenario, misma semilla y mismas opciones dan la misma lectura, línea
 * por línea. No usa `Math.random()` ni la hora del reloj.
 *
 * Lo que este emulador **no** inventa: la relación entre el número del chip y
 * el arete SINIIGA (`OQ-ID-001` sigue abierta). El chip sale del id del animal
 * y no del arete; este archivo no dice que uno sea el otro.
 */

/** Los valores por omisión del emulador. */
export const EMULADOR_DE_RFID_POR_OMISION = Object.freeze({
  semilla: 1,
  adelantoDeLecturaMs: 800,
  temblorDeLecturaMs: 300,
  repetidaMs: 700,
  conEspacioEntrePaisYNumero: 0.3,
  confianzaDelBaston: 0.95,
})

function resolverFallas(parciales: FallasDeRfidParciales | undefined): FallasDeRfid {
  const tasa = (nombre: keyof FallasDeRfid, valor: number | undefined): number => {
    const resuelto = valor ?? 0
    if (!Number.isFinite(resuelto) || resuelto < 0 || resuelto > 1) {
      throw new RangeError(`La tasa de «${nombre}» va de 0 a 1; recibí ${String(valor)}.`)
    }
    return resuelto
  }

  return {
    lecturaPerdida: tasa('lecturaPerdida', parciales?.lecturaPerdida),
    lecturaDoble: tasa('lecturaDoble', parciales?.lecturaDoble),
    lecturaDelVecino: tasa('lecturaDelVecino', parciales?.lecturaDelVecino),
    bastonSinBateria: tasa('bastonSinBateria', parciales?.bastonSinBateria),
  }
}

function cuantos(tasa: number, total: number): number {
  if (tasa <= 0 || total <= 0) {
    return 0
  }
  return Math.min(total, Math.max(1, Math.round(tasa * total)))
}

function elegir(
  cantidad: number,
  candidatos: readonly number[],
  azar: GeneradorAzar,
): number[] {
  if (cantidad <= 0 || candidatos.length === 0) {
    return []
  }

  const lista = [...candidatos]
  for (let indice = lista.length - 1; indice > 0; indice -= 1) {
    const otro = azar.entero(0, indice)
    const a = lista[indice]
    const b = lista[otro]
    if (a !== undefined && b !== undefined) {
      lista[indice] = b
      lista[otro] = a
    }
  }

  return lista.slice(0, cantidad)
}

function validarEntero(nombre: string, valor: number, minimo: number): number {
  if (!Number.isInteger(valor) || valor < minimo) {
    throw new RangeError(`«${nombre}» tiene que ser un entero mayor o igual a ${minimo}.`)
  }
  return valor
}

function instanteDe(ms: number): string {
  return new Date(ms).toISOString()
}

function instanteValido(texto: string): number {
  const ms = Date.parse(texto)
  if (!Number.isFinite(ms)) {
    throw new RangeError(`«${texto}» no es un instante válido.`)
  }
  return ms
}

/** Un animal que pasó solo por la báscula: es el que el bastón puede leer. */
function paso(animal: GuionDeAnimal): boolean {
  return animal.subioEn !== null && animal.consumidoPor === null
}

/**
 * Arma las lecturas emuladas de un bastón a partir de una sesión de R-59.
 *
 * Cada animal con chip que pasó frente al bastón deja una línea con el número
 * de su arete electrónico y la hora en que se leyó. Un animal sin chip no deja
 * línea y sale como `sin-chip`, que no es una falla del aparato; uno que se fue
 * con otro no pasó y sale como `no-paso`.
 */
export function emularRfid(
  sesion: SesionEmulada,
  opciones: OpcionesDelEmuladorDeRfid = {},
): RfidEmulado {
  const porOmision = EMULADOR_DE_RFID_POR_OMISION
  const semilla = validarEntero('semilla', opciones.semilla ?? porOmision.semilla, 0)
  if (semilla > 0xffff_ffff) {
    throw new RangeError(`La semilla llega hasta ${0xffff_ffff}; recibí ${semilla}.`)
  }

  const adelanto = validarEntero(
    'adelantoDeLecturaMs',
    opciones.adelantoDeLecturaMs ?? porOmision.adelantoDeLecturaMs,
    0,
  )
  const temblor = validarEntero(
    'temblorDeLecturaMs',
    opciones.temblorDeLecturaMs ?? porOmision.temblorDeLecturaMs,
    0,
  )
  const repetida = validarEntero(
    'repetidaMs',
    opciones.repetidaMs ?? porOmision.repetidaMs,
    1,
  )

  const proporcionConEspacio =
    opciones.conEspacioEntrePaisYNumero ?? porOmision.conEspacioEntrePaisYNumero
  if (!Number.isFinite(proporcionConEspacio) || proporcionConEspacio < 0 || proporcionConEspacio > 1) {
    throw new RangeError('«conEspacioEntrePaisYNumero» va de 0 a 1.')
  }

  const confianzaBase = opciones.confianzaDelBaston ?? porOmision.confianzaDelBaston
  if (!Number.isFinite(confianzaBase) || confianzaBase < 0 || confianzaBase > 1) {
    throw new RangeError('«confianzaDelBaston» va de 0 a 1.')
  }

  const fallas = resolverFallas(opciones.fallas)
  const azar = crearAzar(semilla)
  const guionFuente = sesion.guion
  const inicioMs = instanteValido(sesion.inicio)

  const pasaron = guionFuente
    .map((animal, indice) => (paso(animal) ? indice : -1))
    .filter((indice) => indice >= 0)

  const conChip = pasaron.filter((indice) => guionFuente[indice]?.conChip === true)

  /**
   * El bastón sin batería es un suceso de la jornada, no una tasa por animal:
   * si la tasa es mayor que cero, la batería se acaba en algún punto de la
   * manga y ya no revive hasta el final de la sesión. Una pila no se recarga a
   * media manga. Como las demás fallas del laboratorio, una tasa mayor que cero
   * garantiza el apagón, para que la prueba no pase de casualidad. El apagón no
   * cae en el primer animal: así siempre queda al menos una lectura antes, que
   * es lo que hace visible la cola de animales sin leer.
   */
  const candidatosDeApagon = pasaron.length > 1 ? pasaron.slice(1) : pasaron
  const apagon: number | null =
    fallas.bastonSinBateria > 0 && candidatosDeApagon.length > 0
      ? (candidatosDeApagon[azar.entero(0, candidatosDeApagon.length - 1)] ?? null)
      : null

  /** Un animal después del apagón no puede leer: el bastón ya está apagado. */
  const antesDelApagon = (indice: number): boolean => apagon === null || indice < apagon
  const leibles = conChip.filter((indice) => antesDelApagon(indice))

  const disponibles = new Set<number>(leibles)
  const tomar = (cantidad: number): number[] => {
    const elegidos = elegir(cantidad, [...disponibles], azar)
    for (const indice of elegidos) {
      disponibles.delete(indice)
    }
    return elegidos
  }

  const perdidos = new Set(tomar(cuantos(fallas.lecturaPerdida, leibles.length)))
  const dobles = new Set(tomar(cuantos(fallas.lecturaDoble, leibles.length)))
  const delVecino = new Set(tomar(cuantos(fallas.lecturaDelVecino, leibles.length)))

  /**
   * El chip que el bastón lee cuando se confunde de animal: el del siguiente
   * que trae chip y que también pasó. Si el bastón está apagado para ese
   * siguiente, tampoco lo leyó a él, pero el número es el suyo de todos modos:
   * lo que se guarda es el vecino de la manga, no el orden de la lectura.
   */
  const chipDelVecino = (indice: number): string | null => {
    for (let otro = indice + 1; otro < guionFuente.length; otro += 1) {
      const candidato = guionFuente[otro]
      if (candidato !== undefined && candidato.conChip && paso(candidato)) {
        return chipDeAnimal(candidato.animalId)
      }
    }
    for (let otro = indice - 1; otro >= 0; otro -= 1) {
      const candidato = guionFuente[otro]
      if (candidato !== undefined && candidato.conChip && paso(candidato)) {
        return chipDeAnimal(candidato.animalId)
      }
    }
    return null
  }

  const lecturas: LecturaDelBaston[] = []
  const guion: LineaDeRfid[] = []
  let lecturasConEspacio = 0

  const escribir = (chip: string, ms: number): void => {
    const conEspacio = azar.siguiente() < proporcionConEspacio
    if (conEspacio) {
      lecturasConEspacio += 1
    }
    lecturas.push({
      ocurridoEn: instanteDe(ms),
      texto: `${lineaDelChip(chip, conEspacio)}\r\n`,
      confianza: confianzaBase,
    })
  }

  guionFuente.forEach((animal, indice) => {
    const fallasDelAnimal: FallaDeRfid[] = []

    if (animal.subioEn === null || animal.consumidoPor !== null) {
      /** No pasó por la manga: no hubo qué leer. */
      fallasDelAnimal.push('no-paso')
      guion.push({
        animalId: animal.animalId,
        chipDeLaVerdad: animal.conChip ? chipDeAnimal(animal.animalId) : null,
        chipLeido: null,
        leidoEn: null,
        subioEn: animal.subioEn,
        fallas: fallasDelAnimal,
        lecturas: 0,
      })
      return
    }

    const subioEn = animal.subioEn
    const chipDeLaVerdad = animal.conChip ? chipDeAnimal(animal.animalId) : null

    if (chipDeLaVerdad === null) {
      /** La verdad dice que no trae chip: el bastón no tiene nada que leer. */
      fallasDelAnimal.push('sin-chip')
      guion.push({
        animalId: animal.animalId,
        chipDeLaVerdad: null,
        chipLeido: null,
        leidoEn: null,
        subioEn,
        fallas: fallasDelAnimal,
        lecturas: 0,
      })
      return
    }

    if (!antesDelApagon(indice)) {
      fallasDelAnimal.push('baston-sin-bateria')
      guion.push({
        animalId: animal.animalId,
        chipDeLaVerdad,
        chipLeido: null,
        leidoEn: null,
        subioEn,
        fallas: fallasDelAnimal,
        lecturas: 0,
      })
      return
    }

    if (perdidos.has(indice)) {
      fallasDelAnimal.push('lectura-perdida')
      guion.push({
        animalId: animal.animalId,
        chipDeLaVerdad,
        chipLeido: null,
        leidoEn: null,
        subioEn,
        fallas: fallasDelAnimal,
        lecturas: 0,
      })
      return
    }

    /**
     * La lectura cae antes de que el animal suba: el vaquero lo lee en la
     * manga y después el animal pasa a la báscula. Nunca antes del arranque de
     * la sesión.
     */
    const ms = Math.max(inicioMs, instanteValido(subioEn) - adelanto + azar.entero(0, temblor))

    let chipLeido = chipDeLaVerdad

    if (delVecino.has(indice)) {
      const vecino = chipDelVecino(indice)
      if (vecino !== null && vecino !== chipDeLaVerdad) {
        chipLeido = vecino
        fallasDelAnimal.push('lectura-del-vecino')
      }
    }

    escribir(chipLeido, ms)
    let cuantas = 1

    if (dobles.has(indice)) {
      /** El mismo chip otra vez: el animal sigue arriba de la báscula. */
      escribir(chipLeido, ms + repetida)
      fallasDelAnimal.push('lectura-doble')
      cuantas = 2
    }

    guion.push({
      animalId: animal.animalId,
      chipDeLaVerdad,
      chipLeido,
      leidoEn: instanteDe(ms),
      subioEn,
      fallas: fallasDelAnimal,
      lecturas: cuantas,
    })
  })

  /** Las líneas se entregan en el orden en que el bastón las soltó. */
  const ordenadas = [...lecturas].sort((a, b) => {
    const diferencia = instanteValido(a.ocurridoEn) - instanteValido(b.ocurridoEn)
    return diferencia !== 0 ? diferencia : a.texto.localeCompare(b.texto)
  })

  return {
    inicio: sesion.inicio,
    fin: sesion.fin,
    lecturas: ordenadas,
    guion,
    fallas,
    animalesConChip: conChip.length,
    lecturasConEspacio,
  }
}

/**
 * Pasa las líneas del bastón por el lector de `@rancho/captura` y entrega las
 * identidades que salieron.
 *
 * Es el puente que la corrida de campo necesita: el bastón escribe texto y el
 * emparejador de R-61 consume `LecturaDeIdentidad`. Las líneas que el lector
 * rechaza no se convierten en identidad: un arete que no se pudo leer es un
 * hueco, no un animal inventado.
 *
 * La confianza de la lectura es la del bastón, que es lo único que el aparato
 * reporta.
 */
export function identidadesDelBaston(rfid: RfidEmulado): readonly LecturaDeIdentidad[] {
  const identidades: LecturaDeIdentidad[] = []

  for (const lectura of rfid.lecturas) {
    const leida = leerIdentidadDeRfid(lectura.texto, lectura.ocurridoEn, {
      confianzaDelBaston: lectura.confianza,
    })
    if (leida.ok) {
      identidades.push(leida.lectura)
    }
  }

  return identidades
}
