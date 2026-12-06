import { pathToFileURL } from 'node:url'

import {
  fijarHuellaRecurso,
  sincronizarRecursos,
  type OpcionesSincronizacion,
} from './sincronizador.ts'

export const AYUDA = `Recursos descargables del laboratorio de captura de RANCHO.

Uso:
  npm run sim:recursos
  npm run sim:recursos -- --fijar <id>

Sin argumentos baja lo que falte de apps/simulador/recursos.json a
<RANCHO_RECURSOS>/<tipo>/<id>-<versión>/, verifica la huella SHA-256,
extrae los zip dentro de la carpeta del recurso, guarda la licencia y
actualiza manifiesto.json.

Con --fijar <id> baja la URL que ya está puesta en recursos.json, calcula la
huella SHA-256, la escribe en recursos.json y deja el recurso instalado.

Sin RANCHO_RECURSOS usa .datos/recursos/ del repo.
Los recursos sin URL o sin huella se omiten con un aviso.`

export type OpcionesCliRecursos = Omit<
  OpcionesSincronizacion,
  'anunciar' | 'avisar'
> & {
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
}

/**
 * Corre el script y devuelve el código de salida: 0 si todo lo que tiene URL
 * y huella quedó verificado, 1 si la lista es inválida o algún recurso falló.
 */
export async function ejecutarCliRecursos(
  args: readonly string[],
  opciones: OpcionesCliRecursos = {},
): Promise<number> {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const avisar = opciones.avisar ?? ((linea: string) => console.error(linea))

  if (args.includes('--ayuda') || args.includes('-h') || args.includes('--help')) {
    anunciar(AYUDA)
    return 0
  }

  const fijar = leerArgumentoFijar(args)
  if (fijar !== null) {
    if (fijar.id.length === 0) {
      avisar(
        'Error: --fijar necesita el id del recurso, por ejemplo ' +
          '--fijar farm-animals.',
      )
      return 1
    }
    if (fijar.extras.length > 0) {
      avisar(
        `Error: Argumento desconocido después de --fijar: «${fijar.extras[0] ?? ''}».`,
      )
      return 1
    }
    try {
      const resultado = await fijarHuellaRecurso(fijar.id, {
        ...opciones,
        anunciar,
        avisar,
      })
      const antes =
        resultado.huellaAnterior === null ? 'pendiente' : resultado.huellaAnterior
      anunciar(
        resultado.cambio
          ? `Huella fijada para «${resultado.id}»: ${resultado.huella} ` +
              `(antes: ${antes}). recursos.json actualizado.`
          : `La huella de «${resultado.id}» ya era ${resultado.huella}. ` +
              'recursos.json sin cambios.',
      )
      return 0
    } catch (error) {
      avisar(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      )
      return 1
    }
  }

  const desconocido = args[0]
  if (desconocido !== undefined) {
    avisar(
      `Error: Argumento desconocido: «${desconocido}». ` +
        'Usa --ayuda para ver la forma correcta.',
    )
    return 1
  }

  try {
    const resumen = await sincronizarRecursos({ ...opciones, anunciar, avisar })
    anunciar(
      `Listo: ${resumen.descargados.length} bajados, ` +
        `${resumen.reutilizados.length} ya estaban, ` +
        `${resumen.pendientes.length} pendientes, ` +
        `${resumen.fallidos.length} con error.`,
    )
    return resumen.fallidos.length > 0 ? 1 : 0
  } catch (error) {
    avisar(
      `Error: ${error instanceof Error ? error.message : String(error)}`,
    )
    return 1
  }
}

/** Reconoce `--fijar <id>` y `--fijar=<id>` solo como primer argumento. */
function leerArgumentoFijar(
  args: readonly string[],
): { id: string; extras: readonly string[] } | null {
  const primero = args[0]
  if (primero === '--fijar') {
    return { id: args[1] ?? '', extras: args.slice(2) }
  }
  if (primero !== undefined && primero.startsWith('--fijar=')) {
    return { id: primero.slice('--fijar='.length), extras: args.slice(1) }
  }
  return null
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  ejecutarCliRecursos(process.argv.slice(2))
    .then((codigo) => {
      process.exitCode = codigo
    })
    .catch((error: unknown) => {
      console.error(
        `Error inesperado: ${error instanceof Error ? error.message : String(error)}`,
      )
      process.exitCode = 1
    })
}
