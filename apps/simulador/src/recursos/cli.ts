import { pathToFileURL } from 'node:url'

import { sincronizarRecursos, type OpcionesSincronizacion } from './sincronizador'

export const AYUDA = `Recursos descargables del laboratorio de captura de RANCHO.

Uso:
  npm run sim:recursos

Baja lo que falte de apps/simulador/recursos.json a
<RANCHO_RECURSOS>/<tipo>/<id>-<versión>/, verifica la huella SHA-256,
guarda la licencia junto al recurso y actualiza manifiesto.json.

Sin RANCHO_RECURSOS usa .datos/recursos/ del repo.
Los recursos con URL pendiente se omiten con un aviso.`

export type OpcionesCliRecursos = Omit<
  OpcionesSincronizacion,
  'anunciar' | 'avisar'
> & {
  readonly anunciar?: ((linea: string) => void) | undefined
  readonly avisar?: ((linea: string) => void) | undefined
}

/**
 * Corre el script y devuelve el código de salida: 0 si todo lo que tiene URL
 * quedó verificado, 1 si la lista es inválida o algún recurso falló.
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
