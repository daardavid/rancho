import { crearAzar, elegirPonderado, type GeneradorAzar } from '../azar'
import { factorDeTemperamento, type Temperamento } from '../motor/temperamento'
import type { GuionDeAnimal, SesionEmulada } from '../sesion/index'
import { digitoPorDigito, enPalabras, otroDigito } from './palabras'
import type {
  FallaDeTranscripcion,
  FallasDeTranscripcion,
  FallasDeTranscripcionParciales,
  LecturaTranscrita,
  LineaDeTranscripcion,
  OpcionesDelEmuladorDeTranscripcion,
  TranscripcionEmulada,
} from './tipos'

/**
 * Emulador de la transcripción de aretes dichos en voz alta (R-60).
 *
 * Toma la sesión de pesaje que armó R-59 —quién subió, con qué arete y a qué
 * hora— y escribe lo que un transcriptor entregaría: una línea de texto con su
 * hora. No hay audio ni modelo de voz: eso llega en la fase 3. Lo que se prueba
 * aquí es que el lector de `@rancho/captura` y el emparejador de R-61 se
 * comporten bien cuando el texto viene con los errores de una manga de verdad.
 *
 * Las fallas son supuestos del laboratorio y se configuran con una tasa de 0 a
 * 1: dígito mal oído, arete omitido, dicho tarde, ruido de fondo y arete
 * repetido. Un animal que no pasó solo por la báscula —el que se fue con otro—
 * no tiene arete que decir, y eso no es una falla del transcriptor.
 *
 * Mismo escenario, misma semilla y mismas opciones dan la misma transcripción,
 * línea por línea. No usa `Math.random()` ni la hora del reloj.
 */

/** Los valores por omisión del emulador. */
export const EMULADOR_DE_TRANSCRIPCION_POR_OMISION = Object.freeze({
  semilla: 1,
  desfaseDichoMs: 400,
  temblorDichoMs: 200,
  retrasoDichoMs: 600,
  dichoEnNumero: 0.3,
  confianzaDelTranscriptor: 0.9,
})

/** El texto que se escribe cuando el animal no trae dígitos que decir. */
export const TEXTO_SIN_NUMERO = 'este no trae número, no sé'

/** Palabras sueltas que el transcriptor mete cuando hay ruido en el corral. */
const RELLENO_DE_RUIDO: readonly string[] = [
  'ay, este,',
  '¿eh?',
  'a ver,',
  'orale,',
  'pera,',
  'oye,',
]

/**
 * Los dígitos de un arete que se pueden decir en voz alta.
 *
 * Un arete sintético como `SINIIGA-balancan-hoy-000000001` se dice por sus
 * dígitos; las letras y los guiones no se dicen. Si el arete no trae ningún
 * dígito, no hay número que decir y la línea sale como `arete-sin-numero`.
 *
 * Qué es exactamente un arete oficial es pregunta abierta (`OQ-ID-001`): aquí
 * solo se sacan los dígitos que están escritos, sin agregar ni quitar ninguno.
 */
export function digitosDelArete(arete: string | null): string | null {
  if (arete === null) {
    return null
  }
  const digitos = arete.replace(/\D/g, '')
  return digitos.length === 0 ? null : digitos
}

