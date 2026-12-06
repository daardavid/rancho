import { formatearGramosATexto } from '../kilos'
import { crearLecturaDePeso, type LecturaDePeso } from '../lectura'
import type { ResultadoDeLecturaDePantalla } from '../pantalla'

/**
 * Detector de pesos estables de una sesión por video (R-59).
 *
 * Recibe los cuadros que el lector de pantalla de R-58 ya leyó, cada uno con su
 * instante, y devuelve los pesos que la báscula mostró quietos: cuándo subió el
 * animal, cuándo se fijó el número, los kilos, la confianza y cuántos cuadros lo
 * respaldan. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * La idea es la de un indicador de campo, no la de un promedio:
 *
 * - Un peso cuenta cuando el número se queda dentro de una tolerancia durante
 *   un tiempo mínimo **después de subir** desde cerca de cero. El siguiente
 *   animal cuenta solo después de que la báscula bajó de verdad.
 * - Un cuadro dudoso (dígito desconocido, poca confianza o nada legible) se
 *   salta: no rompe la corrida ni se convierte en un peso.
 * - Lo raro se marca, no se adivina: una báscula que no volvió a cero, dos
 *   animales que subieron juntos y un peso que nunca se asentó salen en
 *   `casos`, y el peso dudoso nunca se inventa.
 *
 * El detector no lee imágenes ni conoce la marca de la báscula: solo ve texto,
 * kilos ya normalizados y confianza. Los parámetros son supuestos del
 * laboratorio y se pueden cambiar; los valores por omisión están documentados.
 */

/**
 * Un cuadro ya leído por la pantalla, con el instante en que se tomó.
 *
 * `texto` es lo que el lector creyó ver, aunque no sea un peso anotable: un
 * cero claro llega con `lectura: null` y `texto: "0.0"`, y el detector lo usa
 * para saber que la báscula volvió a cero. `lectura` solo viene cuando el
 * cuadro es un peso positivo y confiable.
 */
export type CuadroDePantalla = {
  readonly ocurridoEn: string
  /** El número tal como se vio; `''` si no se vio nada. */
  readonly texto: string
  /** El peso anotable del cuadro, o `null` si no lo hay (cero, duda, etc.). */
  readonly lectura: LecturaDePeso | null
  /** La confianza de la lectura completa, de 0 a 1. */
  readonly confianza: number
}

/** Arma el cuadro del detector a partir de un resultado de R-58. */
export function cuadroDeResultado(
  resultado: ResultadoDeLecturaDePantalla,
  ocurridoEn: string,
): CuadroDePantalla {
  return {
    ocurridoEn,
    texto: resultado.texto,
    lectura: resultado.peso,
    confianza: resultado.confianza,
  }
}

/**
 * Los parámetros del detector. Todos son opcionales: los que no vengan toman
 * el valor por omisión documentado abajo.
 */
