import { crearAzar, elegirPonderado } from '../azar'
import {
  INTRINSECAS,
  amplitudDeTemblor,
  estiramientoDeOscilacion,
  factorDeTemperamento,
  temperamentoValido,
  type Temperamento,
} from '../motor/temperamento'
import { generarPantalla } from '../pantalla/generador'
import type { EstiloDePantalla, FallasParciales } from '../pantalla/tipos'
import type {
  CuadroEmulado,
  FaseDeBascula,
  FallasDeSesion,
  FallasDeSesionParciales,
  GuionDeAnimal,
  LineaDeTiempoEmulada,
  MarcaDeSesion,
  OpcionesDelEmuladorDeSesion,
  PesajeDeLaVerdad,
  SesionEmulada,
  TipoDeFallaDeSesion,
} from './tipos'

/**
 * Emulador de una sesión de pesaje por video (R-59).
 *
 * Toma los pesajes de la verdad —un animal, su arete y sus kilos— y arma la
 * línea de tiempo de la báscula: sube, oscila, se asienta, baja. Después genera
 * cada cuadro con el emulador de pantalla de R-57. Ver INC-013 y
 * [ADR-021](../../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Las fallas son las del laboratorio: lodo que tapa algunos cuadros, dos
 * animales que suben juntos, una báscula que no vuelve a cero y un animal que
 * nunca se asienta. La verdad de la sesión —quién subió, cuándo y con qué
 * kilos— se guarda en el guion, para comparar contra lo que detecta R-59.
 *
 * `emularSesion` devuelve los cuadros con su foto. `emularLineaDeTiempo` recorre
 * la misma línea de tiempo y devuelve solo lo que muestra el indicador en cada
 * instante, sin dibujar ninguna foto: es lo que usa la vista de la jornada
 * (R-68) para dibujar un día de trabajo sin generar miles de imágenes.
 *
 * Mismo escenario, misma semilla y mismas opciones dan la misma sesión, cuadro
 * por cuadro. No usa `Math.random()` ni la hora del reloj.
 */

/** Instante de arranque por omisión: un día sintético, no el reloj. */
export const INICIO_POR_OMISION = '2026-05-01T16:00:00.000Z'

/** Los valores por omisión del emulador. */
export const EMULADOR_DE_SESION_POR_OMISION = Object.freeze({
  semilla: 1,
  intervaloDeCuadroMs: 500,
  esperaInicialMs: 1000,
  esperaEntreAnimalesMs: 1000,
  subidaMs: 1200,
  oscilacionMs: 1400,
  estableMs: 3200,
  bajadaMs: 1000,
  residualKilos: 20,
})

type Tramo = {
  readonly desdeMs: number
  readonly hastaMs: number
  readonly fase: FaseDeBascula
  readonly valor: (t: number, indice: number) => number
}

/** Las opciones ya validadas y completas: la línea de tiempo se arma una vez. */
type OpcionesResueltas = {
  readonly semilla: number
  readonly intervalo: number
  readonly subida: number
  readonly oscilacion: number
  readonly estable: number
  readonly inicioMs: number
  readonly estilo: EstiloDePantalla
  readonly ancho: number
  readonly alto: number
  readonly fallasDePantalla: FallasParciales
  readonly fallas: FallasDeSesion
}

/** La línea de tiempo armada, sin fotos: tramos, guion y cuadros tapados. */
type LineaArmada = {
  readonly opciones: OpcionesResueltas
  readonly tramos: readonly Tramo[]
  readonly guion: readonly GuionDeAnimal[]
  readonly fallas: FallasDeSesion
  readonly inicioMs: number
  readonly finMs: number
  readonly lodoPorIndice: ReadonlySet<number>
}

function instanteDe(ms: number): string {
  return new Date(ms).toISOString()
}

function gramosDeKilos(texto: string): number {
  const partes = /^(\d+)\.(\d{3})$/.exec(texto)
  if (partes === null) {
    throw new RangeError(`«${texto}» no es un peso en kilos con tres decimales.`)
  }
  const enteros = Number(partes[1])
  const decimales = Number(partes[2])
  const gramos = enteros * 1000 + decimales
  if (!Number.isSafeInteger(gramos)) {
    throw new RangeError(`«${texto}» no cabe en un peso de la sesión.`)
  }
  return gramos
}

