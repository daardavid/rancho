/**
 * La CLI de la pantalla emulada (R-57).
 *
 * Guarda unas cuantas fotos —limpias y con fallas, en LED y en LCD— para verlas
 * a ojo en `.datos/pantalla/`, junto con un `verdad.json` por foto que dice qué
 * mostraba y dónde quedó la pantalla. Nada de esto entra a git: la carpeta vive
 * bajo `.datos/`, que ya está en `.gitignore`
 * ([.gitignore](../../../../../.gitignore)).
 *
 * La CLI no dibuja en una ventana: escribe archivos. Sirve para revisar con los
 * ojos lo que las pruebas afirman.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { RAIZ_REPO } from '../rutas.ts'
import { generarPantalla } from './generador.ts'
import { codificarPgm, codificarPng } from './imagen.ts'
import { ESTILOS_DE_PANTALLA, type EstiloDePantalla, type FallasParciales, type Indicadores } from './tipos.ts'

/**
 * La carpeta donde se guardan las fotos: `.datos/pantalla/`, como pide R-57.
 * Vive bajo `.datos/`, que ya está en `.gitignore`: ninguna foto entra a git.
 */
export const DIRECTORIO_PANTALLA = join(RAIZ_REPO, '.datos', 'pantalla')

/** Una foto que la CLI guarda. */
export type FotoDeLaMuestra = {
  readonly nombre: string
  readonly texto: string
  readonly estilo: EstiloDePantalla
  readonly semilla: number
  readonly fallas: FallasParciales
  readonly indicadores?: Partial<Indicadores>
}

/**
 * Las fotos que se guardan por omisión. Cada falla va sola, para poder verla
 * aislada, y al final va una con todas juntas.
 */
export const FOTOS_DE_MUESTRA: readonly FotoDeLaMuestra[] = [
  {
    nombre: 'limpia-led',
    texto: '352.4',
    estilo: 'led',
    semilla: 1,
    fallas: {},
    indicadores: { estable: true },
  },
  {
    nombre: 'limpia-lcd',
    texto: '352.4',
    estilo: 'lcd',
    semilla: 1,
    fallas: {},
    indicadores: { estable: true },
  },
  { nombre: 'limpia-lcd-signo', texto: '-12.75', estilo: 'lcd', semilla: 2, fallas: {} },
  { nombre: 'limpia-led-estable', texto: '42.0', estilo: 'led', semilla: 3, fallas: {} },
  { nombre: 'ruido', texto: '518.6', estilo: 'led', semilla: 4, fallas: { ruido: 0.6 } },
  { nombre: 'desenfoque', texto: '518.6', estilo: 'lcd', semilla: 5, fallas: { desenfoque: 0.55 } },
  { nombre: 'reflejo', texto: '518.6', estilo: 'led', semilla: 6, fallas: { reflejo: 0.75 } },
  { nombre: 'poca-luz', texto: '318.2', estilo: 'lcd', semilla: 7, fallas: { pocaLuz: 0.7 } },
  { nombre: 'giro', texto: '318.2', estilo: 'led', semilla: 8, fallas: { giro: 0.8 } },
  {
    nombre: 'perspectiva',
    texto: '318.2',
    estilo: 'lcd',
    semilla: 9,
    fallas: { perspectiva: 0.9 },
  },
  {
    nombre: 'segmento-fundido',
    texto: '888888',
    estilo: 'led',
    semilla: 10,
    fallas: { segmentoFundido: { digito: 1, pieza: 'a', intensidad: 1 } },
  },
  {
    nombre: 'segmento-fundido-medio',
    texto: '888888',
    estilo: 'lcd',
    semilla: 10,
    fallas: { segmentoFundido: { digito: 3, pieza: 'c', intensidad: 0.6 } },
  },
  {
    nombre: 'parpadeo',
    texto: '361.0',
    estilo: 'lcd',
    semilla: 11,
    fallas: { parpadeo: { anterior: '352.5', intensidad: 0.6 } },
  },
  {
    nombre: 'todo-junto',
    texto: '426.3',
    estilo: 'led',
    semilla: 12,
    fallas: {
      ruido: 0.25,
      desenfoque: 0.3,
      reflejo: 0.2,
      pocaLuz: 0.15,
      giro: 0.4,
      perspectiva: 0.35,
    },
  },
]

/** La ayuda que imprime `--ayuda`. */
export const AYUDA = `Pantalla emulada de un indicador de 7 segmentos.

Uso:
  npm run sim:pantalla -- [--semilla 7] [--estilo led|lcd] [--texto "352.4"] [--png]

Guarda fotos de la pantalla —limpias y con fallas— en
${DIRECTORIO_PANTALLA}, cada una con su verdad.json al lado.

Sin --semilla cada foto usa su semilla fija; --semilla reemplaza la semilla de
todas para ver otro reflejo y otro ruido. --estilo limita la muestra a ese
estilo, --texto cambia el número y --png escribe PNG en vez de PGM.`

