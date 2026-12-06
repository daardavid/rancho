import { ClienteRancho, ErrorDeRancho, type OpcionesCliente } from './cliente.ts'
import type { ComandoCaptura, PlanDeCaptura, TipoDeComando } from './manual.ts'

/**
 * Ejecuta un plan de captura contra RANCHO (R-49).
 *
 * Manda los comandos en el orden de la verdad, que es el que respeta las
 * dependencias del rancho (alta antes de pesaje, pesaje antes de salida). Un
 * comando que falla se anota y se sigue: al final el reporte dice cuántos
 * entraron y cuáles no, en vez de esconder el primero.
 */

export type FallaDeComando = {
  readonly tipo: TipoDeComando
  readonly origenDia: string
  readonly dia: string
  readonly estado: number | null
  readonly codigo: string | null
  readonly mensaje: string
}

export type ResultadoDeEjecucion = {
  readonly enviados: number
  readonly errores: readonly FallaDeComando[]
  readonly porTipo: Readonly<Record<TipoDeComando, number>>
  readonly animales: number
  readonly sesiones: number
  readonly filasPesadas: number
  readonly huecos: number
}

export async function ejecutarPlanContraRancho(
  plan: PlanDeCaptura,
  opciones: OpcionesCliente,
): Promise<ResultadoDeEjecucion> {
  const cliente = new ClienteRancho(opciones)
  await cliente.entrar()

  const porTipo: Record<TipoDeComando, number> = {
    alta: 0,
    marca: 0,
    nacimiento: 0,
    pesaje: 0,
    salida: 0,
  }
  const errores: FallaDeComando[] = []
  let enviados = 0
  let animales = 0
  let sesiones = 0
  let filasPesadas = 0
  let huecos = 0

  try {
    for (const comando of plan.comandos) {
      try {
        await cliente.enviar(comando)
        enviados += 1
        porTipo[comando.tipo] += 1

        if (comando.tipo === 'alta' || comando.tipo === 'nacimiento') {
          animales += 1
        }
        if (comando.tipo === 'pesaje') {
          sesiones += 1
          for (const fila of comando.cuerpo.filas) {
            if (fila.resultado === 'hueco') {
              huecos += 1
            } else {
              filasPesadas += 1
            }
          }
        }
      } catch (error) {
        errores.push(fallaDe(comando, error))
      }
    }
  } finally {
    await cliente.salir()
  }

  return { enviados, errores, porTipo, animales, sesiones, filasPesadas, huecos }
}

function fallaDe(comando: ComandoCaptura, error: unknown): FallaDeComando {
  if (error instanceof ErrorDeRancho) {
    return {
      tipo: comando.tipo,
      origenDia: comando.origenDia,
      dia: comando.dia,
      estado: error.estado,
      codigo: error.codigo,
      mensaje: error.message,
    }
  }
  return {
    tipo: comando.tipo,
    origenDia: comando.origenDia,
    dia: comando.dia,
    estado: null,
    codigo: null,
    mensaje: error instanceof Error ? error.message : String(error),
  }
}
