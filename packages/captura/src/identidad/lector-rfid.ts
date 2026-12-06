import {
  crearLecturaDeIdentidad,
  type LecturaDeIdentidad,
} from './identidad'

/**
 * Lector de un bastón de aretes electrónicos (R-62).
 *
 * Un bastón RFID de manga no manda un peso ni un protocolo complicado: manda
 * una línea de texto con el número del arete electrónico y su final de línea,
 * como si fuera un teclado. El número es el de ISO 11784: tres dígitos de país
 * y doce del número nacional —para México, país 484—, con el espacio entre los
 * dos opcional según el aparato.
 *
 * Este lector entiende esa línea y entrega `LecturaDeIdentidad` con fuente
 * `rfid`. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Reglas que este archivo no deja romper:
 *
 * - **La basura no da arete.** Una línea vacía, con letras, con el número
 *   cortado o con dígitos de más devuelve su motivo; nunca un arete a medias.
 *   Un arete inventado es peor que un peso sin animal.
 * - **El espacio es del aparato, no del número.** `484 000123456789` y
 *   `484000123456789` son el mismo arete: se guardan los quince dígitos y el
 *   texto original conserva la línea tal como llegó, para poder auditarla.
 * - **No se completa ni se recorta ningún dígito.** Los ceros de la izquierda
 *   se quedan; un número que llegó cortado no se rellena.
 * - **Este lector no dice qué animal es.** Emparejar el arete con el peso es
 *   del emparejador (R-61); qué animal del hato lleva ese chip y cómo se
 *   relaciona con el arete SINIIGA es pregunta abierta (`OQ-ID-001`) y este
 *   archivo no la contesta.
 */

/** Los dígitos de país de un número ISO 11784. */
export const DIGITOS_DE_PAIS_DEL_CHIP = 3

/** Los dígitos del número nacional de un arete electrónico. */
export const DIGITOS_NACIONALES_DEL_CHIP = 12

/** Los quince dígitos de un arete electrónico, sin el espacio del aparato. */
export const LARGO_DE_NUMERO_DE_CHIP = DIGITOS_DE_PAIS_DEL_CHIP + DIGITOS_NACIONALES_DEL_CHIP

/**
 * Los motivos por los que una línea del bastón **no** da una identidad.
 *
 * No son errores del producto: son la respuesta honesta cuando la lectura no
 * se entiende. `linea-incompleta` solo la produce el ensamblador de
 * `crearLectorDeBaston`, cuando la conexión se corta con una línea a medias.
 */
export const MOTIVOS_DE_LECTURA_DE_RFID = [
  /** El bastón mandó una línea en blanco. */
  'linea-vacia',
  /** La conexión se cortó con una línea empezada y sin final. */
  'linea-incompleta',
  /** La línea trae algo que no es el número: letras, guiones o dos espacios. */
  'caracteres-invalidos',
  /** El número llegó con menos de quince dígitos: la lectura se cortó. */
  'digitos-de-menos',
  /** El número llegó con más de quince dígitos. */
  'digitos-de-mas',
  /** La línea es tan larga que no es la de un bastón. */
  'demasiado-larga',
] as const

export type MotivoDeLecturaDeRfid = (typeof MOTIVOS_DE_LECTURA_DE_RFID)[number]

export type ResultadoDeLecturaDeRfid =
  | { readonly ok: true; readonly lectura: LecturaDeIdentidad }
  | { readonly ok: false; readonly motivo: MotivoDeLecturaDeRfid; readonly detalle: string }

export type OpcionesDeLecturaDeRfid = {
  /**
   * La confianza que reporta el bastón, de 0 a 1. Por omisión 1: un bastón no
   * suele decir cuánto duda y una lectura limpia es lo que manda. El emulador
   * del laboratorio la baja cuando quiere probar una lectura dudosa.
   */
  readonly confianzaDelBaston?: number
}

/** Tres dígitos de país, un espacio opcional y el número nacional, que puede llegar corto. */
const PATRON_DE_LINEA = /^(\d{3}) ?(\d*)$/

/** Los finales de línea de un aparato no son parte del número. */
const FIN_DE_LINEA = /[\r\n]+$/

/** Una línea de bastón no pasa de aquí; más que esto ya no es una lectura. */
const LARGO_MAXIMO_DE_LINEA = 200

function sinOrillas(texto: string): string {
  return texto.replace(FIN_DE_LINEA, '').trim()
}

/**
 * Lee una línea del bastón y entrega la identidad, o el motivo por el que no
 * hay arete.
 *
 * El texto puede traer o no su final de línea; las orillas en blanco se
 * ignoran porque son del puerto, no del número. Lo que sí importa es que el
 * número venga completo: quince dígitos entre país y número nacional.
 *
 * Ojo: esta función no sabe si al bastón le quedan dígitos por mandar. Si el
 * texto viene de un puerto en pedazos, quien junta las líneas es
 * `crearLectorDeBaston`.
 *
 * Tampoco revisa el código de país. México es 484 y el emulador del laboratorio
 * solo produce ese, pero un bastón puede leer un animal que entró de otro país y
 * no hay una regla aceptada de qué códigos valen en Balancán: rechazarlos aquí
 * sería inventarla. Lo que sí se exige es que el número venga completo, que es
 * lo que separa una lectura de basura.
 */
