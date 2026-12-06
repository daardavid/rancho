import { z } from 'zod'

/**
 * La identidad del animal dentro de una sesión de pesaje (R-60).
 *
 * Llega por voz —el arete dicho en voz alta y después transcrito— o por un
 * bastón RFID, y se empareja con el peso por la hora. Ver INC-013 y
 * [ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md).
 *
 * Dos reglas que este archivo no deja romper:
 *
 * - **El arete se guarda tal como se dijo**, como texto. No se completa ningún
 *   dígito que no se dijo, no se recortan los ceros de la izquierda y no se
 *   decide cuántos dígitos tiene un arete oficial: la pregunta del SINIIGA
 *   (`OQ-ID-001` en [open-questions.md](../../../../docs/domain/open-questions.md))
 *   sigue abierta y este paquete no la cierra.
 * - **La identidad nunca se inventa.** Una lectura solo existe cuando alguien
 *   dijo un arete (o un aparato lo leyó). Un peso sin lectura queda sin animal
 *   y lo marca la tarea que empareja (R-61); aquí no hay «arete desconocido».
 */

/** Por dónde llegó la identidad. */
export const FUENTES_DE_IDENTIDAD = ['voz', 'rfid'] as const
export type FuenteDeIdentidad = (typeof FUENTES_DE_IDENTIDAD)[number]

/**
 * Los motivos por los que un texto **no** da una identidad. No son errores del
 * producto: son la respuesta honesta cuando el arete no se oyó claro.
 */
export const MOTIVOS_DE_IDENTIDAD_NO_LEIDA = [
  'texto-vacio',
  'sin-numero',
  'ambiguo',
  'correccion',
  'demasiado-largo',
] as const
export type MotivoDeIdentidadNoLeida = (typeof MOTIVOS_DE_IDENTIDAD_NO_LEIDA)[number]

/** Un arete no es largo; 40 caracteres deja lugar a un número con prefijo. */
export const LARGO_MAXIMO_DE_ARETE = 40

/** Una frase dicha en voz alta cabe de sobra en 2000 caracteres. */
export const LARGO_MAXIMO_DE_TEXTO_ORIGINAL = 2000

const instanteSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)

/**
 * Un arete no lleva espacios ni saltos en las orillas. Adentro puede haber
 * cualquier cosa: el día que el rancho diga un arete con letras, cabe.
 */
const PATRON_ARETE = /^\S(?:[^\n\r]*\S)?$/

export const lecturaDeIdentidadSchema = z.strictObject({
  /** El arete tal como se dijo o se leyó, sin completar ni recortar nada. */
  arete: z
    .string()
    .min(1)
    .max(LARGO_MAXIMO_DE_ARETE)
    .regex(PATRON_ARETE, 'El arete no puede llevar espacios ni saltos de línea en las orillas.'),
  fuente: z.enum(FUENTES_DE_IDENTIDAD),
  /** El instante en que se dijo o se leyó, no el día del rancho. */
  ocurridoEn: instanteSchema,
  /** Qué tan seguro está el transcriptor o el bastón, de 0 a 1. */
  confianza: z.number().min(0).max(1),
  /** La frase del transcriptor o la línea del bastón, sin tocar. */
  textoOriginal: z.string().min(1).max(LARGO_MAXIMO_DE_TEXTO_ORIGINAL),
})

export type LecturaDeIdentidad = z.infer<typeof lecturaDeIdentidadSchema>

export type EntradaDeIdentidad = {
  readonly arete: string
  readonly fuente: FuenteDeIdentidad
  readonly ocurridoEn: string
  readonly confianza: number
  readonly textoOriginal: string
}

/**
 * Arma una lectura de identidad ya validada.
 *
 * El lector de voz y el de RFID no guardan su propia copia de la forma: pasan
 * por aquí y un arete con espacios en las orillas, una confianza de 1.2 o un
 * instante mal formado se rechazan en el mismo lugar.
 */
export function crearLecturaDeIdentidad(entrada: EntradaDeIdentidad): LecturaDeIdentidad {
  return lecturaDeIdentidadSchema.parse(entrada)
}
