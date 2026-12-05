import { z } from 'zod'

/**
 * Configuración del emulador de captura manual (R-49).
 *
 * Son las tasas con las que la persona del rancho registra (o no) cada evento
 * de la verdad y los errores que comete al teclearlo. Todo es un supuesto del
 * laboratorio: no son datos del rancho de Balancán ni una recomendación.
 *
 * `tasaOlvido` aplica a altas, nacimientos, aretes y salidas.
 * `tasaOlvidoPesaje` aplica a cada renglón de una sesión de pesaje. Si no se
 * configura, hereda `tasaOlvido` o, si tampoco está, el supuesto del
 * laboratorio.
 */

export const esquemaCapturaManual = z.strictObject({
  tasaOlvido: z
    .number()
    .finite('Debe ser un número finito.')
    .min(0, 'Debe ser 0 o más.')
    .max(1, 'Debe ser 1 o menos.')
    .optional(),
  tasaOlvidoPesaje: z
    .number()
    .finite('Debe ser un número finito.')
    .min(0, 'Debe ser 0 o más.')
    .max(1, 'Debe ser 1 o menos.')
    .optional(),
  tasaErrorArete: z
    .number()
    .finite('Debe ser un número finito.')
    .min(0, 'Debe ser 0 o más.')
    .max(1, 'Debe ser 1 o menos.')
    .optional(),
  tasaErrorPeso: z
    .number()
    .finite('Debe ser un número finito.')
    .min(0, 'Debe ser 0 o más.')
    .max(1, 'Debe ser 1 o menos.')
    .optional(),
  tasaErrorFecha: z
    .number()
    .finite('Debe ser un número finito.')
    .min(0, 'Debe ser 0 o más.')
    .max(1, 'Debe ser 1 o menos.')
    .optional(),
  retrasoMaximoDias: z
    .number()
    .int('Debe ser un número entero.')
    .min(0, 'No puede ser negativo.')
    .max(60, 'No puede pasar de 60 días.')
    .optional(),
  /** Fracción de pesos que llegan por mensaje y el dueño teclea: `declared`. */
  pesoPorMensaje: z
    .number()
    .finite('Debe ser un número finito.')
    .min(0, 'Debe ser 0 o más.')
    .max(1, 'Debe ser 1 o menos.')
    .optional(),
})

export type CapturaManualConfigurada = z.infer<typeof esquemaCapturaManual>

export type CapturaManual = {
  readonly tasaOlvido: number
  readonly tasaOlvidoPesaje: number
  readonly tasaErrorArete: number
  readonly tasaErrorPeso: number
  readonly tasaErrorFecha: number
  readonly retrasoMaximoDias: number
  readonly pesoPorMensaje: number
}

/**
 * Supuestos del laboratorio cuando el escenario no configura una tasa.
 *
 * No son datos del rancho. La corrida los marca como supuesto en su reporte.
 */
export const CAPTURA_POR_OMISION: CapturaManual = {
  tasaOlvido: 0.1,
  tasaOlvidoPesaje: 0.1,
  tasaErrorArete: 0.02,
  tasaErrorPeso: 0.02,
  tasaErrorFecha: 0.03,
  retrasoMaximoDias: 2,
  // Supuesto: tres de cada diez pesos llegan por mensaje y el dueño los teclea.
  // La verdad del simulador no dice cómo se capturó cada peso.
  pesoPorMensaje: 0.3,
}

const NOMBRES: Readonly<Record<keyof CapturaManual, string>> = {
  tasaOlvido: 'tasa de olvido de altas, nacimientos, aretes y salidas',
  tasaOlvidoPesaje: 'tasa de olvido de renglones de pesaje',
  tasaErrorArete: 'tasa de arete equivocado en un pesaje',
  tasaErrorPeso: 'tasa de error de dedo en el peso',
  tasaErrorFecha: 'tasa de fecha corrida en una sesión',
  retrasoMaximoDias: 'retraso máximo en días',
  pesoPorMensaje: 'fracción de pesos que llegan por mensaje',
}

const SUPUESTO = 'supuesto del laboratorio; el escenario no lo configura'

/**
 * Completa la configuración con los supuestos del laboratorio y devuelve qué
 * valores se tomaron por omisión, para que el reporte no los presente como
 * decisiones del escenario.
 */
export function resolverCaptura(configurada: CapturaManualConfigurada | undefined): {
  readonly config: CapturaManual
  readonly supuestos: readonly string[]
} {
  const supuestos: string[] = []

  const tomar = <Clave extends keyof CapturaManual>(clave: Clave): CapturaManual[Clave] => {
    const valor = configurada?.[clave]
    if (valor !== undefined) {
      return valor
    }
    const porOmision = CAPTURA_POR_OMISION[clave]
    supuestos.push(`${NOMBRES[clave]} = ${String(porOmision)} (${SUPUESTO})`)
    return porOmision
  }

  const tasaOlvido = tomar('tasaOlvido')

  let tasaOlvidoPesaje: number
  if (configurada?.tasaOlvidoPesaje !== undefined) {
    tasaOlvidoPesaje = configurada.tasaOlvidoPesaje
  } else if (configurada?.tasaOlvido !== undefined) {
    tasaOlvidoPesaje = configurada.tasaOlvido
    supuestos.push(
      `${NOMBRES.tasaOlvidoPesaje} = ${String(tasaOlvidoPesaje)} (hereda la tasa de olvido del escenario)`,
    )
  } else {
    tasaOlvidoPesaje = CAPTURA_POR_OMISION.tasaOlvidoPesaje
    supuestos.push(
      `${NOMBRES.tasaOlvidoPesaje} = ${String(tasaOlvidoPesaje)} (${SUPUESTO})`,
    )
  }

  const config: CapturaManual = {
    tasaOlvido,
    tasaOlvidoPesaje,
    tasaErrorArete: tomar('tasaErrorArete'),
    tasaErrorPeso: tomar('tasaErrorPeso'),
    tasaErrorFecha: tomar('tasaErrorFecha'),
    retrasoMaximoDias: tomar('retrasoMaximoDias'),
    pesoPorMensaje: tomar('pesoPorMensaje'),
  }

  return { config, supuestos }
}