/**
 * El texto que muestra un indicador de seis posiciones para un peso en gramos.
 *
 * Con hasta tres decimales si caben; si el número es grande, se recortan los
 * decimales para que quepa en la pantalla. Un peso de la verdad por debajo de
 * 1000 kg conserva sus tres decimales.
 */
function textoDeGramos(gramos: number): string {
  const valor = Math.max(0, Math.round(gramos))
  const enteros = Math.trunc(valor / 1000)
  const digitosEnteros = String(enteros).length
  const decimales = Math.max(0, Math.min(3, 6 - digitosEnteros))

  if (decimales === 0) {
    return String(enteros)
  }

  const factor = 10 ** (3 - decimales)
  const redondeado = Math.round(valor / factor) * factor
  const parteEntera = Math.trunc(redondeado / 1000)
  const resto = redondeado % 1000
  const texto = String(resto)
    .padStart(3, '0')
    .slice(0, decimales)
    .replace(/0+$/, '')

  return texto.length === 0 ? `${parteEntera}.0` : `${parteEntera}.${texto}`
}

/** Un temblor determinista que alterna de signo: dos cuadros seguidos nunca son iguales. */
function temblor(indice: number, amplitudGramos: number): number {
  const signo = indice % 2 === 0 ? 1 : -1
  const magnitud = amplitudGramos * (0.6 + (0.4 * ((indice * 7) % 5)) / 4)
  return Math.round(signo * magnitud)
}

function resolverFallas(parciales: FallasDeSesionParciales | undefined): FallasDeSesion {
  const tasa = (nombre: keyof FallasDeSesion, valor: number | undefined): number => {
    const resuelto = valor ?? 0
    if (!Number.isFinite(resuelto) || resuelto < 0 || resuelto > 1) {
      throw new RangeError(`La tasa de «${nombre}» va de 0 a 1; recibí ${String(valor)}.`)
    }
    return resuelto
  }

  return {
    lodo: tasa('lodo', parciales?.lodo),
    dosAnimales: tasa('dosAnimales', parciales?.dosAnimales),
    noRegresaACero: tasa('noRegresaACero', parciales?.noRegresaACero),
    sinAsentar: tasa('sinAsentar', parciales?.sinAsentar),
    seRegresa: tasa('seRegresa', parciales?.seRegresa),
  }
}

function cuantos(tasa: number, total: number): number {
  if (tasa <= 0 || total <= 0) {
    return 0
  }
  return Math.min(total, Math.max(1, Math.round(tasa * total)))
}

function validarEntero(nombre: string, valor: number, minimo: number): number {
  if (!Number.isInteger(valor) || valor < minimo) {
    throw new RangeError(`«${nombre}» tiene que ser un entero mayor o igual a ${minimo}.`)
  }
  return valor
}

/** Valida y completa las opciones una sola vez; la línea de tiempo las reusa. */
function resolverOpciones(opciones: OpcionesDelEmuladorDeSesion): OpcionesResueltas & {
  readonly esperaInicial: number
  readonly esperaEntre: number
  readonly bajada: number
  readonly residual: number
} {
  const porOmision = EMULADOR_DE_SESION_POR_OMISION
  const semilla = validarEntero('semilla', opciones.semilla ?? porOmision.semilla, 0)
  if (semilla > 0xffff_ffff) {
    throw new RangeError(`La semilla llega hasta ${0xffff_ffff}; recibí ${semilla}.`)
  }

  const intervalo = validarEntero(
    'intervaloDeCuadroMs',
    opciones.intervaloDeCuadroMs ?? porOmision.intervaloDeCuadroMs,
    1,
  )
  const esperaInicial = validarEntero(
    'esperaInicialMs',
    opciones.esperaInicialMs ?? porOmision.esperaInicialMs,
    0,
  )
  const esperaEntre = validarEntero(
    'esperaEntreAnimalesMs',
    opciones.esperaEntreAnimalesMs ?? porOmision.esperaEntreAnimalesMs,
    0,
  )
  const subida = validarEntero('subidaMs', opciones.subidaMs ?? porOmision.subidaMs, 1)
  const oscilacion = validarEntero(
    'oscilacionMs',
    opciones.oscilacionMs ?? porOmision.oscilacionMs,
    1,
  )
  const estable = validarEntero('estableMs', opciones.estableMs ?? porOmision.estableMs, 1)
  const bajada = validarEntero('bajadaMs', opciones.bajadaMs ?? porOmision.bajadaMs, 1)
  /** El residuo se pide en kilos, pero la línea de tiempo trabaja en gramos. */
  const residual =
    validarEntero('residualKilos', opciones.residualKilos ?? porOmision.residualKilos, 0) * 1000
  const inicioTexto = opciones.inicio ?? INICIO_POR_OMISION
  const inicioMs = Date.parse(inicioTexto)
  if (!Number.isFinite(inicioMs)) {
    throw new RangeError(`«${inicioTexto}» no es un instante válido.`)
  }

  return {
    semilla,
    intervalo,
    esperaInicial,
    esperaEntre,
    subida,
    oscilacion,
    estable,
    bajada,
    residual,
    inicioMs,
    estilo: opciones.estilo ?? 'led',
    ancho: validarEntero('ancho', opciones.ancho ?? 900, 64),
    alto: validarEntero('alto', opciones.alto ?? 380, 64),
    fallasDePantalla: opciones.fallasDePantalla ?? {},
    fallas: resolverFallas(opciones.fallas),
  }
}

