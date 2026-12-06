import type { ComandoCaptura } from './manual.ts'

/**
 * Cliente HTTP del simulador hacia RANCHO (R-49).
 *
 * Solo habla por HTTP y arma los cuerpos con los tipos de
 * `@rancho/api-contracts`; no importa nada de `apps/api/src`. La sesión viaja
 * en la cookie que devuelve `POST /api/session`, igual que en el navegador.
 *
 * Se niega a apuntar fuera de `127.0.0.1` o `localhost`: el laboratorio nunca
 * toca Neon ni ningún otro servidor.
 */

export type Credenciales = {
  readonly usuario: string
  readonly contrasena: string
}

export type OpcionesCliente = {
  /** `http://127.0.0.1:<puerto>` o `http://localhost:<puerto>`. */
  readonly baseUrl: string
  readonly credenciales: Credenciales
  /** Intentos totales por comando, contando el primero. */
  readonly intentos?: number
  /** Espera base entre reintentos; crece al doble en cada uno. */
  readonly esperaBaseMs?: number
  /** La usan las pruebas; por omisión, `fetch` global. */
  readonly fetchImpl?: typeof fetch
}

export class UrlNoLocalError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'UrlNoLocalError'
  }
}

export class ErrorDeRancho extends Error {
  readonly estado: number | null
  readonly codigo: string | null

  constructor(mensaje: string, estado: number | null, codigo: string | null) {
    super(mensaje)
    this.name = 'ErrorDeRancho'
    this.estado = estado
    this.codigo = codigo
  }
}

const HOSTS_PERMITIDOS = new Set(['127.0.0.1', 'localhost'])
const NOMBRE_COOKIE = 'rancho_sesion'

/**
 * Valida la URL contra la que corre el cliente.
 *
 * Solo `http`/`https` sobre `127.0.0.1` o `localhost`. Un host remoto se
 * rechaza con un mensaje que dice por qué, antes de abrir cualquier conexión.
 */
export function validarUrlLocal(texto: string): URL {
  let url: URL
  try {
    url = new URL(texto)
  } catch {
    throw new UrlNoLocalError(
      `«${texto}» no es una URL válida. Usa http://127.0.0.1:<puerto> o http://localhost:<puerto>.`,
    )
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UrlNoLocalError(
      `Solo se acepta http o https; recibí «${url.protocol}». El simulador no habla con otro esquema.`,
    )
  }

  const host = url.hostname.toLowerCase()
  if (host.includes('neon')) {
    throw new UrlNoLocalError(
      'El simulador nunca toca Neon. Usa un RANCHO local en 127.0.0.1 o localhost.',
    )
  }
  if (!HOSTS_PERMITIDOS.has(host)) {
    throw new UrlNoLocalError(
      `El host «${url.hostname}» no es local. Solo se acepta 127.0.0.1 o localhost; el simulador no toca servidores remotos.`,
    )
  }

  return url
}

type Peticion = {
  readonly ruta: string
  readonly cuerpo: unknown
}

function peticionDe(comando: ComandoCaptura): Peticion {
  switch (comando.tipo) {
    case 'alta':
      return { ruta: '/api/animals', cuerpo: comando.cuerpo }
    case 'marca':
      return {
        ruta: `/api/animals/${comando.animalId}/marks`,
        cuerpo: comando.cuerpo,
      }
    case 'nacimiento':
      return { ruta: '/api/births', cuerpo: comando.cuerpo }
    case 'pesaje':
      return { ruta: '/api/weighing-sessions', cuerpo: comando.cuerpo }
    case 'salida':
      return {
        ruta: `/api/animals/${comando.animalId}/exit`,
        cuerpo: comando.cuerpo,
      }
  }
}

export class ClienteRancho {
  private readonly base: string
  private readonly credenciales: Credenciales
  private readonly intentos: number
  private readonly esperaBaseMs: number
  private readonly fetchImpl: typeof fetch
  private cookie: string | null = null

  constructor(opciones: OpcionesCliente) {
    const url = validarUrlLocal(opciones.baseUrl)
    this.base = url.origin
    this.credenciales = opciones.credenciales
    this.intentos = Math.max(1, opciones.intentos ?? 3)
    this.esperaBaseMs = Math.max(0, opciones.esperaBaseMs ?? 50)
    this.fetchImpl = opciones.fetchImpl ?? globalThis.fetch
    if (typeof this.fetchImpl !== 'function') {
      throw new Error(
        'No hay fetch disponible. El simulador necesita Node 20 o una implementación de fetch inyectada.',
      )
    }
  }

