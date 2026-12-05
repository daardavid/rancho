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

import { afterEach, describe, expect, it } from 'vitest'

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
import { leerRecursos, sincronizarRecursos } from '../src/recursos/sincronizador'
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

  it('la lista versionada trae el paquete de Quaternius pendiente de URL', () => {
    const lista = leerRecursos()
    const farm = lista.recursos.find((recurso) => recurso.id === 'farm-animals')

    expect(farm).toBeDefined()
    expect(farm?.tipo).toBe('3d')
    expect(farm?.licencia).toBe('CC0-1.0')
    expect(farm?.url).toBeNull()
    expect(farm?.huella).toBeNull()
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