/**
 * Arma la línea de tiempo de la báscula: los tramos de cada animal, su guion y
 * qué cuadros tapa el lodo. Los pesajes tienen que venir en el orden en que
 * pasaron; el emulador no reordena ni inventa animales.
 */
function armarLineaDeTiempo(
  pesajes: readonly PesajeDeLaVerdad[],
  opciones: OpcionesDelEmuladorDeSesion,
): LineaArmada {
  const resuelto = resolverOpciones(opciones)
  const { semilla, subida, oscilacion, estable, bajada, inicioMs, esperaInicial, esperaEntre } =
    resuelto
  const fallas = resuelto.fallas
  const azar = crearAzar(semilla)
  const total = pesajes.length

  const disponibles = new Set<number>(Array.from({ length: total }, (_, indice) => indice))
  const dosAnimales = new Set<number>()
  const consumidos = new Set<number>()
  const sinAsentar = new Set<number>()
  const noRegresa = new Set<number>()
  const lodo = new Set<number>()
  const seRegresa = new Set<number>()

  /** El temperamento de un pesaje; sin él, el animal es tranquilo (1). */
  const temperamentoDe = (indice: number): Temperamento =>
    temperamentoValido(pesajes[indice]?.temperamento)

  /**
   * La probabilidad de una falla para un animal, según su temperamento (R-78).
   *
   * Se juntan dos cosas. Primero la tasa del nivel, que es la de un animal
   * tranquilo (temperamento 1) y que se acumula con `1 - (1 - tasa)^factor`:
   * deja el cero en cero y el uno en uno y crece más rápido con los
   * temperamentos altos. Después el efecto propio del temperamento —una vaca
   * brava que no se asienta, que se regresa, que tapa el arete con la cabeza—,
   * que existe aunque la manga del día esté impecable.
   *
   * Esa segunda parte es la que hace que un hato bravo pierda pesos con la
   * manga en cero, y es un supuesto del laboratorio como todo lo demás.
   */
  const probabilidad = (
    tasa: number,
    indice: number,
    efectoPropio: (temperamento: Temperamento) => number,
  ): number => {
    const temperamento = temperamentoDe(indice)
    const delNivel =
      tasa <= 0 ? 0 : tasa >= 1 ? 1 : 1 - (1 - tasa) ** factorDeTemperamento(temperamento)
    const propio = efectoPropio(temperamento)
    return 1 - (1 - delNivel) * (1 - propio)
  }

  /** La tasa media del grupo: la que decide cuántas fallas hay en el día. */
  const tasaMedia = (
    tasa: number,
    candidatos: readonly number[],
    efectoPropio: (temperamento: Temperamento) => number,
  ): number => {
    if (candidatos.length === 0) {
      return 0
    }
    let suma = 0
    for (const indice of candidatos) {
      suma += probabilidad(tasa, indice, efectoPropio)
    }
    return suma / candidatos.length
  }

  /**
   * Elige a quién le toca la falla, con más peso para los animales bravos.
   *
   * El número de fallas del día sale de la tasa media de los candidatos y del
   * denominador que se pasa —el total del día, como lo hacía R-64—; aquí solo
   * se decide a quién. Es lo que hace visible la diferencia: en una manga el
   * que se mueve, tapa la cámara y se regresa es el bravo, no el tranquilo. Con
   * todos los temperamentos en 1 el resultado es el mismo de antes de R-78.
   */
  const elegirConTemperamento = (
    tasa: number,
    candidatos: readonly number[],
    denominador: number,
    efectoPropio: (temperamento: Temperamento) => number,
  ): Set<number> => {
    const cantidad = cuantos(tasaMedia(tasa, candidatos, efectoPropio), denominador)
    return elegirPonderado(
      cantidad,
      candidatos,
      (indice) => probabilidad(tasa, indice, efectoPropio),
      azar,
    )
  }

  /**
   * El animal que se regresa de la manga (R-78). Se elige antes que las demás
   * fallas porque un animal que no subió no puede ser el que se asienta mal, el
   * que deja residuo ni el que tapa la cámara: no hay nada suyo que medir.
   *
   * Se calcula sobre todos los animales del día, con el temperamento de cada
   * uno. Su pesaje queda en hueco, que no es una baja.
   */
  for (const indice of elegirConTemperamento(
    fallas.seRegresa,
    [...disponibles],
    total,
    (curva) => INTRINSECAS.seRegresa[curva],
  )) {
    seRegresa.add(indice)
    disponibles.delete(indice)
  }

  /** Dos animales necesitan un siguiente que se pueda llevar la báscula. */
  const candidatosDos = [...disponibles].filter(
    (indice) => indice + 1 < total && disponibles.has(indice + 1),
  )
  const seleccionDos = [
    ...elegirConTemperamento(
      fallas.dosAnimales,
      candidatosDos,
      total,
      (curva) => INTRINSECAS.dosAnimales[curva],
    ),
  ].sort((a, b) => a - b)
  for (const indice of seleccionDos) {
    if (
      dosAnimales.has(indice) ||
      consumidos.has(indice) ||
      dosAnimales.has(indice + 1) ||
      consumidos.has(indice + 1)
    ) {
      continue
    }
    dosAnimales.add(indice)
    consumidos.add(indice + 1)
    disponibles.delete(indice)
    disponibles.delete(indice + 1)
  }

  for (const indice of elegirConTemperamento(
    fallas.sinAsentar,
    [...disponibles],
    total,
    (curva) => INTRINSECAS.sinAsentar[curva],
  )) {
    sinAsentar.add(indice)
    disponibles.delete(indice)
  }

  const candidatosNoRegresa = [...disponibles].filter((indice) => indice + 1 < total)
  for (const indice of elegirConTemperamento(
    fallas.noRegresaACero,
    candidatosNoRegresa,
    total,
    (curva) => INTRINSECAS.noRegresaACero[curva],
  )) {
    noRegresa.add(indice)
    disponibles.delete(indice)
  }

  for (const indice of elegirConTemperamento(
    fallas.lodo,
    [...disponibles],
    total,
    (curva) => INTRINSECAS.lodo[curva],
  )) {
    lodo.add(indice)
    disponibles.delete(indice)
  }

  const tramos: Tramo[] = []
  const guion: GuionDeAnimal[] = []
  let t = inicioMs
  let residualActual = 0
  let indice = 0

  const agregar = (
    fase: FaseDeBascula,
    duracionMs: number,
    valor: (momento: number, indice: number) => number,
  ): { readonly desdeMs: number; readonly hastaMs: number } => {
    const desdeMs = t
    const hastaMs = t + duracionMs
    tramos.push({ desdeMs, hastaMs, fase, valor })
    t = hastaMs
    return { desdeMs, hastaMs }
  }

  agregar('cero', esperaInicial, () => 0)

  const agregarBajada = (
    desdeGramos: number,
    hastaGramos: number,
  ): { readonly desdeMs: number; readonly hastaMs: number } => {
    const desdeMs = t
    return agregar('bajada', bajada, (momento, cuadro) => {
      const progreso = Math.min(1, Math.max(0, (momento - desdeMs) / bajada))
      const valor = desdeGramos + (hastaGramos - desdeGramos) * progreso
      return Math.max(0, Math.round(valor) + temblor(cuadro, 1500))
    })
  }

  while (indice < total) {
    const pesaje = pesajes[indice]
    if (pesaje === undefined) {
      break
    }

    if (consumidos.has(indice)) {
      /** No debería llegar aquí: el animal que se fue con otro se agrega en su pareja. */
      guion.push({
        animalId: pesaje.animalId,
        arete: pesaje.arete,
        kilos: pesaje.kilos,
        kilosMostrados: null,
        subioEn: null,
        seAsentoEn: null,
        bajoEn: null,
        fallas: ['dos-animales'],
        consumidoPor: null,
        conChip: pesaje.conChip === true,
        temperamento: temperamentoDe(indice),
        tiempoExtraPorTemperamentoMs: 0,
      })
      indice += 1
      continue
    }

    /**
     * El animal se regresó de la manga (R-78): nunca sube a la báscula. No se
     * le arma ningún tramo ni se le inventa un peso mostrado; su guion lo deja
     * sin subida, como un animal que no pasó, y el emparejador lo cuenta como
     * hueco de pesaje, no como baja.
     */
    if (seRegresa.has(indice)) {
      guion.push({
        animalId: pesaje.animalId,
        arete: pesaje.arete,
        kilos: pesaje.kilos,
        kilosMostrados: null,
        subioEn: null,
        seAsentoEn: null,
        bajoEn: null,
        fallas: ['se-regreso'],
        consumidoPor: null,
        conChip: pesaje.conChip === true,
        temperamento: temperamentoDe(indice),
        tiempoExtraPorTemperamentoMs: 0,
      })
      indice += 1
      continue
    }

    const temperamento = temperamentoDe(indice)
    const base = residualActual
    const gramos = gramosDeKilos(pesaje.kilos)
    const mostrado = base + gramos
    const esDosAnimales = dosAnimales.has(indice)
    const esSinAsentar = sinAsentar.has(indice)
    const dejaResidual = noRegresa.has(indice)
    const fallasDelAnimal: TipoDeFallaDeSesion[] = []

    /**
     * El temperamento no cambia el peso de la verdad: cambia lo que cuesta
     * fijarlo. Un animal bravo oscila más tiempo y con más amplitud, y cuando
     * ya no se asienta, su episodio dura todavía más. El tiempo extra que se
     * mide aquí es la diferencia contra lo que habría tardado un animal
     * tranquilo con el mismo compás.
     */
    const oscilacionDelAnimal = Math.round(oscilacion * estiramientoDeOscilacion(temperamento))
    const amplitudDelAnimal = amplitudDeTemblor(temperamento)
    const tiempoExtraPorTemperamentoMs = Math.max(
      0,
      oscilacionDelAnimal - oscilacion,
    )

    if (base > 0) {
      fallasDelAnimal.push('no-regresa-a-cero')
    }
    if (lodo.has(indice)) {
      fallasDelAnimal.push('lodo')
    }
    if (esDosAnimales) {
      fallasDelAnimal.push('dos-animales')
    }
    if (esSinAsentar) {
      fallasDelAnimal.push('sin-asentar')
    }

    const subioEn = t
    agregar('subida', subida, (momento, cuadro) => {
      const progreso = Math.min(1, Math.max(0, (momento - subioEn) / subida))
      const valor = base + (mostrado - base) * progreso
      return Math.max(
        base,
        Math.min(mostrado, Math.round(valor) + temblor(cuadro, 1500 * amplitudDelAnimal)),
      )
    })

    agregar('oscilacion', oscilacionDelAnimal, (_momento, cuadro) =>
      Math.max(base, mostrado + temblor(cuadro, 8000 * amplitudDelAnimal)),
    )

    if (esSinAsentar) {
      /**
       * Nunca se asienta: sigue oscilando el doble de tiempo y se va. El
       * detector tiene que marcarlo, no inventarle un peso. Un animal bravo
       * aguanta todavía más antes de que lo dejen bajar.
       */
      agregar('sin-asentar', Math.max(oscilacionDelAnimal, estable), (_momento, cuadro) =>
        Math.max(base, mostrado + temblor(cuadro, 9000 * amplitudDelAnimal)),
      )
      const bajoEn = t
      agregarBajada(mostrado, 0)
      agregar('cero', esperaEntre, () => 0)
      residualActual = 0

      guion.push({
        animalId: pesaje.animalId,
        arete: pesaje.arete,
        kilos: pesaje.kilos,
        kilosMostrados: null,
        subioEn: instanteDe(subioEn),
        seAsentoEn: null,
        bajoEn: instanteDe(bajoEn),
        fallas: fallasDelAnimal,
        consumidoPor: null,
        conChip: pesaje.conChip === true,
        temperamento,
        tiempoExtraPorTemperamentoMs,
      })
      indice += 1
      continue
    }

    const seAsentoEn = t
    agregar('estable', estable, () => mostrado)

    if (esDosAnimales && indice + 1 < total) {
      const siguiente = pesajes[indice + 1]
      if (siguiente !== undefined) {
        const sumado = mostrado + gramosDeKilos(siguiente.kilos)
        agregar('salto', Math.max(estable, 1200), () => sumado)
        const bajoEn = t
        agregarBajada(sumado, 0)
        agregar('cero', esperaEntre, () => 0)
        residualActual = 0

        guion.push({
          animalId: pesaje.animalId,
          arete: pesaje.arete,
          kilos: pesaje.kilos,
          kilosMostrados: textoDeGramos(mostrado),
          subioEn: instanteDe(subioEn),
          seAsentoEn: instanteDe(seAsentoEn),
          bajoEn: instanteDe(bajoEn),
          fallas: fallasDelAnimal,
          consumidoPor: null,
          conChip: pesaje.conChip === true,
          temperamento,
          tiempoExtraPorTemperamentoMs,
        })
        guion.push({
          animalId: siguiente.animalId,
          arete: siguiente.arete,
          kilos: siguiente.kilos,
          kilosMostrados: null,
          subioEn: null,
          seAsentoEn: null,
          bajoEn: null,
          fallas: ['dos-animales'],
          consumidoPor: pesaje.animalId,
          conChip: siguiente.conChip === true,
          temperamento: temperamentoDe(indice + 1),
          tiempoExtraPorTemperamentoMs: 0,
        })
        indice += 2
        continue
      }
    }

    let bajoEn: number
    if (dejaResidual && resuelto.residual > 0) {
      bajoEn = t
      agregarBajada(mostrado, resuelto.residual)
      agregar('residual', esperaEntre, () => resuelto.residual)
      residualActual = resuelto.residual
    } else {
      bajoEn = t
      agregarBajada(mostrado, 0)
      agregar('cero', esperaEntre, () => 0)
      residualActual = 0
    }

    guion.push({
      animalId: pesaje.animalId,
      arete: pesaje.arete,
      kilos: pesaje.kilos,
      kilosMostrados: textoDeGramos(mostrado),
      subioEn: instanteDe(subioEn),
      seAsentoEn: instanteDe(seAsentoEn),
      bajoEn: instanteDe(bajoEn),
      fallas: fallasDelAnimal,
      consumidoPor: null,
      conChip: pesaje.conChip === true,
      temperamento,
      tiempoExtraPorTemperamentoMs,
    })
    indice += 1
  }

  /**
   * El lodo tapa unos cuadros alrededor de la mitad de la subida/oscilación de
   * un animal. Se marcan dos cuadros, no toda la sesión: el peso estable tiene
   * que seguir siendo legible para probar que un cuadro dudoso no rompe nada.
   */
  const finMs = t
  const totalDeCuadros = Math.max(0, Math.floor((finMs - inicioMs) / resuelto.intervalo) + 1)
  const lodoPorIndice = new Set<number>()

  for (const guionDeAnimal of guion) {
    if (!guionDeAnimal.fallas.includes('lodo') || guionDeAnimal.subioEn === null) {
      continue
    }
    const desdeMs = Date.parse(guionDeAnimal.subioEn)
    const hastaMs =
      guionDeAnimal.seAsentoEn !== null
        ? Date.parse(guionDeAnimal.seAsentoEn)
        : guionDeAnimal.bajoEn !== null
          ? Date.parse(guionDeAnimal.bajoEn)
          : desdeMs + subida + oscilacion
    const centro = (desdeMs + hastaMs) / 2
    const cuadro = Math.max(
      0,
      Math.min(totalDeCuadros - 1, Math.round((centro - inicioMs) / resuelto.intervalo)),
    )
    lodoPorIndice.add(cuadro)
    if (cuadro + 1 < totalDeCuadros) {
      lodoPorIndice.add(cuadro + 1)
    }
  }

  return {
    opciones: resuelto,
    tramos,
    guion,
    fallas,
    inicioMs,
    finMs,
    lodoPorIndice,
  }
}

