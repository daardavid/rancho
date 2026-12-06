import { cargarEscenario } from '../../escenario/cargador.ts'
import type { Escenario } from '../../escenario/esquema.ts'
import { simular } from '../../motor/motor.ts'
import { corridaDeSesion, corridaSinFallas, seccionDeSesionDeLasCorridas } from './index'
import type { OpcionesDeLaCorrida, ResultadoDeCorrida } from './tipos'

/**
 * Ayudante de la corrida de sesión para las pruebas (R-64).
 *
 * Resuelve el escenario y su verdad, y deja pedir una corrida chica: pocos días
 * y la foto de la pantalla más chica. La de omisión es la que usa el criterio
 * de terminado, con la foto real de la cámara de campo.
 */

export type OpcionesDeMedicion = OpcionesDeLaCorrida & {
  readonly escenario?: string
  readonly directorioEscenarios?: string
  /**
   * Corre con las fallas en cero en vez de uno de los tres niveles. Es la
   * corrida del criterio de terminado: la cadena no puede inventar errores
   * propios.
   */
  readonly sinFallas?: boolean
  /**
   * Simula un hato de puros animales tranquilos (temperamento 1).
   *
   * Existe para la prueba de la cadena sin fallas: desde R-78 el temperamento
   * provoca pérdidas por sí solo —una vaca brava no se asienta y a veces se
   * regresa—, así que para medir que la cadena no inventa nada propio hace
   * falta quitar también esa fuente. Cambia la distribución del temperamento,
   * no las tasas de falla ni la verdad del manejo.
   */
  readonly rebañoTranquilo?: boolean
}

/** Un escenario con su hato de puros animales tranquilos (temperamento 1). */
function conRebañoTranquilo(escenario: Escenario): Escenario {
  return {
    ...escenario,
    temperamento: { distribucion: [1, 0, 0, 0, 0] },
  }
}

export function medirCorrida(opciones: OpcionesDeMedicion = {}): readonly ResultadoDeCorrida[] {
  const cargado = cargarEscenario(opciones.escenario ?? 'balancan-hoy', {
    ...(opciones.directorioEscenarios !== undefined
      ? { directorioEscenarios: opciones.directorioEscenarios }
      : {}),
  })
  const escenario = opciones.rebañoTranquilo === true ? conRebañoTranquilo(cargado) : cargado
  const verdad = simular(escenario)

  const comunes = {
    ...(opciones.semilla === undefined ? {} : { semilla: opciones.semilla }),
    ...(opciones.maximoDeDias === undefined ? {} : { maximoDeDias: opciones.maximoDeDias }),
    ...(opciones.maximoDeAnimalesPorDia === undefined
      ? {}
      : { maximoDeAnimalesPorDia: opciones.maximoDeAnimalesPorDia }),
    ...(opciones.ancho === undefined ? {} : { ancho: opciones.ancho }),
    ...(opciones.alto === undefined ? {} : { alto: opciones.alto }),
    ...(opciones.fuentes === undefined ? {} : { fuentes: opciones.fuentes }),
    ...(opciones.niveles === undefined ? {} : { niveles: opciones.niveles }),
  }

  if (opciones.sinFallas === true) {
    return corridaSinFallas(escenario, verdad.eventos, verdad.animales, comunes)
  }
  return corridaDeSesion(escenario, verdad.eventos, verdad.animales, comunes)
}

/** La sección del reporte a partir de las corridas, como la imprime la CLI. */
export function cuentasDeLaCorrida(corridas: readonly ResultadoDeCorrida[]) {
  return seccionDeSesionDeLasCorridas(corridas)
}