export type OpcionesDelDetectorDeSesion = {
  /**
   * Cuánto puede moverse el número sin que cuente como otro. Por omisión 0.3 kg.
   * Un indicador de campo suele mostrar décimas o medios kilos; 0.3 kg deja
   * pasar el temblor del animal sin confundir dos lecturas.
   */
  readonly toleranciaKilos?: number
  /**
   * Cuánto tiempo tiene que quedarse quieto el número para contar como peso.
   * Por omisión 2 s.
   */
  readonly tiempoMinimoEstableSegundos?: number
  /**
   * Qué tan cerca de cero cuenta como báscula vacía. Por omisión 5 kg. Una
   * plataforma con lodo o con la tara mal puesta puede quedar arriba de cero.
   */
  readonly cercaDeCeroKilos?: number
  /**
   * La caída mínima, en kilos, para aceptar que el animal bajó. Por omisión
   * 10 kg. La caída efectiva también tiene que pasar del 25 % del peso fijado,
   * para que un animal que se mueve no se cuente dos veces.
   */
  readonly caidaMinimaKilos?: number
  /**
   * La subida mínima, en kilos, desde el valle para creer que empezó otro
   * animal. Por omisión 10 kg.
   */
  readonly subidaMinimaKilos?: number
  /**
   * El salto hacia arriba, sin bajar, que delata dos animales a la vez. Por
   * omisión 80 kg. El salto efectivo también tiene que pasar del 10 % del peso
   * fijado.
   */
  readonly saltoDeDosAnimalesKilos?: number
  /**
   * El peso mínimo de un episodio que no se asentó para marcarlo. Por omisión
   * 10 kg: un ruido de un cuadro no es un animal.
   */
  readonly pesoMinimoDeEpisodioKilos?: number
  /**
   * La duración mínima de un episodio que no se asentó para marcarlo. Por
   * omisión 1 s.
   */
  readonly tiempoMinimoDeEpisodioSegundos?: number
  /**
   * La confianza mínima de un cuadro para usarlo. Por omisión 0.6, la misma que
   * el lector de R-58 pide para entregar un peso.
   */
  readonly confianzaMinima?: number
  /**
   * La referencia opaca del instrumento en la lectura de salida. Por omisión se
   * conserva la que traiga el cuadro representativo.
   */
  readonly referenciaInstrumento?: string
}

type OpcionesResueltas = {
  readonly toleranciaGramos: number
  readonly tiempoMinimoEstableMs: number
  readonly cercaDeCeroGramos: number
  readonly caidaMinimaGramos: number
  readonly subidaMinimaGramos: number
  readonly saltoDeDosAnimalesGramos: number
  readonly pesoMinimoDeEpisodioGramos: number
  readonly tiempoMinimoDeEpisodioMs: number
  readonly confianzaMinima: number
  readonly referenciaInstrumento: string | null
}

/** Los valores por omisión del detector, en las unidades de la API. */
export const DETECTOR_DE_SESION_POR_OMISION = Object.freeze({
  toleranciaKilos: 0.3,
  tiempoMinimoEstableSegundos: 2,
  cercaDeCeroKilos: 5,
  caidaMinimaKilos: 10,
  subidaMinimaKilos: 10,
  saltoDeDosAnimalesKilos: 80,
  pesoMinimoDeEpisodioKilos: 10,
  tiempoMinimoDeEpisodioSegundos: 1,
  confianzaMinima: 0.6,
})

const LARGO_MAXIMO_DE_REFERENCIA = 200

function numeroValido(nombre: string, valor: number, minimo: number): number {
  if (!Number.isFinite(valor) || valor < minimo) {
    throw new RangeError(`«${nombre}» tiene que ser un número finito mayor o igual a ${minimo}.`)
  }
  return valor
}

function positivo(nombre: string, valor: number): number {
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new RangeError(`«${nombre}» tiene que ser un número finito mayor que cero.`)
  }
  return valor
}

