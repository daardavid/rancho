import { z } from 'zod'

/**
 * Contratos de la ficha y de sus marcas.
 *
 * El rancho no viaja en el cuerpo: sale de la sesión. No hay campo de
 * porcentaje ni de parte. «a la parte» es un valor de tenencia. Los códigos
 * de sexo, categoría, tenencia, participación y marca son los de la tarea.
 *
 * Los largos son un tope del campo, no una regla del rancho.
 */

export const LARGO_MAXIMO_NOMBRE = 200
export const LARGO_MAXIMO_NOTA = 2000
export const LARGO_MAXIMO_MOTIVO = 2000
export const LARGO_MAXIMO_MARCA = 80
/** Texto libre corto: la causa de la muerte se anota como se dijo, no es un catálogo. */
export const LARGO_MAXIMO_CAUSA_DE_MUERTE = 200

export const sexoSchema = z.enum(['female', 'male', 'unknown'])
export const categoriaSchema = z.enum(['calf', 'cow', 'bull', 'other', 'unknown'])
export const tenenciaSchema = z.enum(['ranch', 'a_la_parte', 'third_party', 'unknown'])
export const participacionEconomicaSchema = z.enum(['known', 'partially_known', 'unknown'])
export const tipoDeMarcaSchema = z.enum(['siniiga', 'other'])
export const estadoDeMarcaSchema = z.enum(['active', 'replaced', 'lost'])
export const motivoDeSalidaSchema = z.enum([
  'sale',
  'death',
  'confirmed_missing',
  'other',
  'unknown',
])
export const campoDeFichaSchema = z.enum([
  'nombre',
  'sexo',
  'categoria',
  'detalleCategoria',
  'tenencia',
  'participacionEconomica',
  'notaDelArreglo',
  'nota',
])

const nombreSchema = z.string().trim().min(1).max(LARGO_MAXIMO_NOMBRE)
const notaSchema = z.string().trim().min(1).max(LARGO_MAXIMO_NOTA)
const motivoSchema = z.string().trim().min(1).max(LARGO_MAXIMO_MOTIVO)
const valorDeMarcaSchema = z.string().trim().min(1).max(LARGO_MAXIMO_MARCA)

/**
 * De qué murió, en palabras del dueño. No hay catálogo de enfermedades.
 *
 * Son tres estados distintos y se guardan distintos: un texto, «No sé» dicho
 * a propósito, o nada anotado (`null`). «No sé» no es una causa vacía: es un
 * hecho que alguien dijo.
 */
export const causaDeMuerteSchema = z.union([
  z.strictObject({ texto: z.string().trim().min(1).max(LARGO_MAXIMO_CAUSA_DE_MUERTE) }),
  z.strictObject({ noSeSabe: z.literal(true) }),
])

/** Día de calendario, sin hora. El 31 de febrero no pasa. */
export const diaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(esDiaReal, 'Día inválido')

const instanteSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)

/**
 * Quién registró (o corrigió) el hecho, tal como sale del servidor.
 *
 * Es la misma regla que `recordedBySchema` del núcleo: un texto con algo, sin
 * espacios de sobra. No se exige UUID porque en la primera etapa es la cuenta
 * del propietario y más adelante puede no ser un id; el contrato de salida no
 * decide eso. Lo que sí es un id es el animal, la marca y la sesión.
 */
export const registradoPorSchema = z.string().trim().min(1)

export const registrarAnimalSchema = z
  .strictObject({
    commandId: z.uuid(),
    id: z.uuid(),
    nombre: nombreSchema.optional(),
    sexo: sexoSchema.optional(),
    categoria: categoriaSchema.optional(),
    detalleCategoria: nombreSchema.optional(),
    tenencia: tenenciaSchema.optional(),
    participacionEconomica: participacionEconomicaSchema.optional(),
    notaDelArreglo: notaSchema.optional(),
    nota: notaSchema.optional(),
  })
  .superRefine((valor, ctx) => {
    if (valor.detalleCategoria !== undefined && valor.categoria !== 'other') {
      ctx.addIssue({
        code: 'custom',
        path: ['detalleCategoria'],
        message: 'El texto libre solo acompaña a la categoría other.',
      })
    }
  })

