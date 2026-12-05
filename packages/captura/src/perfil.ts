import { z } from 'zod'

import { UNIDADES_DE_PESO, type UnidadDePeso } from './kilos'

/**
 * Descripción de una báscula: cómo se conecta y cómo manda el peso.
 *
 * Un perfil es un dato, no código. Describe el **estilo** de un indicador
 * (flujo continuo, pregunta y respuesta, paquete con bandera de estable), no
 * una marca. Los perfiles de marca entran solo con su manual o con tramas
 * reales capturadas y viven en otro lugar; aquí no hay ninguno.
 *
 * El perfil no dice de qué animal es el peso. Un peso no trae arete: la
 * identificación del animal sigue siendo del dueño en la sesión
 * (`BR-WEIGH-003`).
 */

export const FINES_DE_LINEA = ['lf', 'cr', 'crlf', 'ninguno'] as const
export type FinDeLinea = (typeof FINES_DE_LINEA)[number]

export const PARIDADES = ['none', 'even', 'odd'] as const
export type Paridad = (typeof PARIDADES)[number]

const BYTES_DE_FIN_DE_LINEA: Readonly<Record<FinDeLinea, Uint8Array>> = {
  lf: new Uint8Array([0x0a]),
  cr: new Uint8Array([0x0d]),
  crlf: new Uint8Array([0x0d, 0x0a]),
  ninguno: new Uint8Array([]),
}

export function bytesDeFinDeLinea(fin: FinDeLinea): Uint8Array {
  return BYTES_DE_FIN_DE_LINEA[fin]
}

/** El texto de un fin de línea, para separar mensajes recibidos. */
export function textoDeFinDeLinea(fin: FinDeLinea): string {
  switch (fin) {
    case 'lf':
      return '\n'
    case 'cr':
      return '\r'
    case 'crlf':
      return '\r\n'
    case 'ninguno':
      return ''
  }
}

/**
 * Convierte un texto con escapes a bytes: `"P\\r\\n"` son las cuatro letras
 * `P`, retorno de carro y salto de línea.
 *
 * Se admiten `\\r`, `\\n`, `\\t`, `\\\\` y `\\xHH`. Cualquier otra barra
 * invertida es un error: un comando que manda un byte que nadie quiso es peor
 * que uno que no se manda.
 */
export function textoAConBytes(texto: string): Uint8Array {
  const bytes: number[] = []

  for (let indice = 0; indice < texto.length; indice += 1) {
    const caracter = texto.charAt(indice)

    if (caracter !== '\\') {
      const codigo = texto.codePointAt(indice)
      if (codigo === undefined) {
        throw new RangeError('El texto se acabó a media letra')
      }
      if (codigo > 0xff) {
        throw new RangeError(`«${String.fromCodePoint(codigo)}» no cabe en un byte`)
      }
      bytes.push(codigo)
      if (codigo > 0xffff) {
        indice += 1
      }
      continue
    }

    const siguiente = texto.charAt(indice + 1)
    switch (siguiente) {
      case 'r':
        bytes.push(0x0d)
        break
      case 'n':
        bytes.push(0x0a)
        break
      case 't':
        bytes.push(0x09)
        break
      case '\\':
        bytes.push(0x5c)
        break
      case 'x': {
        const par = texto.slice(indice + 2, indice + 4)
        if (!/^[0-9a-fA-F]{2}$/.test(par)) {
          throw new RangeError(`«\\x${par}» no es un byte en hexadecimal`)
        }
        bytes.push(Number.parseInt(par, 16))
        indice += 2
        break
      }
      default:
        throw new RangeError(`El escape «\\${siguiente}» no se reconoce`)
    }

    indice += 1
  }

  return new Uint8Array(bytes)
}

const conexionSerialSchema = z.strictObject({
  tipo: z.literal('serial'),
  /** Velocidad del puerto. Los indicadores usan series cortas y conocidas. */
  baudRate: z
    .number()
    .int('baudRate debe ser un número entero')
    .min(300, 'baudRate debe ser 300 o más')
    .max(1_000_000, 'baudRate no puede pasar de 1000000'),
  dataBits: z.union([z.literal(7), z.literal(8)], 'dataBits debe ser 7 u 8'),
  stopBits: z.union([z.literal(1), z.literal(2)], 'stopBits debe ser 1 o 2'),
  paridad: z.enum(PARIDADES, 'paridad debe ser none, even u odd'),
  finDeLinea: z.enum(FINES_DE_LINEA, 'finDeLinea debe ser lf, cr, crlf o ninguno'),
})