  /** Entra y guarda la cookie de sesión. */
  async entrar(): Promise<void> {
    const respuesta = await this.fetchImpl(`${this.base}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(this.credenciales),
    })

    if (respuesta.status !== 200) {
      const detalle = await leerJson(respuesta)
      throw new ErrorDeRancho(
        `No se pudo entrar a RANCHO: HTTP ${String(respuesta.status)}${describirCodigo(detalle)}.`,
        respuesta.status,
        codigoDe(detalle),
      )
    }

    const cookie = leerCookie(respuesta.headers)
    if (cookie === null) {
      throw new ErrorDeRancho(
        'RANCHO aceptó la sesión pero no devolvió la cookie de sesión.',
        respuesta.status,
        null,
      )
    }
    this.cookie = cookie
  }

  /** Manda un comando. Un reintento manda el mismo cuerpo y el mismo `commandId`. */
  async enviar(comando: ComandoCaptura): Promise<unknown> {
    const peticion = peticionDe(comando)
    return await this.peticion(peticion.ruta, peticion.cuerpo)
  }

  /** Lee una ruta `GET` y devuelve su JSON. La usa el árbitro (R-50). */
  async leer(ruta: string): Promise<unknown> {
    const texto = await this.leerTexto(ruta)
    try {
      return JSON.parse(texto) as unknown
    } catch {
      throw new ErrorDeRancho(
        `RANCHO respondió ${ruta} con algo que no es JSON.`,
        null,
        null,
      )
    }
  }

  /**
   * Lee una ruta `GET` y devuelve el cuerpo tal cual. Es lo que necesita la
   * exportación, que llega en CSV y no en JSON.
   */
  async leerTexto(ruta: string): Promise<string> {
    return await this.obtener(ruta)
  }

  /** Cierra la sesión; no falla si el servidor ya no está. */
  async salir(): Promise<void> {
    if (this.cookie === null) {
      return
    }
    const cookie = this.cookie
    this.cookie = null
    try {
      await this.fetchImpl(`${this.base}/api/session`, {
        method: 'DELETE',
        headers: { cookie },
      })
    } catch {
      // Cerrar la sesión es cortesía: el servidor la expira sola.
    }
  }

  private cabeceras(): Record<string, string> {
    const cabeceras: Record<string, string> = {
      'content-type': 'application/json',
    }
    if (this.cookie !== null) {
      cabeceras['cookie'] = this.cookie
    }
    return cabeceras
  }

  private async peticion(ruta: string, cuerpo: unknown): Promise<unknown> {
    const texto = JSON.stringify(cuerpo)
    const respuesta = await this.conectar(ruta, 'POST', texto)
    const cuerpoLeido = await leerTextoDe(respuesta)
    if (cuerpoLeido.trim() === '') {
      return null
    }
    try {
      return JSON.parse(cuerpoLeido) as unknown
    } catch {
      return null
    }
  }

  /** Un `GET` con la cookie de sesión. Reintenta un 5xx con la misma espera. */
  private async obtener(ruta: string): Promise<string> {
    const respuesta = await this.conectar(ruta, 'GET', null)
    return await leerTextoDe(respuesta)
  }

  /**
   * Abre la petición y traduce un rechazo a `ErrorDeRancho`. Un 5xx se
   * reintenta hasta agotar los intentos; un 4xx se devuelve tal cual.
   */
  private async conectar(
    ruta: string,
    metodo: 'GET' | 'POST',
    cuerpo: string | null,
  ): Promise<Response> {
    let ultimoFallo: unknown = null

    for (let intento = 0; intento < this.intentos; intento += 1) {
      try {
        const respuesta = await this.fetchImpl(`${this.base}${ruta}`, {
          method: metodo,
          headers: this.cabeceras(),
          ...(cuerpo !== null ? { body: cuerpo } : {}),
        })

        if (respuesta.status >= 200 && respuesta.status < 300) {
          return respuesta
        }

        const detalle = await leerJson(respuesta)
        const codigo = codigoDe(detalle)

        if (respuesta.status >= 500 && intento + 1 < this.intentos) {
          ultimoFallo = new ErrorDeRancho(
            `HTTP ${String(respuesta.status)} en ${ruta}`,
            respuesta.status,
            codigo,
          )
          await dormir(this.esperaBaseMs * 2 ** intento)
          continue
        }

        throw new ErrorDeRancho(
          `RANCHO rechazó ${ruta}: HTTP ${String(respuesta.status)}${describirCodigo(detalle)}.`,
          respuesta.status,
          codigo,
        )
      } catch (error) {
        if (error instanceof ErrorDeRancho) {
          throw error
        }
        ultimoFallo = error
        if (intento + 1 < this.intentos) {
          await dormir(this.esperaBaseMs * 2 ** intento)
          continue
        }
      }
    }

    throw new ErrorDeRancho(
      `No se pudo completar ${ruta}: ${mensajeDe(ultimoFallo)}.`,
      null,
      null,
    )
  }
}

function leerCookie(cabeceras: Headers): string | null {
  const cruda = cabeceras.get('set-cookie')
  if (cruda === null || cruda === '') {
    return null
  }
  for (const parte of cruda.split(/,\s*(?=[^;=]+=)/)) {
    const par = parte.split(';', 1)[0]?.trim() ?? ''
    if (par.startsWith(`${NOMBRE_COOKIE}=`)) {
      return par
    }
  }
  return null
}

async function leerJson(respuesta: Response): Promise<unknown> {
  const texto = await leerTextoDe(respuesta)
  if (texto.trim() === '') {
    return null
  }
  try {
    return JSON.parse(texto) as unknown
  } catch {
    return null
  }
}

/** El cuerpo completo, sin consumirlo dos veces. */
async function leerTextoDe(respuesta: Response): Promise<string> {
  return await respuesta.text()
}

function codigoDe(detalle: unknown): string | null {
  if (typeof detalle !== 'object' || detalle === null) {
    return null
  }
  const codigo = (detalle as { codigo?: unknown }).codigo
  return typeof codigo === 'string' ? codigo : null
}

function describirCodigo(detalle: unknown): string {
  const codigo = codigoDe(detalle)
  return codigo === null ? '' : ` (${codigo})`
}

function mensajeDe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function dormir(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve()
  }
  return new Promise((resolver) => setTimeout(resolver, ms))
}