export const corregirAnimalSchema = z
  .strictObject({
    commandId: z.uuid(),
    version: z.number().int().nonnegative(),
    motivo: motivoSchema,
    nombre: nombreSchema.nullable().optional(),
    sexo: sexoSchema.optional(),
    categoria: categoriaSchema.optional(),
    detalleCategoria: nombreSchema.nullable().optional(),
    tenencia: tenenciaSchema.optional(),
    participacionEconomica: participacionEconomicaSchema.optional(),
    notaDelArreglo: notaSchema.nullable().optional(),
    nota: notaSchema.nullable().optional(),
  })
  .superRefine((valor, ctx) => {
    if (
      valor.detalleCategoria !== undefined &&
      valor.detalleCategoria !== null &&
      valor.categoria !== undefined &&
      valor.categoria !== 'other'
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['detalleCategoria'],
        message: 'El texto libre solo acompaña a la categoría other.',
      })
    }
  })

export const agregarMarcaSchema = z.strictObject({
  commandId: z.uuid(),
  marcaId: z.uuid(),
  tipo: tipoDeMarcaSchema,
  valor: valorDeMarcaSchema,
  desde: diaSchema.nullable().optional(),
})

export const reemplazarMarcaSchema = z.strictObject({
  commandId: z.uuid(),
  marcaId: z.uuid(),
  tipo: tipoDeMarcaSchema,
  valor: valorDeMarcaSchema,
  desde: diaSchema.nullable().optional(),
  cambiadaEl: diaSchema.nullable().optional(),
})

export const marcarPerdidaSchema = z.strictObject({
  commandId: z.uuid(),
  cambiadaEl: diaSchema.nullable().optional(),
})

export const consultaDeAnimalesSchema = z.strictObject({
  mark: valorDeMarcaSchema.optional(),
  estado: z.enum(['activos', 'salidas']).optional(),
})

/**
 * Dar de baja. `motivo` es la razón de la salida, no un precio ni una
 * reposición. `fecha` es el día en que se supo. `causaDeMuerte` solo
 * acompaña a `motivo: 'death'`: se rechaza con cualquier otro motivo.
 */
export const registrarSalidaSchema = z.strictObject({
  commandId: z.uuid(),
  version: z.number().int().nonnegative(),
  motivo: motivoDeSalidaSchema,
  fecha: diaSchema,
  nota: notaSchema.optional(),
  evidenciaId: z.uuid().nullable().optional(),
  causaDeMuerte: causaDeMuerteSchema.nullable().optional(),
})

/**
 * Corregir la salida. `motivo` es por qué se corrige. `activo: true` vuelve
 * a dejarlo en el hato y no se combina con un cambio de la salida.
 *
 * `causaDeMuerte` solo se manda cuando la salida queda como Muerte: un texto,
 * `{ noSeSabe: true }`, o `null` para dejarla sin anotar. Si el motivo deja de
 * ser Muerte, la causa se retira de la salida vigente y queda en la historia.
 */
export const corregirSalidaSchema = z
  .strictObject({
    commandId: z.uuid(),
    version: z.number().int().nonnegative(),
    motivo: motivoSchema,
    motivoDeSalida: motivoDeSalidaSchema.optional(),
    fecha: diaSchema.optional(),
    nota: notaSchema.nullable().optional(),
    evidenciaId: z.uuid().nullable().optional(),
    causaDeMuerte: causaDeMuerteSchema.nullable().optional(),
    activo: z.literal(true).optional(),
  })
  .superRefine((valor, ctx) => {
    if (valor.activo === true) {
      const mezcla =
        valor.motivoDeSalida !== undefined ||
        valor.fecha !== undefined ||
        valor.nota !== undefined ||
        valor.evidenciaId !== undefined ||
        valor.causaDeMuerte !== undefined
      if (mezcla) {
        ctx.addIssue({
          code: 'custom',
          path: ['activo'],
          message: 'Volver a activo no cambia la salida: la salida queda en la historia.',
        })
      }
    }
  })

export const salidaSchema = z.strictObject({
  motivo: motivoDeSalidaSchema,
  fecha: diaSchema,
  nota: notaSchema.nullable(),
  evidenciaId: z.uuid().nullable(),
  causaDeMuerte: causaDeMuerteSchema.nullable(),
})

export const correccionDeSalidaSchema = z.strictObject({
  motivoAnterior: motivoDeSalidaSchema,
  fechaAnterior: diaSchema,
  notaAnterior: notaSchema.nullable(),
  evidenciaIdAnterior: z.uuid().nullable(),
  causaDeMuerteAnterior: causaDeMuerteSchema.nullable(),
  motivo: motivoSchema,
  correctedBy: registradoPorSchema,
  correctedAt: instanteSchema,
})

export const marcaSchema = z.strictObject({
  id: z.uuid(),
  tipo: tipoDeMarcaSchema,
  valor: valorDeMarcaSchema,
  desde: diaSchema.nullable(),
  estado: estadoDeMarcaSchema,
  cambiadaEl: diaSchema.nullable(),
  recordedBy: registradoPorSchema,
  recordedAt: instanteSchema,
})