/**
 * Bluetooth serie. Lo que importa al intérprete es el final de línea; el
 * emparejamiento es del sistema operativo y no se describe aquí.
 */
const conexionBluetoothSchema = z.strictObject({
  tipo: z.literal('bluetooth'),
  finDeLinea: z.enum(FINES_DE_LINEA, 'finDeLinea debe ser lf, cr, crlf o ninguno'),
})

/**
 * Un indicador que se presenta como teclado: cada mensaje llega como teclas y
 * termina en Enter (o el final que el aparato configure).
 */
const conexionUsbTecladoSchema = z.strictObject({
  tipo: z.literal('usb-teclado'),
  finDeLinea: z.enum(FINES_DE_LINEA, 'finDeLinea debe ser lf, cr, crlf o ninguno'),
})

/**
 * Un indicador por red. No fija protocolo ni puerto: eso es de la tarea que
 * abra el socket (R-54 y después).
 */
const conexionRedSchema = z.strictObject({
  tipo: z.literal('red'),
  finDeLinea: z.enum(FINES_DE_LINEA, 'finDeLinea debe ser lf, cr, crlf o ninguno'),
})

export const conexionSchema = z.discriminatedUnion(
  'tipo',
  [conexionSerialSchema, conexionBluetoothSchema, conexionUsbTecladoSchema, conexionRedSchema],
  'conexion.tipo debe ser serial, bluetooth, usb-teclado o red',
)

export type Conexion = z.infer<typeof conexionSchema>

const separadorSchema = z.discriminatedUnion(
  'tipo',
  [
    /** El mensaje termina con el fin de línea que declara la conexión. */
    z.strictObject({ tipo: z.literal('fin-de-linea') }),
    z.strictObject({
      tipo: z.literal('caracter'),
      /** Un solo byte en texto, con escapes: `"\\x03"` es fin de texto. */
      caracter: z.string().min(1, 'separadorDeMensajes.caracter no puede estar vacío'),
    }),
    /**
     * El aparato no separa nada: manda tramas de tamaño fijo o un flujo que
     * solo se reconoce por el patrón del peso. El intérprete intenta leer lo
     * acumulado y no corta por final de mensaje.
     */
    z.strictObject({ tipo: z.literal('ninguno') }),
  ],
  'separadorDeMensajes.tipo debe ser fin-de-linea, caracter o ninguno',
)

/**
 * Cómo se reconoce el peso dentro de un mensaje.
 *
 * `patron` es una expresión regular con un grupo con nombre `peso`. Los demás
 * grupos se nombran igual que los campos que alimentan (`unidad`, `estable`,
 * `neto`). El perfil se revisa: si un grupo no existe en el patrón, se rechaza
 * diciendo qué campo falla, porque si no el intérprete leería basura en
 * silencio.
 */
const pesoEnMensajeSchema = z.strictObject({
  patron: z.string().min(1, 'formato.peso.patron no puede estar vacío'),
})

const unidadSchema = z.discriminatedUnion(
  'tipo',
  [
    z.strictObject({ tipo: z.literal('fija'), unidad: z.enum(UNIDADES_DE_PESO) }),
    z.strictObject({
      tipo: z.literal('grupo'),
      grupo: z.string().min(1, 'formato.unidad.grupo no puede estar vacío'),
      valores: z
        .array(
          z.strictObject({
            texto: z.string().min(1, 'formato.unidad.valores[].texto no puede estar vacío'),
            unidad: z.enum(UNIDADES_DE_PESO),
          }),
        )
        .min(1, 'formato.unidad.valores no puede estar vacío'),
    }),
  ],
  'formato.unidad.tipo debe ser fija o grupo',
)