/** Un cuadro de la línea de tiempo, sin foto: lo que muestra el indicador. */
type CuadroDeLaLinea = {
  readonly indice: number
  readonly momentoMs: number
  readonly texto: string
  readonly fase: FaseDeBascula
  readonly dudoso: boolean
}

/**
 * Recorre los cuadros de la línea en orden y entrega lo que muestra el
 * indicador en cada uno. Es la única ruta que calcula el número: la sesión con
 * fotos y la línea sin fotos ven exactamente el mismo texto.
 */
function recorrerCuadros(
  armado: LineaArmada,
  visitar: (cuadro: CuadroDeLaLinea) => void,
): void {
  const { tramos, inicioMs, finMs, lodoPorIndice, opciones } = armado
  const totalDeCuadros = Math.max(0, Math.floor((finMs - inicioMs) / opciones.intervalo) + 1)
  let puntero = 0

  const buscarTramo = (momento: number): Tramo | undefined => {
    while (puntero < tramos.length) {
      const tramo = tramos[puntero]
      if (tramo === undefined) {
        return undefined
      }
      if (momento < tramo.hastaMs) {
        return momento >= tramo.desdeMs ? tramo : undefined
      }
      puntero += 1
    }
    return undefined
  }

  for (let cuadro = 0; cuadro < totalDeCuadros; cuadro += 1) {
    const momento = inicioMs + cuadro * opciones.intervalo
    const tramo = buscarTramo(momento)
    const gramos = tramo?.valor(momento, cuadro) ?? 0
    visitar({
      indice: cuadro,
      momentoMs: momento,
      texto: textoDeGramos(gramos),
      fase: tramo?.fase ?? 'cero',
      dudoso: lodoPorIndice.has(cuadro),
    })
  }
}