/**
 * Foto vigente para reconocer al animal.
 *
 * `evidenciaId` es la foto. `miniaturaId` es la que piden la lista y los
 * buscadores. Ninguna cambia un dato del animal ni vuelve nada medido.
 */
export const fotoDeIdentificacionSchema = z.strictObject({
  evidenciaId: z.uuid(),
  miniaturaId: z.uuid(),
  version: z.number().int().positive(),
})

/** Poner o cambiar la foto. `version` es la de la foto, cero si todavía no hay. */
export const ponerFotoSchema = z.strictObject({
  commandId: z.uuid(),
  version: z.number().int().nonnegative(),
  evidenciaId: z.uuid(),
  miniaturaId: z.uuid(),
})

export const fotoPuestaSchema = z.strictObject({
  animalId: z.uuid(),
  foto: fotoDeIdentificacionSchema,
  anterior: fotoDeIdentificacionSchema.nullable(),
})

export const fichaAnimalSchema = z.strictObject({
  id: z.uuid(),
  nombre: nombreSchema.nullable(),
  sexo: sexoSchema,
  categoria: categoriaSchema,
  detalleCategoria: nombreSchema.nullable(),
  tenencia: tenenciaSchema,
  participacionEconomica: participacionEconomicaSchema,
  notaDelArreglo: notaSchema.nullable(),
  nota: notaSchema.nullable(),
  activo: z.boolean(),
  salida: salidaSchema.nullable(),
  version: z.number().int().nonnegative(),
  recordedBy: registradoPorSchema,
  recordedAt: instanteSchema,
  marcas: z.array(marcaSchema),
  foto: fotoDeIdentificacionSchema.nullable(),
})

export const correccionSchema = z.strictObject({
  campo: campoDeFichaSchema,
  valorAnterior: z.string().nullable(),
  motivo: motivoSchema,
  correctedBy: registradoPorSchema,
  correctedAt: instanteSchema,
})

export const fichaConHistoriaSchema = fichaAnimalSchema.extend({
  correcciones: z.array(correccionSchema),
  correccionesDeSalida: z.array(correccionDeSalidaSchema),
})

export const listaDeAnimalesSchema = z.strictObject({
  animales: z.array(fichaAnimalSchema),
})

export const reemplazoDeMarcaSchema = z.strictObject({
  anterior: marcaSchema,
  nueva: marcaSchema,
})

export const codigoDeErrorDeAnimalSchema = z.enum([
  'cuerpo_invalido',
  'no_encontrado',
  'version_conflict',
  'idempotency_mismatch',
  'animal_ya_existe',
  'marca_ya_existe',
  'marca_siniiga_duplicada',
  'marca_no_activa',
  'marca_invalida',
  'correccion_vacia',
  'categoria_incoherente',
  'motivo_vacio',
  'dia_invalido',
  'texto_invalido',
  'ya_inactivo',
  'sin_salida',
  'salida_incoherente',
  'causa_sin_muerte',
  'evidencia_ajena',
])

export const errorDeAnimalSchema = z.strictObject({
  codigo: codigoDeErrorDeAnimalSchema,
})

export type PonerFoto = z.infer<typeof ponerFotoSchema>
export type FotoPuesta = z.infer<typeof fotoPuestaSchema>
export type FotoDeIdentificacion = z.infer<typeof fotoDeIdentificacionSchema>
export type CausaDeMuerte = z.infer<typeof causaDeMuerteSchema>
export type RegistrarAnimal = z.infer<typeof registrarAnimalSchema>
export type CorregirAnimal = z.infer<typeof corregirAnimalSchema>
export type RegistrarSalida = z.infer<typeof registrarSalidaSchema>
export type CorregirSalida = z.infer<typeof corregirSalidaSchema>
export type AgregarMarca = z.infer<typeof agregarMarcaSchema>
export type ReemplazarMarca = z.infer<typeof reemplazarMarcaSchema>
export type MarcarPerdida = z.infer<typeof marcarPerdidaSchema>
export type FichaAnimal = z.infer<typeof fichaAnimalSchema>
export type FichaConHistoria = z.infer<typeof fichaConHistoriaSchema>
export type ErrorDeAnimal = z.infer<typeof errorDeAnimalSchema>

function esDiaReal(valor: string): boolean {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
  if (coincidencia === null) {
    return false
  }
  const anio = Number(coincidencia[1])
  const mes = Number(coincidencia[2])
  const dia = Number(coincidencia[3])
  const fecha = new Date(Date.UTC(anio, mes - 1, dia))
  return (
    fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
  )
}