function resolverFallas(
  parciales: FallasDeTranscripcionParciales | undefined,
): FallasDeTranscripcion {
  const tasa = (nombre: keyof FallasDeTranscripcion, valor: number | undefined): number => {
    const resuelto = valor ?? 0
    if (!Number.isFinite(resuelto) || resuelto < 0 || resuelto > 1) {
      throw new RangeError(`La tasa de «${nombre}» va de 0 a 1; recibí ${String(valor)}.`)
    }
    return resuelto
  }

  return {
    digitoMalOido: tasa('digitoMalOido', parciales?.digitoMalOido),
    areteOmitido: tasa('areteOmitido', parciales?.areteOmitido),
    dichoTarde: tasa('dichoTarde', parciales?.dichoTarde),
    ruidoDeFondo: tasa('ruidoDeFondo', parciales?.ruidoDeFondo),
    areteRepetido: tasa('areteRepetido', parciales?.areteRepetido),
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
 * Cómo se dice un arete de `digitos`.
 *
 * Dígito por dígito es lo que se oye en la manga («cero cuatro dos») y conserva
 * cualquier cero de adelante. Un número de hasta tres cifras sin cero de
 * adelante también se puede decir compuesto («cuarenta y dos»); con cero de
 * adelante no, porque «cuarenta y dos» perdería el cero que sí se dijo.
 */
function textoDelArete(digitos: string, enNumero: boolean, conGuia: boolean): string {
  const prefijo = conGuia ? 'el arete ' : ''
  if (enNumero && digitos.length <= 3 && !digitos.startsWith('0')) {
    return `${prefijo}${enPalabras(Number(digitos))}`
  }
  return `${prefijo}${digitoPorDigito(digitos).join(' ')}`
}

/** Un dígito mal oído: el mismo arete con una posición cambiada. */
function textoConDigitoMalOido(
  digitos: string,
  enNumero: boolean,
  conGuia: boolean,
  azar: GeneradorAzar,
): { readonly texto: string; readonly digitos: string } {
  const posicion = azar.entero(0, digitos.length - 1)
  const original = digitos[posicion] ?? '0'
  const cambiado = otroDigito(original, (minimo, maximo) => azar.entero(minimo, maximo))
  const malOidos = `${digitos.slice(0, posicion)}${cambiado}${digitos.slice(posicion + 1)}`

  /** El número mal oído se sigue diciendo como se dijo: si no, el error no se oye. */
  return { texto: textoDelArete(malOidos, enNumero, conGuia), digitos: malOidos }
}

function agregarRuido(texto: string, azar: GeneradorAzar): string {
  const relleno = RELLENO_DE_RUIDO[azar.entero(0, RELLENO_DE_RUIDO.length - 1)] ?? 'ay,'
  return azar.entero(0, 1) === 0 ? `${relleno} ${texto}` : `${texto} ${relleno}`
}

function esDicho(animal: GuionDeAnimal): boolean {
  return animal.subioEn !== null && animal.consumidoPor === null
}

/**
 * Arma la transcripción emulada de una sesión de R-59.
 *
 * Cada animal que subió solo a la báscula deja una línea con su arete dicho y
 * la hora en que se dijo. Un animal que se fue con otro no tiene línea: nadie
 * dijo su arete porque no hubo arete que decir. Un arete sin dígitos deja una
 * línea sin número, que es lo que el lector tiene que rechazar.
 */
export function emularTranscripcion(
  sesion: SesionEmulada,
  opciones: OpcionesDelEmuladorDeTranscripcion = {},
): TranscripcionEmulada {
  const porOmision = EMULADOR_DE_TRANSCRIPCION_POR_OMISION
  const semilla = validarEntero('semilla', opciones.semilla ?? porOmision.semilla, 0)
  if (semilla > 0xffff_ffff) {
    throw new RangeError(`La semilla llega hasta ${0xffff_ffff}; recibí ${semilla}.`)
  }

  const desfase = validarEntero('desfaseDichoMs', opciones.desfaseDichoMs ?? porOmision.desfaseDichoMs, 0)
  const temblor = validarEntero('temblorDichoMs', opciones.temblorDichoMs ?? porOmision.temblorDichoMs, 0)
  const retraso = validarEntero('retrasoDichoMs', opciones.retrasoDichoMs ?? porOmision.retrasoDichoMs, 1)

  const proporcionEnNumero = opciones.dichoEnNumero ?? porOmision.dichoEnNumero
  if (!Number.isFinite(proporcionEnNumero) || proporcionEnNumero < 0 || proporcionEnNumero > 1) {
    throw new RangeError('«dichoEnNumero» va de 0 a 1.')
  }

  const confianzaBase = opciones.confianzaDelTranscriptor ?? porOmision.confianzaDelTranscriptor
  if (!Number.isFinite(confianzaBase) || confianzaBase < 0 || confianzaBase > 1) {
    throw new RangeError('«confianzaDelTranscriptor» va de 0 a 1.')
  }

  const fallas = resolverFallas(opciones.fallas)
  const azar = crearAzar(semilla)

  const guion = sesion.guion
  const pasaron = guion
    .map((animal, indice) => (esDicho(animal) ? indice : -1))
    .filter((indice) => indice >= 0)

  /** Solo los que se dicen pueden sufrir una falla de lo dicho. */
  const conDigitos = pasaron.filter((indice) => {
    const animal = guion[indice]
    return animal !== undefined && digitosDelArete(animal.arete) !== null
  })

  /**
   * La tasa de una falla para un animal, según su temperamento (R-78).
   *
   * Un animal bravo no se deja manejar y el vaquero lo dice tarde o no lo
   * alcanza a decir. La tasa del nivel es la de un animal tranquilo; con el
   * temperamento se acumula `1 - (1 - tasa)^factor`, que deja el cero en cero y
   * el uno en uno. El temperamento no inventa fallas donde el nivel no las
   * tiene: con las tasas en cero la transcripción sigue siendo perfecta.
   */
  const tasaConTemperamento = (tasa: number, indice: number): number => {
    if (tasa <= 0) {
      return 0
    }
    if (tasa >= 1) {
      return 1
    }
    const temperamento: Temperamento = guion[indice]?.temperamento ?? 1
    return 1 - (1 - tasa) ** factorDeTemperamento(temperamento)
  }

  const disponibles = new Set<number>(conDigitos)

  /**
   * Elige a quién le toca la falla, con más peso para los animales bravos.
   *
   * La cantidad sale de la tasa media del grupo, para que el hato bravo tenga
   * fallas de más y no las mismas que el tranquilo; el sorteo pondera por
   * temperamento, para que la falla caiga en el animal que la provoca.
   */
  const tomar = (tasa: number): number[] => {
    const candidatos = [...disponibles]
    if (candidatos.length === 0 || tasa <= 0) {
      return []
    }
    const media =
      candidatos.reduce((suma, indice) => suma + tasaConTemperamento(tasa, indice), 0) /
      candidatos.length
    const cantidad = cuantos(media, candidatos.length)
    const elegidos = [
      ...elegirPonderado(
        cantidad,
        candidatos,
        (indice) => tasaConTemperamento(tasa, indice),
        azar,
      ),
    ]
    for (const indice of elegidos) {
      disponibles.delete(indice)
    }
    return elegidos
  }

  /**
   * Un arete tardío necesita que después haya otro animal que ya subió: la
   * falla es que se dice cuando el siguiente ya está arriba, no que se retrase
   * nada al final de la sesión.
   */
  const candidatosTarde = [...disponibles].filter((indice) => {
    const siguiente = guion[indice + 1]
    return siguiente !== undefined && siguiente.subioEn !== null
  })
  const cuantosTarde =
    candidatosTarde.length === 0
      ? 0
      : cuantos(
          candidatosTarde.reduce(
            (suma, indice) => suma + tasaConTemperamento(fallas.dichoTarde, indice),
            0,
          ) / candidatosTarde.length,
          candidatosTarde.length,
        )
  const elegidosTarde = [
    ...elegirPonderado(
      cuantosTarde,
      candidatosTarde,
      (indice) => tasaConTemperamento(fallas.dichoTarde, indice),
      azar,
    ),
  ]
  for (const indice of elegidosTarde) {
    disponibles.delete(indice)
  }

  const omitidos = new Set(tomar(fallas.areteOmitido))
  const malOidos = new Set(tomar(fallas.digitoMalOido))
  const repetidos = new Set(tomar(fallas.areteRepetido))
  const conRuido = new Set(tomar(fallas.ruidoDeFondo))
  const tardios = new Set(elegidosTarde)

  const lecturas: LecturaTranscrita[] = []
  const lineas: LineaDeTranscripcion[] = []
  let dichasEnNumero = 0

  const decir = (
    texto: string,
    ms: number,
    confianza: number,
  ): void => {
    lecturas.push({ ocurridoEn: instanteDe(ms), texto, confianza })
  }

  guion.forEach((animal, indice) => {
    const fallasDelAnimal: FallaDeTranscripcion[] = []
    const subioEn = animal.subioEn

    if (subioEn === null) {
      fallasDelAnimal.push('no-paso')
      lineas.push({
        animalId: animal.animalId,
        areteDeLaVerdad: animal.arete,
        areteDicho: null,
        dichoEn: null,
        subioEn: null,
        fallas: fallasDelAnimal,
        lecturas: 0,
      })
      return
    }

    if (animal.consumidoPor !== null) {
      /** Subió junto con otro animal: no hubo arete propio que decir. */
      lineas.push({
        animalId: animal.animalId,
        areteDeLaVerdad: animal.arete,
        areteDicho: null,
        dichoEn: null,
        subioEn,
        fallas: ['no-paso'],
        lecturas: 0,
      })
      return
    }

    const digitos = digitosDelArete(animal.arete)

    if (digitos === null) {
      /** Sin dígitos no hay número que decir: la línea trae texto sin número. */
      const ms = instanteValido(subioEn) + desfase + azar.entero(0, temblor)
      decir(TEXTO_SIN_NUMERO, ms, Math.min(confianzaBase, 0.5))
      lineas.push({
        animalId: animal.animalId,
        areteDeLaVerdad: animal.arete,
        areteDicho: null,
        dichoEn: instanteDe(ms),
        subioEn,
        fallas: ['arete-sin-numero'],
        lecturas: 1,
      })
      return
    }

    if (omitidos.has(indice)) {
      lineas.push({
        animalId: animal.animalId,
        areteDeLaVerdad: animal.arete,
        areteDicho: null,
        dichoEn: null,
        subioEn,
        fallas: ['arete-omitido'],
        lecturas: 0,
      })
      return
    }

    const conGuia = azar.entero(0, 2) > 0
    const enNumero = azar.siguiente() < proporcionEnNumero

    let texto: string
    let areteDicho: string

    if (malOidos.has(indice)) {
      const mal = textoConDigitoMalOido(digitos, enNumero, conGuia, azar)
      texto = mal.texto
      areteDicho = mal.digitos
      fallasDelAnimal.push('digito-mal-oido')
    } else {
      texto = textoDelArete(digitos, enNumero, conGuia)
      areteDicho = digitos
      if (enNumero && digitos.length <= 3 && !digitos.startsWith('0')) {
        dichasEnNumero += 1
      }
    }

    if (conRuido.has(indice)) {
      texto = agregarRuido(texto, azar)
      fallasDelAnimal.push('ruido-de-fondo')
    }

    let ms = instanteValido(subioEn) + desfase + azar.entero(0, temblor)

    if (tardios.has(indice)) {
      const siguiente = guion[indice + 1]
      if (siguiente !== undefined && siguiente.subioEn !== null) {
        ms = instanteValido(siguiente.subioEn) + retraso
        fallasDelAnimal.push('dicho-tarde')
      }
    }

    const confianza = conRuido.has(indice) ? Math.min(confianzaBase, 0.7) : confianzaBase
    decir(texto, ms, confianza)
    let cuantas = 1

    if (repetidos.has(indice)) {
      /** El mismo arete otra vez, unos segundos después: el emparejador lo marca. */
      const repeticion = ms + 900
      decir(texto, repeticion, confianza)
      fallasDelAnimal.push('arete-repetido')
      cuantas = 2
    }

    lineas.push({
      animalId: animal.animalId,
      areteDeLaVerdad: animal.arete,
      areteDicho,
      dichoEn: instanteDe(ms),
      subioEn,
      fallas: fallasDelAnimal,
      lecturas: cuantas,
    })
  })

  /** Las líneas se entregan en el orden en que el transcriptor las soltó. */
  const ordenadas = [...lecturas].sort((a, b) => {
    const diferencia = instanteValido(a.ocurridoEn) - instanteValido(b.ocurridoEn)
    return diferencia !== 0 ? diferencia : a.texto.localeCompare(b.texto)
  })

  return {
    inicio: sesion.inicio,
    fin: sesion.fin,
    lecturas: ordenadas,
    guion: lineas,
    fallas,
    dichasEnNumero,
  }
}