/**
 * Arma una sesión de pesaje emulada a partir de los pesajes de la verdad.
 *
 * Los pesajes tienen que venir en el orden en que pasaron. El emulador no
 * reordena ni inventa animales: si la lista está vacía, la sesión son solo
 * cuadros de cero.
 */
export function emularSesion(
  pesajes: readonly PesajeDeLaVerdad[],
  opciones: OpcionesDelEmuladorDeSesion = {},
): SesionEmulada {
  const armado = armarLineaDeTiempo(pesajes, opciones)
  const { semilla, estilo, ancho, alto, fallasDePantalla } = armado.opciones
  const cuadros: CuadroEmulado[] = []

  recorrerCuadros(armado, (cuadro) => {
    const foto = generarPantalla({
      texto: cuadro.texto,
      estilo,
      semilla,
      ancho,
      alto,
      fallas: fallasDePantalla,
    })

    cuadros.push({
      ocurridoEn: instanteDe(cuadro.momentoMs),
      imagen: foto.imagen,
      verdad: foto.verdad,
      dudoso: cuadro.dudoso,
      fase: cuadro.fase,
    })
  })

  return {
    inicio: instanteDe(armado.inicioMs),
    fin: instanteDe(armado.finMs),
    pesajes: [...pesajes],
    guion: armado.guion,
    cuadros,
    fallas: armado.fallas,
  }
}

