import { crearAzar } from '../azar'
import { generarPantalla } from '../pantalla/generador'
import type { EstiloDePantalla, FallasParciales } from '../pantalla/tipos'
import type {
  CuadroEmulado,
  FaseDeBascula,
  FallasDeSesion,
  FallasDeSesionParciales,
  GuionDeAnimal,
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
  }
}

function cuantos(tasa: number, total: number): number {
  if (tasa <= 0 || total <= 0) {
    return 0
  }
  return Math.min(total, Math.max(1, Math.round(tasa * total)))
}

/** Elige índices de una lista con el azar de la sesión, sin repetir. */
function elegir(
  cantidad: number,
  candidatos: readonly number[],
  azar: ReturnType<typeof crearAzar>,
): Set<number> {
  const elegidos = new Set<number>()
  if (cantidad <= 0 || candidatos.length === 0) {
    return elegidos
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

  for (const indice of lista) {
    if (elegidos.size >= cantidad) {
      break
    }
    elegidos.add(indice)
  }
  return elegidos
}

function validarEntero(nombre: string, valor: number, minimo: number): number {
  if (!Number.isInteger(valor) || valor < minimo) {
    throw new RangeError(`«${nombre}» tiene que ser un entero mayor o igual a ${minimo}.`)
  }
  return valor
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
  const residual = validarEntero(
    'residualKilos',
    opciones.residualKilos ?? porOmision.residualKilos,
    0,
  ) * 1000
  const inicioTexto = opciones.inicio ?? INICIO_POR_OMISION
  const inicioMs = Date.parse(inicioTexto)
  if (!Number.isFinite(inicioMs)) {
    throw new RangeError(`«${inicioTexto}» no es un instante válido.`)
  }

  const fallas = resolverFallas(opciones.fallas)
  const azar = crearAzar(semilla)
  const total = pesajes.length

  const disponibles = new Set<number>(Array.from({ length: total }, (_, indice) => indice))
  const dosAnimales = new Set<number>()
  const consumidos = new Set<number>()
  const sinAsentar = new Set<number>()
  const noRegresa = new Set<number>()
  const lodo = new Set<number>()

  /** Dos animales necesitan un siguiente que se pueda llevar la báscula. */
  const candidatosDos = [...disponibles].filter(
    (indice) => indice + 1 < total && disponibles.has(indice + 1),
  )
  const seleccionDos = [...elegir(cuantos(fallas.dosAnimales, total), candidatosDos, azar)].sort(
    (a, b) => a - b,
  )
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

  for (const indice of elegir(cuantos(fallas.sinAsentar, total), [...disponibles], azar)) {
    sinAsentar.add(indice)
    disponibles.delete(indice)
  }

  const candidatosNoRegresa = [...disponibles].filter((indice) => indice + 1 < total)
  for (const indice of elegir(
    cuantos(fallas.noRegresaACero, total),
    candidatosNoRegresa,
    azar,
  )) {
    noRegresa.add(indice)
    disponibles.delete(indice)
  }

  for (const indice of elegir(cuantos(fallas.lodo, total), [...disponibles], azar)) {
    lodo.add(indice)
    disponibles.delete(indice)
  }

  const tramos: Tramo[] = []
  const guion: GuionDeAnimal[] = []
  let t = inicioMs
  let residualActual = 0
  let puntero = 0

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

  const agregarBajada = (desdeGramos: number, hastaGramos: number): { readonly desdeMs: number; readonly hastaMs: number } => {
    const desdeMs = t
    return agregar('bajada', bajada, (momento, indice) => {
      const progreso = Math.min(1, Math.max(0, (momento - desdeMs) / bajada))
      const valor = desdeGramos + (hastaGramos - desdeGramos) * progreso
      return Math.max(0, Math.round(valor) + temblor(indice, 1500))
    })
  }

  let indice = 0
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
      })
      indice += 1
      continue
    }

    const base = residualActual
    const gramos = gramosDeKilos(pesaje.kilos)
    const mostrado = base + gramos
    const esDosAnimales = dosAnimales.has(indice)
    const esSinAsentar = sinAsentar.has(indice)
    const dejaResidual = noRegresa.has(indice)
    const fallasDelAnimal: TipoDeFallaDeSesion[] = []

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
      return Math.max(base, Math.min(mostrado, Math.round(valor) + temblor(cuadro, 1500)))
    })

    agregar('oscilacion', oscilacion, (_momento, cuadro) =>
      Math.max(base, mostrado + temblor(cuadro, 8000)),
    )

    if (esSinAsentar) {
      /**
       * Nunca se asienta: sigue oscilando el doble de tiempo y se va. El
       * detector tiene que marcarlo, no inventarle un peso.
       */
      agregar('sin-asentar', Math.max(oscilacion, estable), (_momento, cuadro) =>
        Math.max(base, mostrado + temblor(cuadro, 9000)),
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
        })
        indice += 2
        continue
      }
    }

    let bajoEn: number
    if (dejaResidual && residual > 0) {
      bajoEn = t
      agregarBajada(mostrado, residual)
      agregar('residual', esperaEntre, () => residual)
      residualActual = residual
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
    })
    indice += 1
  }

  /**
   * El lodo tapa unos cuadros alrededor de la mitad de la subida/oscilación de
   * un animal. Se marcan dos cuadros, no toda la sesión: el peso estable tiene
   * que seguir siendo legible para probar que un cuadro dudoso no rompe nada.
   */
  const finMs = t
  const totalDeCuadros = Math.max(0, Math.floor((finMs - inicioMs) / intervalo) + 1)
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
      Math.min(totalDeCuadros - 1, Math.round((centro - inicioMs) / intervalo)),
    )
    lodoPorIndice.add(cuadro)
    if (cuadro + 1 < totalDeCuadros) {
      lodoPorIndice.add(cuadro + 1)
    }
  }

  const estilo: EstiloDePantalla = opciones.estilo ?? 'led'
  const ancho = validarEntero('ancho', opciones.ancho ?? 900, 64)
  const alto = validarEntero('alto', opciones.alto ?? 380, 64)
  const fallasDePantalla: FallasParciales = opciones.fallasDePantalla ?? {}

  const cuadros: CuadroEmulado[] = []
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
    const momento = inicioMs + cuadro * intervalo
    const tramo = buscarTramo(momento)
    const gramos = tramo?.valor(momento, cuadro) ?? 0
    const texto = textoDeGramos(gramos)
    const foto = generarPantalla({
      texto,
      estilo,
      semilla,
      ancho,
      alto,
      fallas: fallasDePantalla,
    })

    cuadros.push({
      ocurridoEn: instanteDe(momento),
      imagen: foto.imagen,
      verdad: foto.verdad,
      dudoso: lodoPorIndice.has(cuadro),
      fase: tramo?.fase ?? 'cero',
    })
  }

  return {
    inicio: instanteDe(inicioMs),
    fin: instanteDe(finMs),
    pesajes: [...pesajes],
    guion,
    cuadros,
    fallas,
  }
}