export function leerIdentidadDeRfid(
  texto: string,
  ocurridoEn: string,
  opciones: OpcionesDeLecturaDeRfid = {},
): ResultadoDeLecturaDeRfid {
  const confianza = opciones.confianzaDelBaston ?? 1
  if (!Number.isFinite(confianza) || confianza < 0 || confianza > 1) {
    throw new RangeError('«confianzaDelBaston» va de 0 a 1.')
  }

  const linea = sinOrillas(texto)
  if (linea.length === 0) {
    return {
      ok: false,
      motivo: 'linea-vacia',
      detalle: 'El bastón mandó una línea vacía: no hay arete que leer.',
    }
  }

  if (linea.length > LARGO_MAXIMO_DE_LINEA) {
    return {
      ok: false,
      motivo: 'demasiado-larga',
      detalle: `La línea tiene ${linea.length} caracteres; una lectura de bastón no pasa de ${LARGO_MAXIMO_DE_LINEA}.`,
    }
  }

  const partes = PATRON_DE_LINEA.exec(linea)
  if (partes === null) {
    return {
      ok: false,
      motivo: 'caracteres-invalidos',
      detalle:
        `«${linea}» no es un número de arete electrónico: se esperan los tres dígitos del país, ` +
        'un espacio opcional y los doce del número.',
    }
  }

  const pais = partes[1] ?? ''
  const nacional = partes[2] ?? ''
  const digitos = pais.length + nacional.length

  if (digitos < LARGO_DE_NUMERO_DE_CHIP) {
    return {
      ok: false,
      motivo: 'digitos-de-menos',
      detalle:
        `La lectura trae ${digitos} dígitos y un arete electrónico trae ${LARGO_DE_NUMERO_DE_CHIP}: ` +
        'llegó cortada y no se completa por su cuenta.',
    }
  }

  if (digitos > LARGO_DE_NUMERO_DE_CHIP) {
    return {
      ok: false,
      motivo: 'digitos-de-mas',
      detalle:
        `La lectura trae ${digitos} dígitos y un arete electrónico trae ${LARGO_DE_NUMERO_DE_CHIP}: ` +
        'no se sabe dónde termina el número.',
    }
  }

  const lectura = crearLecturaDeIdentidad({
    arete: `${pais}${nacional}`,
    fuente: 'rfid',
    ocurridoEn,
    confianza,
    textoOriginal: linea,
  })

  return { ok: true, lectura }
}

/** Lo que el ensamblador le pasa a cada línea: cuándo llegó el pedazo. */
export type OpcionesDelLectorDeBaston = OpcionesDeLecturaDeRfid

/**
 * Junta los pedazos que manda el puerto y entrega una lectura por línea
 * completa.
 *
 * Un puerto serial entrega los bytes como llegan: media línea, dos líneas
 * juntas o un `\r` y su `\n` en pedazos distintos. El ensamblador guarda lo que
 * falta y solo entrega cuando ve el final de línea; lo que quede a medias al
 * cerrar la conexión sale de `terminar` como `linea-incompleta`, nunca como
 * arete.
 *
 * No usa reloj: el instante de cada lectura lo pone el pedazo en que llegó la
 * línea, así que la misma entrada da la misma salida.
 */
export type LectorDeBaston = {
  /** Los pedazos de texto que llegaron, con el instante en que llegaron. */
  readonly empujar: (texto: string, ocurridoEn: string) => readonly ResultadoDeLecturaDeRfid[]
  /** Cierra la conexión: lo que quedó sin final de línea sale como incompleto. */
  readonly terminar: () => readonly ResultadoDeLecturaDeRfid[]
}

/** Cuánto espera una lectura de identidad a que llegue su final de línea. */
const MAXIMO_DE_LO_PENDIENTE = 4096

export function crearLectorDeBaston(
  opciones: OpcionesDelLectorDeBaston = {},
): LectorDeBaston {
  let pendiente = ''

  const siguienteFinDeLinea = (texto: string): number => {
    for (let indice = 0; indice < texto.length; indice += 1) {
      const caracter = texto[indice]
      if (caracter === '\n' || caracter === '\r') {
        return indice
      }
    }
    return -1
  }

  return {
    empujar(texto, ocurridoEn) {
      pendiente += texto
      const resultados: ResultadoDeLecturaDeRfid[] = []

      let fin = siguienteFinDeLinea(pendiente)
      while (fin >= 0) {
        /**
         * Un `\r` en el último lugar puede ser la mitad de un `\r\n`: se espera
         * al siguiente pedazo para no inventar una línea vacía en medio.
         */
        if (pendiente[fin] === '\r' && fin === pendiente.length - 1) {
          break
        }

        const linea = pendiente.slice(0, fin)
        const salto = pendiente[fin] === '\r' && pendiente[fin + 1] === '\n' ? 2 : 1
        pendiente = pendiente.slice(fin + salto)

        /** Las líneas en blanco son del aparato, no una lectura que falló. */
        if (linea.trim().length > 0) {
          resultados.push(leerIdentidadDeRfid(linea, ocurridoEn, opciones))
        }

        fin = siguienteFinDeLinea(pendiente)
      }

      /**
       * Una conexión que manda basura sin final de línea no puede crecer sin
       * límite: lo pendiente se corta y la lectura sale como incompleta.
       */
      if (pendiente.length > MAXIMO_DE_LO_PENDIENTE) {
        const resto = pendiente.trim()
        pendiente = ''
        resultados.push({
          ok: false,
          motivo: 'linea-incompleta',
          detalle:
            `La conexión acumuló ${resto.length} caracteres sin un final de línea: ` +
            'no hay una lectura que se pueda dar por buena.',
        })
      }

      return resultados
    },

    terminar() {
      const resto = pendiente
      pendiente = ''
      if (resto.trim().length === 0) {
        return []
      }
      return [
        {
          ok: false,
          motivo: 'linea-incompleta',
          detalle:
            `La conexión se cerró con «${resto.trim()}» a medias: sin final de línea no se sabe ` +
            'si el número estaba completo.',
        },
      ]
    },
  }
}
