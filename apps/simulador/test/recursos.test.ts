import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { strToU8, zipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'

import { ejecutarCliRecursos } from '../src/recursos/cli'
import { esLicenciaPermitida } from '../src/recursos/licencias'
import {
  NOMBRE_LICENCIA,
  NOMBRE_MANIFIESTO,
  type Manifiesto,
} from '../src/recursos/manifiesto'
import {
  RAIZ_RECURSOS_POR_OMISION,
  resolverRaizRecursos,
} from '../src/recursos/rutas'
import {
  leerRecursos,
  sincronizarRecursos,
} from '../src/recursos/sincronizador'
import { RAIZ_REPO } from '../src/rutas'

const temporales: string[] = []
const servidores: Server[] = []

function carpetaTemporal(): string {
  const dir = mkdtempSync(join(tmpdir(), 'rancho-simulador-recursos-'))
  temporales.push(dir)
  return dir
}

/** Servidor HTTP local que sirve archivos fijos y cuenta las peticiones. */
async function servidorLocal(archivos: Record<string, Buffer>): Promise<{
  base: string
  peticiones: string[]
}> {
  const peticiones: string[] = []
  const servidor = createServer((peticion, respuesta) => {
    const ruta = peticion.url ?? '/'
    peticiones.push(ruta)
    const contenido = archivos[ruta]
    if (contenido === undefined) {
      respuesta.writeHead(404, { 'content-type': 'text/plain' })
      respuesta.end('no existe')
      return
    }
    respuesta.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': contenido.length,
    })
    respuesta.end(contenido)
  })
  servidores.push(servidor)

  await new Promise<void>((listo, falla) => {
    servidor.once('error', falla)
    servidor.listen(0, '127.0.0.1', () => listo())
  })
  const { port } = servidor.address() as AddressInfo
  return { base: `http://127.0.0.1:${port}`, peticiones }
}

function sha256(contenido: Buffer): string {
  return createHash('sha256').update(contenido).digest('hex')
}

function escribirLista(recursos: readonly unknown[]): string {
  const archivo = join(carpetaTemporal(), 'recursos.json')
  writeFileSync(archivo, JSON.stringify({ version: 1, recursos }, null, 2), 'utf8')
  return archivo
}

function correr(archivoRecursos: string, raizRecursos: string) {
  const anuncios: string[] = []
  const avisos: string[] = []
  const promesa = sincronizarRecursos({
    archivoRecursos,
    raizRecursos,
    anunciar: (linea) => anuncios.push(linea),
    avisar: (linea) => avisos.push(linea),
    ahora: () => new Date('2026-12-05T12:00:00.000Z'),
  })
  return { promesa, anuncios, avisos }
}

