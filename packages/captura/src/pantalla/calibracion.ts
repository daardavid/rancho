import { z } from 'zod'

import { UNIDADES_DE_PESO } from '../kilos'
import { esConvexo, type Cuadrilatero, type Punto } from './geometria'

/**
 * La calibración de la pantalla de un indicador (R-58).
 *
 * El celular va fijo en un soporte frente al indicador y la persona calibra una
 * sola vez: marca las cuatro esquinas de la zona de los dígitos, dice cuántas
 * posiciones tiene la pantalla y si es LED o de LCD. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * La calibración es un dato, no código: dice **dónde** está la pantalla, no qué
 * báscula es ni de quién es el peso.
 *
 * La región que dan las cuatro esquinas es la zona de los dígitos repartida en
 * partes iguales: las `digitos` posiciones se suponen del mismo ancho, como las
 * dibuja un indicador comercial, y el punto decimal vive adentro de la posición
 * que lo antecede.
 *
 * Los dos valores que la foto no puede decidir sola son el estilo y la unidad:
 * los dice la persona que calibra, que es quien ve el aparato. La unidad es
 * opcional, y sin ella se puede leer el número pero no se puede afirmar cuántos
 * kilos son: la unidad desconocida se queda desconocida y no se supone.
 */

export const ESTILOS_DE_PANTALLA = ['led', 'lcd'] as const
export type EstiloDePantalla = (typeof ESTILOS_DE_PANTALLA)[number]

/** Posiciones que admite una calibración. */
export const MINIMO_DE_DIGITOS = 1
export const MAXIMO_DE_DIGITOS = 10

const LARGO_MAXIMO_DE_NOMBRE = 60

const puntoSchema = z.strictObject({
  x: z.number().finite('la x de una esquina tiene que ser un número'),
  y: z.number().finite('la y de una esquina tiene que ser un número'),
})

/**
 * Las cuatro esquinas, empezando por la de arriba a la izquierda y siguiendo el
 * sentido de las manecillas: arriba-izquierda, arriba-derecha, abajo-derecha,
 * abajo-izquierda.
 */
const esquinasSchema = z.tuple([puntoSchema, puntoSchema, puntoSchema, puntoSchema])

export const calibracionDePantallaSchema = z.strictObject({
  /** Nombre del aparato o del soporte, para que la persona reconozca la suya. */
  nombre: z
    .string()
    .min(1, 'nombre no puede estar vacío')
    .max(LARGO_MAXIMO_DE_NOMBRE, `nombre no puede pasar de ${LARGO_MAXIMO_DE_NOMBRE} caracteres`)
    .optional(),
  /** Las cuatro esquinas de la zona de los dígitos, en píxeles de la foto. */
  esquinas: esquinasSchema,
  /** Cuántas posiciones tiene la pantalla, contadas de un borde al otro de la región. */
  digitos: z
    .number()
    .int('digitos debe ser un entero')
    .min(MINIMO_DE_DIGITOS, `digitos tiene que ser ${MINIMO_DE_DIGITOS} o más`)
    .max(MAXIMO_DE_DIGITOS, `digitos no puede pasar de ${MAXIMO_DE_DIGITOS}`),
  /**
   * LED enciende segmentos claros sobre fondo oscuro; LCD los apaga, oscuros
   * sobre fondo claro. Lo dice la persona que calibra; el lector revisa que la
   * foto concuerde y no adivina si no.
   */
  estilo: z.enum(ESTILOS_DE_PANTALLA, 'estilo debe ser led o lcd'),
  /** La unidad que muestra el aparato, si la persona la conoce. */
  unidad: z.enum(UNIDADES_DE_PESO, 'unidad debe ser kg o lb').optional(),
})

export type CalibracionDePantalla = z.infer<typeof calibracionDePantallaSchema>

export type ProblemaDeCalibracion = { readonly campo: string; readonly mensaje: string }

export type ResultadoDeValidacionDeCalibracion =
  | { readonly ok: true; readonly calibracion: CalibracionDePantalla }
  | { readonly ok: false; readonly problemas: readonly ProblemaDeCalibracion[] }

/** Las esquinas de una calibración, como cuadrilátero. */
export function esquinasDeCalibracion(calibracion: CalibracionDePantalla): Cuadrilatero {
  const [a, b, c, d] = calibracion.esquinas
  return [a, b, c, d] as unknown as Cuadrilatero
}

/**
 * Revisa una calibración y devuelve qué está mal, campo por campo, en vez de
 * lanzar con el primero: quien calibra necesita ver todo junto.
 */
export function validarCalibracion(valor: unknown): ResultadoDeValidacionDeCalibracion {
  const resultado = calibracionDePantallaSchema.safeParse(valor)
  if (!resultado.success) {
    return {
      ok: false,
      problemas: resultado.error.issues.map((problema) => ({
        campo: problema.path.length === 0 ? '(raíz)' : problema.path.join('.'),
        mensaje: problema.message,
      })),
    }
  }

  const calibracion = resultado.data
  const esquinas = esquinasDeCalibracion(calibracion)

  /**
   * Una región sin área, o un cuadrilátero que se cruza, no encierra la
   * pantalla: enderezarlo daría una imagen volteada y el lector creería ver
   * otro número. Es un error de quien calibra, no una lectura dudosa.
   */
  if (!esConvexo(esquinas)) {
    return {
      ok: false,
      problemas: [
        {
          campo: 'esquinas',
          mensaje:
            'las cuatro esquinas tienen que ir en orden (arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda) y no cruzarse',
        },
      ],
    }
  }

  return { ok: true, calibracion }
}

/** Igual que `validarCalibracion`, pero lanza con todos los problemas juntos. */
export function parsearCalibracion(valor: unknown): CalibracionDePantalla {
  const resultado = validarCalibracion(valor)
  if (!resultado.ok) {
    const detalle = resultado.problemas
      .map((problema) => `${problema.campo}: ${problema.mensaje}`)
      .join('; ')
    throw new RangeError(`La calibración no es válida. ${detalle}`)
  }
  return resultado.calibracion
}

/**
 * La forma de una posición: cuántas veces es más alta que ancha (`H / P`).
 *
 * Sale de la región calibrada, no de una constante: un soporte que ve la
 * pantalla de frente da la forma del aparato, y así las cajas de muestreo caen
 * en la barra de verdad y no en el borde del dígito.
 */
export function proporcionDeCelda(cuadrilatero: Cuadrilatero, digitos: number): number {
  const [arribaIzquierda, arribaDerecha, abajoDerecha, abajoIzquierda] = cuadrilatero
  const distancia = (a: Punto, b: Punto): number => Math.hypot(b.x - a.x, b.y - a.y)
  const ancho = (distancia(arribaIzquierda, arribaDerecha) + distancia(abajoIzquierda, abajoDerecha)) / 2
  const alto = (distancia(arribaIzquierda, abajoIzquierda) + distancia(arribaDerecha, abajoDerecha)) / 2
  if (ancho <= 0 || alto <= 0) {
    throw new RangeError('La región calibrada no tiene ancho o alto.')
  }
  return (alto * digitos) / ancho
}