function resolverOpciones(opciones: OpcionesDelDetectorDeSesion): OpcionesResueltas {
  const porOmision = DETECTOR_DE_SESION_POR_OMISION
  const toleranciaKilos = numeroValido(
    'toleranciaKilos',
    opciones.toleranciaKilos ?? porOmision.toleranciaKilos,
    0,
  )
  const tiempoMinimoEstableSegundos = positivo(
    'tiempoMinimoEstableSegundos',
    opciones.tiempoMinimoEstableSegundos ?? porOmision.tiempoMinimoEstableSegundos,
  )
  const cercaDeCeroKilos = numeroValido(
    'cercaDeCeroKilos',
    opciones.cercaDeCeroKilos ?? porOmision.cercaDeCeroKilos,
    0,
  )
  const caidaMinimaKilos = numeroValido(
    'caidaMinimaKilos',
    opciones.caidaMinimaKilos ?? porOmision.caidaMinimaKilos,
    0,
  )
  const subidaMinimaKilos = numeroValido(
    'subidaMinimaKilos',
    opciones.subidaMinimaKilos ?? porOmision.subidaMinimaKilos,
    0,
  )
  const saltoDeDosAnimalesKilos = positivo(
    'saltoDeDosAnimalesKilos',
    opciones.saltoDeDosAnimalesKilos ?? porOmision.saltoDeDosAnimalesKilos,
  )
  const pesoMinimoDeEpisodioKilos = numeroValido(
    'pesoMinimoDeEpisodioKilos',
    opciones.pesoMinimoDeEpisodioKilos ?? porOmision.pesoMinimoDeEpisodioKilos,
    0,
  )
  const tiempoMinimoDeEpisodioSegundos = numeroValido(
    'tiempoMinimoDeEpisodioSegundos',
    opciones.tiempoMinimoDeEpisodioSegundos ?? porOmision.tiempoMinimoDeEpisodioSegundos,
    0,
  )
  const confianzaMinima = opciones.confianzaMinima ?? porOmision.confianzaMinima
  if (!Number.isFinite(confianzaMinima) || confianzaMinima < 0 || confianzaMinima > 1) {
    throw new RangeError('«confianzaMinima» va de 0 a 1.')
  }

  const referencia = opciones.referenciaInstrumento
  if (referencia !== undefined) {
    if (referencia.length === 0 || referencia.length > LARGO_MAXIMO_DE_REFERENCIA) {
      throw new RangeError(
        `«referenciaInstrumento» tiene que tener de 1 a ${LARGO_MAXIMO_DE_REFERENCIA} caracteres.`,
      )
    }
  }

  return {
    toleranciaGramos: Math.round(toleranciaKilos * 1000),
    tiempoMinimoEstableMs: tiempoMinimoEstableSegundos * 1000,
    cercaDeCeroGramos: Math.round(cercaDeCeroKilos * 1000),
    caidaMinimaGramos: Math.round(caidaMinimaKilos * 1000),
    subidaMinimaGramos: Math.round(subidaMinimaKilos * 1000),
    saltoDeDosAnimalesGramos: Math.round(saltoDeDosAnimalesKilos * 1000),
    pesoMinimoDeEpisodioGramos: Math.round(pesoMinimoDeEpisodioKilos * 1000),
    tiempoMinimoDeEpisodioMs: tiempoMinimoDeEpisodioSegundos * 1000,
    confianzaMinima,
    referenciaInstrumento: referencia ?? null,
  }
}

/**
 * Un peso estable de la sesión.
 *
 * `kilos` y `lectura.kilos` son el mismo texto normalizado con tres decimales.
 * `subioEn` es el primer cuadro del episodio; `seFijoEn` es el momento en que
 * el número empezó a quedarse quieto, no el momento en que se confirmó.
 */
export type PesoEstable = {
  readonly subioEn: string
  readonly seFijoEn: string
  readonly kilos: string
  readonly confianza: number
  readonly cuadros: number
  readonly lectura: LecturaDePeso
}

/** Los casos raros que el detector marca en vez de adivinar. */
export type CasoRaroDeSesion =
  | {
      /** El peso se fijó después de una bajada que no llegó a cero. */
      readonly tipo: 'no-regreso-a-cero'
      readonly ocurridoEn: string
      /** El peso que se fijó, ya normalizado. */
      readonly kilos: string
      /** El punto más bajo que se vio entre un peso y el siguiente. */
      readonly kilosDelValle: string
    }
  | {
      /** La báscula saltó hacia arriba sin bajar: dos animales a la vez. */
      readonly tipo: 'dos-animales'
      readonly ocurridoEn: string
      /** El peso que ya se había fijado. */
      readonly kilosAnteriores: string
      /** El peso al que saltó, sin bajada en medio. */
      readonly kilosDelSalto: string
    }
  | {
      /** El animal subió y se fue sin que el número se asentara. */
      readonly tipo: 'peso-sin-asentar'
      readonly ocurridoEn: string
      readonly subioEn: string
      /** El peso más alto que se vio; no es un peso estable. */
      readonly kilosMaximo: string
    }

export type ResultadoDeDeteccionDeSesion = {
  readonly pesos: readonly PesoEstable[]
  readonly casos: readonly CasoRaroDeSesion[]
}