afterEach(async () => {
  await Promise.all(
    servidores.splice(0).map(
      (servidor) => new Promise<void>((listo) => servidor.close(() => listo())),
    ),
  )
  for (const dir of temporales.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

describe('script de recursos', () => {
  it('baja un archivo, verifica la huella, guarda la licencia y escribe el manifiesto', async () => {
    const contenido = Buffer.from('modelo sintético de prueba\n')
    const huella = sha256(contenido)
    const servidor = await servidorLocal({ '/farm.glb': contenido })
    const archivoRecursos = escribirLista([
      {
        id: 'farm-animals',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/farm.glb`,
        licencia: 'CC0-1.0',
        huella,
      },
    ])
    const raiz = carpetaTemporal()

    const resumen = await correr(archivoRecursos, raiz).promesa

    expect(resumen.descargados).toEqual(['farm-animals'])
    expect(resumen.fallidos).toEqual([])

    const directorio = join(raiz, '3d', 'farm-animals-1.0.0')
    const descargado = join(directorio, 'farm.glb')
    expect(readFileSync(descargado).equals(contenido)).toBe(true)
    expect(readFileSync(join(directorio, NOMBRE_LICENCIA), 'utf8')).toContain(
      'CC0-1.0',
    )

    const manifiesto = JSON.parse(
      readFileSync(join(raiz, NOMBRE_MANIFIESTO), 'utf8'),
    ) as Manifiesto
    expect(manifiesto.recursos).toHaveLength(1)
    expect(manifiesto.recursos[0]).toMatchObject({
      id: 'farm-animals',
      tipo: '3d',
      version: '1.0.0',
      url: `${servidor.base}/farm.glb`,
      licencia: 'CC0-1.0',
      archivo: '3d/farm-animals-1.0.0/farm.glb',
      bytes: contenido.length,
      huella,
      descargadoEn: '2026-12-05T12:00:00.000Z',
    })
  })

  it('no vuelve a bajar lo que ya tiene la huella correcta', async () => {
    const contenido = Buffer.from('otro modelo sintético\n')
    const servidor = await servidorLocal({ '/cubo.glb': contenido })
    const archivoRecursos = escribirLista([
      {
        id: 'cubo',
        tipo: '3d',
        version: '2.0.0',
        url: `${servidor.base}/cubo.glb`,
        licencia: 'MIT',
        huella: sha256(contenido),
      },
    ])
    const raiz = carpetaTemporal()

    const primera = await correr(archivoRecursos, raiz).promesa
    const segunda = await correr(archivoRecursos, raiz).promesa

    expect(primera.descargados).toEqual(['cubo'])
    expect(segunda.descargados).toEqual([])
    expect(segunda.reutilizados).toEqual(['cubo'])
    expect(servidor.peticiones).toEqual(['/cubo.glb'])
  })

  it('--fijar baja la URL, escribe la huella y la siguiente corrida no baja nada', async () => {
    const contenido = Buffer.from('modelo sintético sin huella todavía\n')
    const servidor = await servidorLocal({ '/pack.glb': contenido })
    const archivoRecursos = escribirLista([
      {
        id: 'pack',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/pack.glb`,
        licencia: 'CC0-1.0',
        huella: null,
      },
    ])
    const raiz = carpetaTemporal()
    const anuncios: string[] = []

    const codigo = await ejecutarCliRecursos(['--fijar', 'pack'], {
      archivoRecursos,
      raizRecursos: raiz,
      anunciar: (linea) => anuncios.push(linea),
      avisar: (linea) => anuncios.push(linea),
      ahora: () => new Date('2026-12-05T12:00:00.000Z'),
    })

    const huella = sha256(contenido)
    expect(codigo).toBe(0)
    expect(anuncios.join('\n')).toMatch(/Huella fijada para «pack»/)

    const guardada = JSON.parse(readFileSync(archivoRecursos, 'utf8')) as {
      recursos: { id: string; huella: string | null }[]
    }
    expect(guardada.recursos[0]?.id).toBe('pack')
    expect(guardada.recursos[0]?.huella).toBe(huella)
    expect(
      readFileSync(join(raiz, '3d', 'pack-1.0.0', 'pack.glb')).equals(contenido),
    ).toBe(true)

    const segunda = await correr(archivoRecursos, raiz).promesa
    expect(segunda.descargados).toEqual([])
    expect(segunda.reutilizados).toEqual(['pack'])
    expect(segunda.pendientes).toEqual([])
    // Solo la bajó --fijar: la corrida normal reutiliza el archivo.
    expect(servidor.peticiones).toEqual(['/pack.glb'])
  })

  it('extrae un zip dentro de la carpeta del recurso', async () => {
    const zip = Buffer.from(
      zipSync({
        'Cow/cow.obj': strToU8('v 0 0 0\n'),
        'Cow/cow.mtl': strToU8('newmtl piel\n'),
        'LEEME.txt': strToU8('paquete sintético\n'),
      }),
    )
    const servidor = await servidorLocal({ '/pack.zip': zip })
    const archivoRecursos = escribirLista([
      {
        id: 'pack',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/pack.zip`,
        licencia: 'CC0-1.0',
        huella: sha256(zip),
      },
    ])
    const raiz = carpetaTemporal()

    const resumen = await correr(archivoRecursos, raiz).promesa

    expect(resumen.descargados).toEqual(['pack'])
    const directorio = join(raiz, '3d', 'pack-1.0.0')
    expect(readFileSync(join(directorio, 'Cow', 'cow.obj'), 'utf8')).toBe(
      'v 0 0 0\n',
    )
    expect(existsSync(join(directorio, 'Cow', 'cow.mtl'))).toBe(true)
    expect(existsSync(join(directorio, 'LEEME.txt'))).toBe(true)
    // El zip también se queda, para que la huella del manifiesto lo apunte.
    expect(readFileSync(join(directorio, 'pack.zip')).equals(zip)).toBe(true)
  })

  it('rechaza un zip con una ruta ../ sin escribir nada fuera', async () => {
    const zip = Buffer.from(
      zipSync({
        'Cow/cow.obj': strToU8('v 0 0 0\n'),
        '../fuera.txt': strToU8('no debe escribirse\n'),
      }),
    )
    const servidor = await servidorLocal({ '/malo.zip': zip })
    const archivoRecursos = escribirLista([
      {
        id: 'malo',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/malo.zip`,
        licencia: 'CC0-1.0',
        huella: sha256(zip),
      },
    ])
    const raiz = carpetaTemporal()

    const resumen = await correr(archivoRecursos, raiz).promesa

    expect(resumen.descargados).toEqual([])
    expect(resumen.fallidos).toHaveLength(1)
    expect(resumen.fallidos[0]?.mensaje).toMatch(/sale de la carpeta/i)
    // Nada se escribió fuera ni dentro: primero se revisan todas las rutas.
    expect(existsSync(join(raiz, '3d', 'fuera.txt'))).toBe(false)
    expect(existsSync(join(raiz, 'fuera.txt'))).toBe(false)
    expect(readdirSync(join(raiz, '3d', 'malo-1.0.0'))).toEqual([])
    expect(existsSync(join(raiz, NOMBRE_MANIFIESTO))).toBe(false)
  })

  it('falla con huella distinta sin dejar el archivo a medias', async () => {
    const contenido = Buffer.from('contenido que no corresponde\n')
    const servidor = await servidorLocal({ '/malo.glb': contenido })
    const archivoRecursos = escribirLista([
      {
        id: 'malo',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/malo.glb`,
        licencia: 'CC0-1.0',
        huella: 'a'.repeat(64),
      },
    ])
    const raiz = carpetaTemporal()

    const resumen = await correr(archivoRecursos, raiz).promesa

    expect(resumen.descargados).toEqual([])
    expect(resumen.fallidos).toHaveLength(1)
    expect(resumen.fallidos[0]?.mensaje).toMatch(/huella/i)

    const directorio = join(raiz, '3d', 'malo-1.0.0')
    expect(existsSync(join(directorio, 'malo.glb'))).toBe(false)
    expect(readdirSync(directorio)).toEqual([])
    expect(existsSync(join(raiz, NOMBRE_MANIFIESTO))).toBe(false)
  })

  it('rechaza una licencia no permitida antes de bajar nada', async () => {
    const contenido = Buffer.from('no debería bajarse\n')
    const servidor = await servidorLocal({ '/gpl.glb': contenido })
    const archivoRecursos = escribirLista([
      {
        id: 'gpl',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/gpl.glb`,
        licencia: 'GPL-3.0',
        huella: sha256(contenido),
      },
    ])
    const raiz = carpetaTemporal()

    const { promesa } = correr(archivoRecursos, raiz)

    await expect(promesa).rejects.toThrow(/Licencia no permitida/i)
    expect(servidor.peticiones).toEqual([])
    expect(existsSync(join(raiz, NOMBRE_MANIFIESTO))).toBe(false)
  })

  it('respeta RANCHO_RECURSOS', async () => {
    const contenido = Buffer.from('recurso en la carpeta del entorno\n')
    const servidor = await servidorLocal({ '/entorno.glb': contenido })
    const archivoRecursos = escribirLista([
      {
        id: 'entorno',
        tipo: '3d',
        version: '1.0.0',
        url: `${servidor.base}/entorno.glb`,
        licencia: 'ISC',
        huella: sha256(contenido),
      },
    ])
    const raiz = carpetaTemporal()

    const resumen = await sincronizarRecursos({
      archivoRecursos,
      entorno: { RANCHO_RECURSOS: raiz },
      anunciar: () => undefined,
      avisar: () => undefined,
    })

    expect(resumen.raiz).toBe(resolve(raiz))
    expect(resumen.descargados).toEqual(['entorno'])
    expect(
      readFileSync(join(raiz, '3d', 'entorno-1.0.0', 'entorno.glb')).equals(
        contenido,
      ),
    ).toBe(true)
  })

  it('sin RANCHO_RECURSOS cae en .datos/recursos/', () => {
    expect(resolverRaizRecursos({})).toBe(RAIZ_RECURSOS_POR_OMISION)
    expect(RAIZ_RECURSOS_POR_OMISION).toBe(join(RAIZ_REPO, '.datos', 'recursos'))
    expect(resolverRaizRecursos({ RANCHO_RECURSOS: '   ' })).toBe(
      RAIZ_RECURSOS_POR_OMISION,
    )
  })

  it('la lista versionada trae los recursos de INC-014 con su licencia y su página', () => {
    const lista = leerRecursos()

    for (const id of [
      'farm-animals',
      'cielo-venice-sunset',
      'pasto-aerial-grass-rock',
      'tierra-brown-mud',
      'madera-wood-planks',
      'metal-metal-plate',
    ]) {
      const recurso = lista.recursos.find((candidato) => candidato.id === id)
      expect(recurso, id).toBeDefined()
      expect(recurso?.tipo).toBe('3d')
      expect(recurso?.licencia).toBe('CC0-1.0')
      expect(recurso?.pagina).toBeDefined()
      /**
       * Un recurso está listo para bajar cuando tiene URL **y** huella, o
       * pendiente cuando no tiene ninguna de las dos. Lo que no se acepta es una
       * huella sin URL, que no sirve para nada y el esquema ya rechaza.
       *
       * R-73 fijó las URLs y las huellas de los seis recursos con `--fijar`, así
       * que hoy están listos; la prueba no exige que sigan pendientes porque el
       * flujo documentado en `src/recursos/README.md` las completa.
       */
      const tieneUrl = recurso?.url !== null && recurso?.url !== undefined
      const tieneHuella = recurso?.huella !== null && recurso?.huella !== undefined
      expect(tieneUrl).toBe(tieneHuella)
      if (!tieneUrl) {
        expect(recurso?.huella).toBeNull()
      }
    }
  })

  it('acepta solo licencias que permiten vender el producto', () => {
    for (const permitida of [
      'MIT',
      'Apache 2.0',
      'BSD-3-Clause',
      'ISC',
      'CC0',
      'CC-BY-4.0',
      'CC BY 4.0',
    ]) {
      expect(esLicenciaPermitida(permitida)).toBe(true)
    }
    for (const prohibida of [
      'GPL-3.0',
      'AGPL-3.0',
      'CC-BY-NC-4.0',
      'no comercial',
      'Unlicense',
      '',
    ]) {
      expect(esLicenciaPermitida(prohibida)).toBe(false)
    }
  })
})
