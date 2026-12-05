/**
 * Lector de CSV del laboratorio (R-50).
 *
 * Las exportaciones de RANCHO (`/api/exports/*`) salen en UTF-8 con BOM, comas
 * y saltos de Windows, y citan cualquier campo con coma, comilla o salto
 * (`apps/api/src/read-models/csv.ts`). Aquí no hay librería: se recorre el texto
 * una vez con las mismas reglas. Una columna que falte rompe con un mensaje que
 * la nombra, en vez de dejar una métrica en cero sin avisar.
 */

export class CsvInvalidoError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'CsvInvalidoError'
  }
}

export type FilaCsv = Readonly<Record<string, string>>

export type CsvLeido = {
  readonly columnas: readonly string[]
  readonly filas: readonly FilaCsv[]
}

const BOM = '\uFEFF'

export function leerCsv(texto: string): CsvLeido {
  const registros = dividirRegistros(texto)
  const encabezado = registros[0]
  if (encabezado === undefined) {
    throw new CsvInvalidoError('El CSV está vacío: no trae ni el renglón de columnas.')
  }

  const columnas = encabezado.map((nombre) => nombre.trim())
  const vistas = new Set<string>()
  for (const columna of columnas) {
    if (columna === '') {
      throw new CsvInvalidoError('El CSV trae una columna sin nombre.')
    }
    if (vistas.has(columna)) {
      throw new CsvInvalidoError(`El CSV repite la columna «${columna}».`)
    }
    vistas.add(columna)
  }

  const filas: FilaCsv[] = []
  for (let i = 1; i < registros.length; i += 1) {
    const registro = registros[i]
    if (registro === undefined) {
      continue
    }
    if (registro.length !== columnas.length) {
      throw new CsvInvalidoError(
        `El renglón ${String(i)} del CSV trae ${String(registro.length)} campos y el encabezado ${String(columnas.length)}.`,
      )
    }
    const fila: Record<string, string> = {}
    for (let j = 0; j < columnas.length; j += 1) {
      const columna = columnas[j]
      if (columna === undefined) {
        continue
      }
      fila[columna] = registro[j] ?? ''
    }
    filas.push(fila)
  }

  return { columnas, filas }
}

/** El valor de una columna que el lector necesita, o un error que la nombra. */
export function columna(fila: FilaCsv, nombre: string): string {
  const valor = fila[nombre]
  if (valor === undefined) {
    throw new CsvInvalidoError(`Falta la columna «${nombre}» en el CSV.`)
  }
  return valor
}

/** Divide el texto en registros de campos, respetando comillas y CRLF. */
function dividirRegistros(texto: string): string[][] {
  const limpio = texto.startsWith(BOM) ? texto.slice(1) : texto
  const registros: string[][] = []
  let fila: string[] = []
  let campo = ''
  let entreComillas = false

  for (let i = 0; i < limpio.length; i += 1) {
    const caracter = limpio[i] ?? ''

    if (entreComillas) {
      if (caracter === '"') {
        if (limpio[i + 1] === '"') {
          campo += '"'
          i += 1
        } else {
          entreComillas = false
        }
      } else {
        campo += caracter
      }
      continue
    }

    if (caracter === '"') {
      entreComillas = true
      continue
    }
    if (caracter === ',') {
      fila.push(campo)
      campo = ''
      continue
    }
    if (caracter === '\r') {
      continue
    }
    if (caracter === '\n') {
      fila.push(campo)
      registros.push(fila)
      fila = []
      campo = ''
      continue
    }
    campo += caracter
  }

  if (campo !== '' || fila.length > 0) {
    fila.push(campo)
    registros.push(fila)
  }

  return registros.filter((registro) => !(registro.length === 1 && (registro[0] ?? '') === ''))
}
