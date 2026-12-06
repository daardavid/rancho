import { readFileSync } from 'node:fs'

import { z } from 'zod'

import { RecursosInvalidosError } from './errores.ts'
import { esLicenciaPermitida, LICENCIAS_PERMITIDAS } from './licencias.ts'

/**
 * Lista versionada de recursos descargables del laboratorio
 * ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 * Los recursos pesados no entran a git; esta lista sí.
 *
 * `url` y `huella` pueden quedar en `null` mientras no se conocen. Una URL sin
 * huella es un recurso que David ya ubicó y que se completa con
 * `npm run sim:recursos -- --fijar <id>`; hasta entonces queda pendiente. Una
 * huella sin URL no sirve para nada y se rechaza.
 */

export const TIPOS_RECURSO = [
  '3d',
  'fotos',
  'modelos',
  'basculas',
  'herramientas',
] as const

export type TipoRecurso = (typeof TIPOS_RECURSO)[number]

/** El id también se usa como nombre de carpeta: sin rutas ni mayúsculas. */
export const PATRON_ID_RECURSO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** La versión también se usa como nombre de carpeta. */
export const PATRON_VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export const PATRON_HUELLA_SHA256 = /^[a-fA-F0-9]{64}$/

const esquemaUrlHttp = (mensaje: string) =>
  z
    .url(mensaje)
    .refine(
      (valor) => /^https?:\/\//i.test(valor),
      'Usa una URL http o https.',
    )

const esquemaRecurso = z
  .strictObject({
    id: z
      .string()
      .regex(
        PATRON_ID_RECURSO,
        'Usa minúsculas, números y guiones; por ejemplo "farm-animals".',
      ),
    tipo: z.enum(TIPOS_RECURSO, {
      error: `Tipo de recurso desconocido. Valores: ${TIPOS_RECURSO.join(', ')}.`,
    }),
    version: z
      .string()
      .regex(
        PATRON_VERSION,
        'Usa letras, números, punto, guion o guion bajo; por ejemplo "1.0.0".',
      ),
    url: esquemaUrlHttp('Debe ser una URL http(s) válida.').nullable(),
    licencia: z.string().min(1, 'No puede estar vacía.'),
    huella: z
      .string()
      .regex(PATRON_HUELLA_SHA256, 'Usa 64 caracteres hexadecimales.')
      .nullable(),
    /** Página del recurso cuando se conoce, aunque el zip directo no. */
    pagina: esquemaUrlHttp('Debe ser una URL http(s) válida.').optional(),
    nota: z.string().min(1, 'No puede estar vacía.').optional(),
  })
  .superRefine((recurso, contexto) => {
    if (!esLicenciaPermitida(recurso.licencia)) {
      contexto.addIssue({
        code: 'custom',
        path: ['licencia'],
        message:
          `Licencia no permitida: «${recurso.licencia}». ` +
          `Permitidas: ${LICENCIAS_PERMITIDAS.join(', ')}.`,
      })
    }
    if (recurso.huella !== null && recurso.url === null) {
      contexto.addIssue({
        code: 'custom',
        path: ['huella'],
        message:
          'Una huella sin URL no sirve: pon también la URL directa del recurso.',
      })
    }
  })

export const esquemaListaRecursos = z
  .strictObject({
    version: z.literal(1),
    recursos: z.array(esquemaRecurso).min(1, 'La lista no puede estar vacía.'),
  })
  .superRefine((lista, contexto) => {
    const vistos = new Set<string>()
    lista.recursos.forEach((recurso, indice) => {
      if (vistos.has(recurso.id)) {
        contexto.addIssue({
          code: 'custom',
          path: ['recursos', indice, 'id'],
          message: `Id repetido: «${recurso.id}».`,
        })
      }
      vistos.add(recurso.id)
    })
  })

export type Recurso = z.infer<typeof esquemaRecurso>
export type ListaRecursos = z.infer<typeof esquemaListaRecursos>

/** Convierte los errores de Zod en una línea que nombra cada campo. */
export function describirErrores(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const campo =
        issue.path.length > 0 ? issue.path.map(String).join('.') : '(recursos)'
      return `${campo}: ${issue.message}`
    })
    .join('; ')
}

/** Valida la lista, o lanza un error que dice qué campo falla. */
export function validarListaRecursos(datos: unknown): ListaRecursos {
  const resultado = esquemaListaRecursos.safeParse(datos)
  if (!resultado.success) {
    throw new RecursosInvalidosError(
      `Lista de recursos inválida: ${describirErrores(resultado.error)}`,
    )
  }
  return resultado.data
}

/** Lee y valida `recursos.json`. */
export function cargarListaRecursos(archivo: string): ListaRecursos {
  let texto: string
  try {
    texto = readFileSync(archivo, 'utf8')
  } catch (error) {
    throw new RecursosInvalidosError(
      `No se pudo leer la lista de recursos «${archivo}»: ${mensajeDeError(error)}`,
    )
  }

  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch (error) {
    throw new RecursosInvalidosError(
      `La lista de recursos «${archivo}» no es JSON válido: ${mensajeDeError(error)}`,
    )
  }
  return validarListaRecursos(datos)
}

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