export type OpcionesCliPantalla = {
  /** Semilla para todas las fotos; sin ella, cada foto usa la suya. */
  readonly semilla?: number
  /** Limita la muestra a un estilo. */
  readonly estilo?: EstiloDePantalla
  /** Cambia el texto de todas las fotos. */
  readonly texto?: string
  /** Escribe PNG en vez de PGM. */
  readonly png: boolean
}

type ResultadoDeArgumentos = OpcionesCliPantalla | { readonly ayuda: true }

function leerOpciones(args: readonly string[]): ResultadoDeArgumentos {
  let semilla: number | undefined
  let estilo: EstiloDePantalla | undefined
  let texto: string | undefined
  let png = false

  for (let indice = 0; indice < args.length; indice += 1) {
    const nombre = args[indice]
    const valor = args[indice + 1]

    switch (nombre) {
      case '--ayuda':
      case '-h':
      case '--help':
        return { ayuda: true }
      case '--png':
        png = true
        break
      case '--semilla': {
        const leida = Number(valor)
        if (valor === undefined || !Number.isInteger(leida) || leida < 0) {
          throw new RangeError('--semilla necesita un entero de 0 en adelante')
        }
        semilla = leida
        indice += 1
        break
      }
      case '--texto': {
        if (valor === undefined) {
          throw new RangeError('--texto necesita un número, por ejemplo 352.4')
        }
        texto = valor
        indice += 1
        break
      }
      case '--estilo': {
        if (valor === undefined || !(ESTILOS_DE_PANTALLA as readonly string[]).includes(valor)) {
          throw new RangeError(`--estilo tiene que ser uno de: ${ESTILOS_DE_PANTALLA.join(', ')}`)
        }
        estilo = valor as EstiloDePantalla
        indice += 1
        break
      }
      default:
        throw new RangeError(`No conozco el argumento «${nombre ?? ''}»`)
    }
  }

  const opciones: OpcionesCliPantalla = {
    png,
    ...(semilla === undefined ? {} : { semilla }),
    ...(estilo === undefined ? {} : { estilo }),
    ...(texto === undefined ? {} : { texto }),
  }
  return opciones
}

/** Las fotos que toca guardar con estas opciones. */
export function fotosSeleccionadas(opciones: OpcionesCliPantalla): readonly FotoDeLaMuestra[] {
  return FOTOS_DE_MUESTRA.filter(
    (foto) => opciones.estilo === undefined || foto.estilo === opciones.estilo,
  ).map((foto) => ({
    ...foto,
    texto: opciones.texto ?? foto.texto,
    semilla: opciones.semilla ?? foto.semilla,
  }))
}

/** Un nombre de archivo seguro a partir del nombre de la foto. */
function nombreDeArchivo(nombre: string, extension: string): string {
  return `${nombre.replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}.${extension}`
}

/** Lo que la CLI acepta para poder probarla sin tocar `.datos/`. */
export type OpcionesDeEjecucion = {
  /** Dónde guardar las fotos. Por omisión, `.datos/pantalla/`. */
  readonly carpeta?: string
  /** Dónde contar lo que pasó. Por omisión, `console.log`. */
  readonly anunciar?: (linea: string) => void
}

/**
 * Guarda la muestra y devuelve el código de salida. Cada foto lleva su
 * `verdad.json` con la semilla, para poder repetirla.
 */
export function ejecutarCliPantalla(
  args: readonly string[],
  opciones: OpcionesDeEjecucion = {},
): number {
  const anunciar = opciones.anunciar ?? ((linea: string) => console.log(linea))
  const entrada = leerOpciones(args)
  if ('ayuda' in entrada) {
    anunciar(AYUDA)
    return 0
  }

  const carpeta = opciones.carpeta ?? DIRECTORIO_PANTALLA
  mkdirSync(carpeta, { recursive: true })

  const fotos = fotosSeleccionadas(entrada)
  for (const foto of fotos) {
    const instantanea = generarPantalla({
      texto: foto.texto,
      estilo: foto.estilo,
      semilla: foto.semilla,
      fallas: foto.fallas,
      ...(foto.indicadores === undefined ? {} : { indicadores: foto.indicadores }),
    })
    const extension = entrada.png ? 'png' : 'pgm'
    const archivo = join(carpeta, nombreDeArchivo(foto.nombre, extension))
    const bytes = entrada.png ? codificarPng(instantanea.imagen) : codificarPgm(instantanea.imagen)

    writeFileSync(archivo, bytes)
    const verdad = { ...instantanea.verdad, nombre: foto.nombre, semilla: foto.semilla }
    writeFileSync(
      join(carpeta, nombreDeArchivo(foto.nombre, 'json')),
      `${JSON.stringify(verdad, null, 2)}\n`,
    )
    anunciar(`${archivo} — «${instantanea.verdad.texto}» ${foto.estilo}, semilla ${foto.semilla}`)
  }

  anunciar(`${fotos.length} fotos en ${carpeta}`)
  return 0
}

function esEntradaDirecta(urlDelModulo: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && urlDelModulo === pathToFileURL(argv1).href
}

if (esEntradaDirecta(import.meta.url, process.argv[1])) {
  try {
    process.exitCode = ejecutarCliPantalla(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