const estableSchema = z.discriminatedUnion(
  'tipo',
  [
    /**
     * El indicador tiene una bandera. Solo los valores listados cuentan como
     * estable; cualquier otro (o que falte) deja la lectura fuera.
     */
    z.strictObject({
      tipo: z.literal('grupo'),
      grupo: z.string().min(1, 'formato.estable.grupo no puede estar vacío'),
      valoresEstables: z
        .array(z.string().min(1, 'formato.estable.valoresEstables[] no puede estar vacío'))
        .min(1, 'formato.estable.valoresEstables no puede estar vacío'),
    }),
    /**
     * El aparato no trae bandera. Solo se puede afirmar que el peso ya se
     * congeló cuando el aparato únicamente contesta a una pregunta: si manda
     * el peso por su cuenta y sin bandera, nadie sabe si el animal se está
     * moviendo. Eso se revisa en `revisarCruces`: «siempre» exige una
     * petición con comando.
     */
    z.strictObject({ tipo: z.literal('siempre') }),
  ],
  'formato.estable.tipo debe ser grupo o siempre',
)

const netoBrutoSchema = z.discriminatedUnion(
  'tipo',
  [
    z.strictObject({
      tipo: z.literal('grupo'),
      grupo: z.string().min(1, 'formato.netoBruto.grupo no puede estar vacío'),
      /**
       * Lo que dice el grupo cuando el peso es neto. Todo lo demás que el
       * grupo diga se lee como bruto; un valor repetido con el de neto se
       * rechaza en `revisarCruces`.
       */
      valoresNeto: z
        .array(z.string().min(1, 'formato.netoBruto.valoresNeto[] no puede estar vacío'))
        .min(1, 'formato.netoBruto.valoresNeto no puede estar vacío'),
      /** Lo que dice el grupo cuando el peso es bruto. */
      valoresBruto: z
        .array(z.string().min(1, 'formato.netoBruto.valoresBruto[] no puede estar vacío'))
        .min(1, 'formato.netoBruto.valoresBruto no puede estar vacío'),
    }),
    z.strictObject({ tipo: z.literal('no-lo-dice') }),
  ],
  'formato.netoBruto.tipo debe ser grupo o no-lo-dice',
)

const peticionSchema = z.discriminatedUnion(
  'tipo',
  [
    z.strictObject({ tipo: z.literal('ninguna') }),
    z.strictObject({
      tipo: z.literal('comando'),
      /** Bytes a mandar, con escapes: `"P\\r"`. */
      comando: z.string().min(1, 'formato.peticion.comando no puede estar vacío'),
      esperaMs: z
        .number()
        .int('formato.peticion.esperaMs debe ser un entero')
        .min(0, 'formato.peticion.esperaMs no puede ser negativo')
        .max(60_000, 'formato.peticion.esperaMs no puede pasar de 60000'),
      /**
       * Cada cuánto repetir la pregunta en un indicador de flujo por pregunta.
       * Sin ello, se pregunta una vez al abrir.
       */
      cadaMs: z
        .number()
        .int('formato.peticion.cadaMs debe ser un entero')
        .min(100, 'formato.peticion.cadaMs debe ser 100 o más')
        .max(60_000, 'formato.peticion.cadaMs no puede pasar de 60000')
        .optional(),
    }),
  ],
  'formato.peticion.tipo debe ser ninguna o comando',
)

export const formatoSchema = z.strictObject({
  separadorDeMensajes: separadorSchema,
  peso: pesoEnMensajeSchema,
  unidad: unidadSchema,
  estable: estableSchema,
  netoBruto: netoBrutoSchema,
  peticion: peticionSchema,
})

export type Formato = z.infer<typeof formatoSchema>

const NOMBRE_DE_PERFIL = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const perfilDeBasculaSchema = z.strictObject({
  /** Identificador del estilo, en minúsculas y con guiones. */
  id: z
    .string()
    .max(60, 'id no puede pasar de 60 caracteres')
    .regex(NOMBRE_DE_PERFIL, 'id debe ser minúsculas, números y guiones, por ejemplo flujo-continuo'),
  nombre: z.string().min(1, 'nombre no puede estar vacío'),
  descripcion: z.string().min(1, 'descripcion no puede estar vacía'),
  conexion: conexionSchema,
  formato: formatoSchema,
})