/**
 * La misma línea de tiempo, sin fotos: qué muestra el indicador en cada
 * instante de la jornada y qué fase de la báscula corre.
 *
 * Es lo que necesita la vista de la jornada (R-68): un día de trabajo entero
 * son miles de cuadros y dibujarlos todos no cabe en una vista. La foto de la
 * pantalla se genera solo para el instante que se está viendo, con
 * `generarPantalla` y el mismo estilo; el número es el mismo que daría
 * `emularSesion`.
 */
export function emularLineaDeTiempo(
  pesajes: readonly PesajeDeLaVerdad[],
  opciones: OpcionesDelEmuladorDeSesion = {},
): LineaDeTiempoEmulada {
  const armado = armarLineaDeTiempo(pesajes, opciones)
  const marcas: MarcaDeSesion[] = []

  recorrerCuadros(armado, (cuadro) => {
    marcas.push({
      ocurridoEn: instanteDe(cuadro.momentoMs),
      texto: cuadro.texto,
      fase: cuadro.fase,
      dudoso: cuadro.dudoso,
    })
  })

  return {
    inicio: instanteDe(armado.inicioMs),
    fin: instanteDe(armado.finMs),
    intervaloDeCuadroMs: armado.opciones.intervalo,
    guion: armado.guion,
    marcas,
    fallas: armado.fallas,
  }
}
