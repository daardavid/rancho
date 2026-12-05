import { z } from 'zod'

import { calidadDePesoSchema, kilosConTresDecimalesSchema } from '@rancho/api-contracts'

import { UNIDADES_DE_PESO } from './kilos'

/**
 * Un peso ya leído de un indicador: el `WeightMeasurement` de
 * [integrations.md](../../docs/architecture/integrations.md), sin marca.
 *
 * - `kilos` es texto con tres decimales, igual que la columna `numeric(12,3)`.
 * - `unidadOriginal` y `magnitudOriginal` guardan lo que el aparato dijo, para
 *   que una lectura en libras se pueda volver a revisar sin recalcular.
 * - `ocurridoEn` es el instante en que se leyó, no el día del rancho.
 * - `estable` dice si el indicador ya se congeló. Una lectura inestable no es
 *   un peso y no se entrega como tal.
 * - `tipoDePeso` es `'neto'`, `'bruto'` o `null`; `null` es «el indicador no
 *   lo dice», que es distinto de decir que es neto.
 * - `referenciaInstrumento` es opaca: un puerto, un nombre local, lo que el
 *   adaptador entienda. El dominio no conoce marcas.
 * - `origen` dice por dónde llegó. `'pantalla'` es la lectura por cámara, que
 *   es `observed` aunque el indicador marque estable ([ADR-020](../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)).
 */

export const ORIGENES_DE_LECTURA = ['conexion-de-datos', 'pantalla'] as const
export type OrigenDeLectura = (typeof ORIGENES_DE_LECTURA)[number]

export const TIPOS_DE_PESO = ['neto', 'bruto'] as const
export type TipoDePeso = (typeof TIPOS_DE_PESO)[number]

const instanteSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)

const LARGO_MAXIMO_DE_REFERENCIA = 200
const LARGO_MAXIMO_DE_MAGNITUD = 40

export const lecturaDePesoSchema = z
  .strictObject({
    kilos: kilosConTresDecimalesSchema,
    unidadOriginal: z.enum(UNIDADES_DE_PESO),
    magnitudOriginal: z.string().min(1).max(LARGO_MAXIMO_DE_MAGNITUD),
    ocurridoEn: instanteSchema,
    estable: z.boolean(),
    tipoDePeso: z.enum(TIPOS_DE_PESO).nullable(),
    referenciaInstrumento: z.string().min(1).max(LARGO_MAXIMO_DE_REFERENCIA),
    calidad: calidadDePesoSchema,
    origen: z.enum(ORIGENES_DE_LECTURA),
  })
  .superRefine((lectura, contexto) => {
    /**
     * La regla de calidad, en un solo lugar: solo una lectura estable que
     * llegó por conexión de datos es `measured`. Todo lo demás no puede
     * presentarse como medido, y un peso medido no puede nacer sin conexión de
     * datos.
     */
    const puedeSerMedido = lectura.origen === 'conexion-de-datos' && lectura.estable

    if (lectura.calidad === 'measured' && !puedeSerMedido) {
      contexto.addIssue({
        code: 'custom',
        path: ['calidad'],
        message: 'Solo una lectura estable llegada por conexión de datos es measured.',
      })
    }

    if (lectura.calidad !== 'measured' && puedeSerMedido) {
      contexto.addIssue({
        code: 'custom',
        path: ['calidad'],
        message: 'Una lectura estable de una conexión de datos se guarda como measured.',
      })
    }
  })

export type LecturaDePeso = z.infer<typeof lecturaDePesoSchema>

export type EntradaDeLectura = {
  readonly kilos: string
  readonly unidadOriginal: (typeof UNIDADES_DE_PESO)[number]
  readonly magnitudOriginal: string
  readonly ocurridoEn: string
  readonly estable: boolean
  readonly tipoDePeso: TipoDePeso | null
  readonly referenciaInstrumento: string
  readonly origen: OrigenDeLectura
}

/**
 * Arma el hecho normalizado y le pone la calidad que le toca. El adaptador no
 * elige la calidad: la lectura estable de un cable es `measured`, y una
 * lectura por pantalla es `observed`.
 */
export function crearLecturaDePeso(entrada: EntradaDeLectura): LecturaDePeso {
  const calidad =
    entrada.origen === 'conexion-de-datos' && entrada.estable ? 'measured' : 'observed'

  return lecturaDePesoSchema.parse({ ...entrada, calidad })
}