type Muestra = {
  readonly t: number
  readonly gramos: number
  readonly texto: string
  readonly confianza: number
  /** El peso anotable; solo falta en los cuadros de cero. */
  readonly lectura: LecturaDePeso | null
}

type Corrida = {
  referenciaGramos: number
  inicioMs: number
  readonly muestras: Muestra[]
  emitida: boolean
}

type Episodio = {
  readonly inicioMs: number
  picoGramos: number
  emitido: boolean
  readonly sinCero: boolean
  dosAnimales: boolean
}

const PATRON_TEXTO = /^(\d+)(?:\.(\d+))?$/

/** Gramos enteros de un texto como `"352.4"` o `"0.000"`; `null` si no es número. */
function gramosDeTexto(texto: string): number | null {
  const partes = PATRON_TEXTO.exec(texto.trim())
  if (partes === null) {
    return null
  }
  const enteros = Number(partes[1])
  if (!Number.isSafeInteger(enteros)) {
    return null
  }
  const decimales = (partes[2] ?? '').padEnd(3, '0').slice(0, 3)
  const gramos = enteros * 1000 + Number(decimales)
  return Number.isSafeInteger(gramos) ? gramos : null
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

/**
 * Normaliza un cuadro: devuelve una muestra positiva, una muestra de cero o
 * `null` si el cuadro es dudoso y hay que saltarlo.
 */
function normalizarCuadro(cuadro: CuadroDePantalla, opciones: OpcionesResueltas): Muestra | null {
  if (!Number.isFinite(cuadro.confianza) || cuadro.confianza < opciones.confianzaMinima) {
    return null
  }

  if (cuadro.lectura !== null) {
    const gramos = gramosDeTexto(cuadro.lectura.kilos)
    if (gramos === null || gramos <= 0) {
      return null
    }
    return {
      t: instanteValido(cuadro.ocurridoEn),
      gramos,
      texto: cuadro.texto.length > 0 ? cuadro.texto : cuadro.lectura.magnitudOriginal,
      confianza: cuadro.confianza,
      lectura: cuadro.lectura,
    }
  }

  /**
   * Un cero claro no es un peso anotable y R-58 lo entrega con `lectura: null`.
   * El texto sí dice que la báscula está vacía, y eso es lo que permite que el
   * siguiente animal cuente.
   */
  const gramos = gramosDeTexto(cuadro.texto)
  if (gramos === null || gramos !== 0) {
    return null
  }

  return {
    t: instanteValido(cuadro.ocurridoEn),
    gramos: 0,
    texto: cuadro.texto,
    confianza: cuadro.confianza,
    lectura: null,
  }
}

/** El valor que más se repite en la corrida; empate, el primero que apareció. */
function representante(muestras: readonly Muestra[]): Muestra {
  const cuenta = new Map<number, { cantidad: number; primera: number; muestra: Muestra }>()

  muestras.forEach((muestra, indice) => {
    const actual = cuenta.get(muestra.gramos)
    if (actual === undefined) {
      cuenta.set(muestra.gramos, { cantidad: 1, primera: indice, muestra })
    } else {
      actual.cantidad += 1
    }
  })

  let mejor: { cantidad: number; primera: number; muestra: Muestra } | null = null
  for (const candidato of cuenta.values()) {
    if (
      mejor === null ||
      candidato.cantidad > mejor.cantidad ||
      (candidato.cantidad === mejor.cantidad && candidato.primera < mejor.primera)
    ) {
      mejor = candidato
    }
  }

  if (mejor === null) {
    throw new Error('La corrida no tiene muestras; no hay representante.')
  }
  return mejor.muestra
}

function menorConfianza(muestras: readonly Muestra[]): number {
  let minima = 1
  for (const muestra of muestras) {
    minima = Math.min(minima, muestra.confianza)
  }
  return minima
}

/**
 * Detecta los pesos estables de una sesión.
 *
 * Los cuadros se ordenan por instante antes de procesarlos. Un cuadro dudoso se
 * salta y no corta la corrida. El mismo número quieto no se entrega dos veces:
 * después de fijar un peso, el detector espera a que la báscula baje de verdad
 * (más de 25 % del peso fijado o la caída mínima, lo que sea mayor) para
 * aceptar otro animal.
 */
export function detectarPesosEstables(
  cuadros: readonly CuadroDePantalla[],
  opciones: OpcionesDelDetectorDeSesion = {},
): ResultadoDeDeteccionDeSesion {
  const resueltas = resolverOpciones(opciones)
  const ordenados = [...cuadros].sort(
    (a, b) => instanteValido(a.ocurridoEn) - instanteValido(b.ocurridoEn),
  )

  const pesos: PesoEstable[] = []
  const casos: CasoRaroDeSesion[] = []

  let estado: 'en-cero' | 'subiendo' | 'fijado' | 'bajando' = 'en-cero'
  let episodio: Episodio | null = null
  let corrida: Corrida | null = null
  let ultimoPeso: { gramos: number; texto: string } | null = null
  let valleGramos = 0
  let valleTexto = '0.000'

  const construirPeso = (
    corridaActual: Corrida,
    episodioActual: Episodio,
  ): { peso: PesoEstable; gramos: number; caso: CasoRaroDeSesion | null } => {
    const muestra = representante(corridaActual.muestras)
    if (muestra.lectura === null) {
      throw new Error('Una corrida positiva no puede tener un cuadro de cero.')
    }
    const seFijoEn = instanteDe(corridaActual.inicioMs)
    const referencia =
      resueltas.referenciaInstrumento ?? muestra.lectura.referenciaInstrumento

    const lectura = crearLecturaDePeso({
      kilos: muestra.lectura.kilos,
      unidadOriginal: muestra.lectura.unidadOriginal,
      magnitudOriginal: muestra.lectura.magnitudOriginal,
      ocurridoEn: seFijoEn,
      estable: true,
      tipoDePeso: muestra.lectura.tipoDePeso,
      referenciaInstrumento: referencia,
      origen: 'pantalla',
    })

    const peso: PesoEstable = {
      subioEn: instanteDe(episodioActual.inicioMs),
      seFijoEn,
      kilos: lectura.kilos,
      confianza: menorConfianza(corridaActual.muestras),
      cuadros: corridaActual.muestras.length,
      lectura,
    }

    const caso: CasoRaroDeSesion | null = episodioActual.sinCero
      ? {
          tipo: 'no-regreso-a-cero',
          ocurridoEn: seFijoEn,
          kilos: lectura.kilos,
          kilosDelValle: valleTexto,
        }
      : null

    return { peso, gramos: muestra.gramos, caso }
  }

  let ultimaMuestra: Muestra | null = null

  for (const cuadro of ordenados) {
    const muestra = normalizarCuadro(cuadro, resueltas)
    if (muestra === null) {
      continue
    }

    ultimaMuestra = muestra
    const g = muestra.gramos
    const t = muestra.t

    if (g <= resueltas.cercaDeCeroGramos) {
      if (estado === 'subiendo' && episodio !== null && !episodio.emitido) {
        const duro = t - episodio.inicioMs
        if (
          !episodio.dosAnimales &&
          episodio.picoGramos >= resueltas.pesoMinimoDeEpisodioGramos &&
          duro >= resueltas.tiempoMinimoDeEpisodioMs
        ) {
          casos.push({
            tipo: 'peso-sin-asentar',
            ocurridoEn: instanteDe(t),
            subioEn: instanteDe(episodio.inicioMs),
            kilosMaximo: muestraDeGramos(episodio.picoGramos),
          })
        }
      }

      estado = 'en-cero'
      episodio = null
      corrida = null
      ultimoPeso = null
      valleGramos = 0
      valleTexto = muestra.texto
      continue
    }

    switch (estado) {
      case 'en-cero': {
        episodio = {
          inicioMs: t,
          picoGramos: g,
          emitido: false,
          sinCero: false,
          dosAnimales: false,
        }
        corrida = { referenciaGramos: g, inicioMs: t, muestras: [muestra], emitida: false }
        estado = 'subiendo'
        break
      }

      case 'subiendo': {
        if (episodio === null || corrida === null) {
          estado = 'en-cero'
          break
        }

        episodio.picoGramos = Math.max(episodio.picoGramos, g)

        if (Math.abs(g - corrida.referenciaGramos) <= resueltas.toleranciaGramos) {
          corrida.muestras.push(muestra)
          if (!corrida.emitida && t - corrida.inicioMs >= resueltas.tiempoMinimoEstableMs) {
            const emision = construirPeso(corrida, episodio)
            pesos.push(emision.peso)
            if (emision.caso !== null) {
              casos.push(emision.caso)
            }
            corrida.emitida = true
            episodio.emitido = true
            ultimoPeso = { gramos: emision.gramos, texto: emision.peso.kilos }
            estado = 'fijado'
          }
        } else {
          /** El número se movió: la corrida empieza otra vez con este valor. */
          corrida = { referenciaGramos: g, inicioMs: t, muestras: [muestra], emitida: false }
        }
        break
      }

      case 'fijado': {
        if (ultimoPeso === null || episodio === null) {
          estado = 'en-cero'
          break
        }

        const saltoMinimo = Math.max(
          resueltas.saltoDeDosAnimalesGramos,
          Math.round(ultimoPeso.gramos * 0.1),
        )

        if (g > ultimoPeso.gramos + saltoMinimo) {
          if (!episodio.dosAnimales) {
            episodio.dosAnimales = true
            casos.push({
              tipo: 'dos-animales',
              ocurridoEn: instanteDe(t),
              kilosAnteriores: ultimoPeso.texto,
              kilosDelSalto: muestra.lectura?.kilos ?? muestra.texto,
            })
          }
          break
        }

        const caidaMinima = Math.max(
          resueltas.caidaMinimaGramos,
          Math.round(ultimoPeso.gramos * 0.25),
        )

        if (g < ultimoPeso.gramos - caidaMinima) {
          estado = 'bajando'
          valleGramos = g
          valleTexto = muestra.lectura?.kilos ?? muestra.texto
          episodio = null
          corrida = null
        }
        break
      }

      case 'bajando': {
        if (g < valleGramos) {
          valleGramos = g
          valleTexto = muestra.lectura?.kilos ?? muestra.texto
        }

        if (g > valleGramos + resueltas.subidaMinimaGramos) {
          episodio = {
            inicioMs: t,
            picoGramos: g,
            emitido: false,
            sinCero: valleGramos > resueltas.cercaDeCeroGramos,
            dosAnimales: false,
          }
          corrida = { referenciaGramos: g, inicioMs: t, muestras: [muestra], emitida: false }
          estado = 'subiendo'
        }
        break
      }
    }
  }

  /**
   * Si la sesión se acaba con un animal arriba que nunca se asentó, también se
   * marca. Si lo que quedó fue un peso ya fijado, no hay nada que marcar: el
   * mismo número quieto no produce otro peso.
   */
  if (
    estado === 'subiendo' &&
    episodio !== null &&
    !episodio.emitido &&
    ultimaMuestra !== null &&
    !episodio.dosAnimales &&
    episodio.picoGramos >= resueltas.pesoMinimoDeEpisodioGramos &&
    ultimaMuestra.t - episodio.inicioMs >= resueltas.tiempoMinimoDeEpisodioMs
  ) {
    casos.push({
      tipo: 'peso-sin-asentar',
      ocurridoEn: instanteDe(ultimaMuestra.t),
      subioEn: instanteDe(episodio.inicioMs),
      kilosMaximo: formatearGramosATexto(BigInt(episodio.picoGramos)),
    })
  }

  return { pesos, casos }
}

/** El texto de un peso interno en gramos, para los detalles de un caso raro. */
function muestraDeGramos(gramos: number): string {
  return formatearGramosATexto(BigInt(gramos))
}