export type PerfilDeBascula = z.infer<typeof perfilDeBasculaSchema>

export type ProblemaDePerfil = {
  /** Ruta del campo, con puntos. `(raíz)` cuando el error es del perfil entero. */
  readonly campo: string
  readonly mensaje: string
}

/** Nombres de los grupos con nombre que declara un patrón. */
export function gruposDelPatron(patron: string): readonly string[] {
  const nombres: string[] = []
  const busqueda = /\(\?<([A-Za-z_][A-Za-z0-9_]*)>/g

  let coincidencia = busqueda.exec(patron)
  while (coincidencia !== null) {
    const nombre = coincidencia[1]
    if (nombre !== undefined) {
      nombres.push(nombre)
    }
    coincidencia = busqueda.exec(patron)
  }

  return nombres
}

/** Los campos del formato que apuntan a un grupo del patrón. */
function gruposReferenciados(formato: Formato): readonly ProblemaDePerfil[] {
  const problemas: ProblemaDePerfil[] = []
  const nombres = new Set(gruposDelPatron(formato.peso.patron))

  if (!nombres.has('peso')) {
    problemas.push({
      campo: 'formato.peso.patron',
      mensaje: 'el patrón tiene que traer un grupo con nombre «peso», por ejemplo (?<peso>\\d+)',
    })
  }

  const revisar = (ruta: string, grupo: string): void => {
    if (!nombres.has(grupo)) {
      problemas.push({
        campo: ruta,
        mensaje: `el grupo «${grupo}» no existe en formato.peso.patron`,
      })
    }
  }

  if (formato.unidad.tipo === 'grupo') {
    revisar('formato.unidad.grupo', formato.unidad.grupo)
  }
  if (formato.estable.tipo === 'grupo') {
    revisar('formato.estable.grupo', formato.estable.grupo)
  }
  if (formato.netoBruto.tipo === 'grupo') {
    revisar('formato.netoBruto.grupo', formato.netoBruto.grupo)
  }

  return problemas
}

function compilarPatron(patron: string): ProblemaDePerfil | null {
  try {
    new RegExp(patron, 'u')
    return null
  } catch (error) {
    const motivo = error instanceof Error ? error.message : 'no se pudo compilar'
    return {
      campo: 'formato.peso.patron',
      mensaje: `el patrón no es una expresión regular válida: ${motivo}`,
    }
  }
}

function revisarCruces(perfil: PerfilDeBascula): readonly ProblemaDePerfil[] {
  const problemas: ProblemaDePerfil[] = []

  if (
    perfil.formato.separadorDeMensajes.tipo === 'fin-de-linea' &&
    perfil.conexion.finDeLinea === 'ninguno'
  ) {
    problemas.push({
      campo: 'conexion.finDeLinea',
      mensaje:
        'con separadorDeMensajes de fin de línea, la conexión necesita un finDeLinea distinto de «ninguno»',
    })
  }

  if (perfil.formato.separadorDeMensajes.tipo === 'caracter') {
    try {
      const bytes = textoAConBytes(perfil.formato.separadorDeMensajes.caracter)
      if (bytes.length !== 1) {
        problemas.push({
          campo: 'formato.separadorDeMensajes.caracter',
          mensaje: 'el separador tiene que ser exactamente un byte',
        })
      }
    } catch (error) {
      problemas.push({
        campo: 'formato.separadorDeMensajes.caracter',
        mensaje: error instanceof Error ? error.message : 'el separador no se pudo leer',
      })
    }
  }

  if (perfil.formato.peticion.tipo === 'comando') {
    try {
      textoAConBytes(perfil.formato.peticion.comando)
    } catch (error) {
      problemas.push({
        campo: 'formato.peticion.comando',
        mensaje: error instanceof Error ? error.message : 'el comando no se pudo leer',
      })
    }
  }

  /**
   * Sin bandera de estable solo se puede afirmar que el peso ya se congeló si
   * el aparato contesta a una pregunta y no manda pesos por su cuenta. En un
   * flujo continuo, «siempre estable» convertiría en `measured` un peso que el
   * animal todavía está moviendo: es inventar un peso medido.
   */
  if (perfil.formato.estable.tipo === 'siempre' && perfil.formato.peticion.tipo !== 'comando') {
    problemas.push({
      campo: 'formato.estable.tipo',
      mensaje:
        'estable «siempre» exige que el aparato se pregunte (formato.peticion de tipo comando); un flujo sin bandera no puede declararse estable',
    })
  }

  if (perfil.formato.unidad.tipo === 'grupo') {
    const textos = new Set<string>()
    perfil.formato.unidad.valores.forEach((valor, indice) => {
      if (textos.has(valor.texto)) {
        problemas.push({
          campo: `formato.unidad.valores[${indice}].texto`,
          mensaje: `el texto «${valor.texto}» está repetido`,
        })
      }
      textos.add(valor.texto)
    })
  }

  if (perfil.formato.netoBruto.tipo === 'grupo') {
    const netos = new Set(perfil.formato.netoBruto.valoresNeto)
    perfil.formato.netoBruto.valoresBruto.forEach((valor, indice) => {
      if (netos.has(valor)) {
        problemas.push({
          campo: `formato.netoBruto.valoresBruto[${indice}]`,
          mensaje: `«${valor}» ya está listado como neto`,
        })
      }
    })
  }

  return problemas
}

/**
 * Traduce el error de Zod a problemas con el campo y un mensaje en español.
 *
 * Zod ya trae los mensajes en español que escribe este esquema; el único que
 * viene en inglés es el de una llave desconocida, y ese se traduce aquí para
 * que el campo que sobra se vea.
 */
function problemasDe(error: z.ZodError): readonly ProblemaDePerfil[] {
  return error.issues.map((problema) => {
    const campo = problema.path.length === 0 ? '(raíz)' : problema.path.join('.')

    if (problema.code === 'unrecognized_keys') {
      const llaves = problema.keys.join(', ')
      return { campo, mensaje: `campo que no existe en un perfil: ${llaves}` }
    }

    return { campo, mensaje: problema.message }
  })
}

export type ResultadoDeValidacionDePerfil =
  | { readonly ok: true; readonly perfil: PerfilDeBascula }
  | { readonly ok: false; readonly problemas: readonly ProblemaDePerfil[] }

/**
 * Revisa un perfil completo: forma, expresión regular, grupos que existen y
 * combinaciones que no tienen sentido (separador de fin de línea en una
 * conexión sin fin de línea, comando con un escape que no existe).
 */
export function validarPerfil(valor: unknown): ResultadoDeValidacionDePerfil {
  const resultado = perfilDeBasculaSchema.safeParse(valor)
  if (!resultado.success) {
    return { ok: false, problemas: problemasDe(resultado.error) }
  }

  const perfil = resultado.data
  const delPatron = compilarPatron(perfil.formato.peso.patron)

  /**
   * Un patrón roto explica todos los demás errores de grupo: no se suman
   * ruidos que escondan el campo que de verdad falla.
   */
  if (delPatron !== null) {
    return { ok: false, problemas: [delPatron] }
  }

  const problemas: ProblemaDePerfil[] = [
    ...gruposReferenciados(perfil.formato),
    ...revisarCruces(perfil),
  ]

  if (problemas.length > 0) {
    return { ok: false, problemas }
  }

  return { ok: true, perfil }
}

/** Igual que `validarPerfil`, pero lanza con el primer problema. */
export function parsearPerfil(valor: unknown): PerfilDeBascula {
  const resultado = validarPerfil(valor)

  if (!resultado.ok) {
    const primero = resultado.problemas[0]
    const detalle = resultado.problemas
      .map((problema) => `${problema.campo}: ${problema.mensaje}`)
      .join('; ')
    throw new RangeError(
      primero === undefined ? 'El perfil no es válido' : `El perfil no es válido. ${detalle}`,
    )
  }

  return resultado.perfil
}

/** El perfil ya revisado, como tipo. */
export type PerfilValidado = PerfilDeBascula

/** La unidad que declara el formato cuando es fija. */
export function unidadFija(format: Formato): UnidadDePeso | null {
  return format.unidad.tipo === 'fija' ? format.unidad.unidad : null
}
