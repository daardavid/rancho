import {
  detectarPerfil,
  escaparBytes,
  leerCapturaDeArchivo,
  PUNTAJE_MINIMO,
  resumirBytes,
  type CandidatoDePerfil,
  type ResultadoDelDetector,
} from '@rancho/captura'

import { PERFILES_DE_ESTILO } from './perfiles.ts'

/**
 * La propuesta del detector, en español y para leerla en la terminal.
 *
 * Se separa del comando para poder probarla sin abrir archivos: el comando
 * lee, llama al detector y escribe esto.
 */

const NOMBRE_DEL_FINAL: Readonly<Record<string, string>> = {
  lf: 'LF (\\n)',
  cr: 'CR (\\r)',
  crlf: 'CR LF (\\r\\n)',
  ninguno: 'ninguno',
}

function lineaDeCandidato(candidato: CandidatoDePerfil, posicion: number): string[] {
  const lineas: string[] = []
  const marca = posicion === 1 ? '→' : ' '
  lineas.push(`${marca} ${posicion}. ${candidato.nombre} («${candidato.id}») — ${candidato.puntaje} de 100`)

  for (const motivo of candidato.motivos) {
    lineas.push(`      · ${motivo}`)
  }

  lineas.push(
    `      · Se probó con fin de línea ${NOMBRE_DEL_FINAL[candidato.finDeLineaDeLaPrueba] ?? candidato.finDeLineaDeLaPrueba}.`,
  )

  return lineas
}

/**
 * El texto que se imprime. Siempre dice qué se vio en los bytes, qué perfiles
 * se probaron y, si ninguno explica la captura, que hace falta la lectura por
 * cámara en vez de inventar un perfil.
 */
export function formatearDeteccion(
  resultado: ResultadoDelDetector,
  captura: {
    readonly archivo: string
    readonly bytes: number
    readonly resumen: ReturnType<typeof resumirBytes>
    readonly velocidad: number | null
  },
): string {
  const lineas: string[] = []

  lineas.push(`Captura: ${captura.archivo}`)
  lineas.push(
    `Bytes: ${String(captura.bytes)} — finales de línea: ${String(captura.resumen.crlf)} CR LF, ` +
      `${String(captura.resumen.lf)} LF, ${String(captura.resumen.cr)} CR.`,
  )

  if (captura.velocidad !== null) {
    lineas.push(
      `Velocidad anotada: ${String(captura.velocidad)} baudios. El detector no la puede confirmar ` +
        'desde los bytes; la tomó del archivo.',
    )
  } else {
    lineas.push(
      'Velocidad: no se anotó. No se puede deducir de los bytes; si el perfil no la fija, ' +
        'hace falta probar el puerto con una velocidad conocida.',
    )
  }

  if (resultado.pesoConocidoKilos !== null) {
    lineas.push(
      `Peso conocido: ${resultado.pesoConocidoKilos} kg ` +
        `(se acepta una diferencia de hasta ${resultado.toleranciaKilos ?? '0.500'} kg).`,
    )
  }

  lineas.push('')

  if (resultado.propuesta === null) {
    lineas.push('Ningún perfil conocido explica esta captura.')
    if (resultado.motivoSinPropuesta !== null) {
      lineas.push(`  ${resultado.motivoSinPropuesta}`)
    }
    lineas.push('')

    const conAlgo = resultado.candidatos.filter((candidato) => candidato.sondeo.mensajesConPeso > 0)
    if (conAlgo.length > 0) {
      lineas.push('Lo que alcanzó a reconocerse con cada perfil:')
      conAlgo.forEach((candidato, indice) => {
        lineas.push(...lineaDeCandidato(candidato, indice + 1))
      })
      lineas.push('')
    }

    if (resultado.sugerirCamara) {
      lineas.push(
        'Qué sigue: no se inventa un perfil para esta báscula. La salida es leer el número de la ' +
          'pantalla por cámara; esa lectura llega en otra tarea y hasta entonces se anota el peso a mano.',
      )
      lineas.push(
        'Si el aparato trae manual, mándalo: un perfil de marca entra con su manual o con tramas ' +
          'reales, no adivinando.',
      )
    }
  } else {
    const propuesta = resultado.propuesta
    lineas.push(`Propuesta: ${propuesta.nombre} («${propuesta.id}») con ${propuesta.puntaje} de 100.`)
    lineas.push('')
    for (const motivo of propuesta.motivos) {
      lineas.push(`  · ${motivo}`)
    }
    lineas.push('')

    if (propuesta.ajusteDeFinDeLinea !== null) {
      lineas.push(
        `Ajuste: el perfil declara fin de línea ${NOMBRE_DEL_FINAL[propuesta.ajusteDeFinDeLinea] ?? ''}, ` +
          `pero la captura se explica con ${NOMBRE_DEL_FINAL[propuesta.finDeLineaDeLaPrueba] ?? ''}. ` +
          'Es un cambio de conexión, no de estilo.',
      )
      lineas.push('')
    }

    const siguientes = resultado.candidatos.slice(1)
    if (siguientes.length > 0) {
      lineas.push('Los demás perfiles, de mejor a peor:')
      siguientes.forEach((candidato, indice) => {
        lineas.push(...lineaDeCandidato(candidato, indice + 2))
      })
      lineas.push('')
    }

    if (propuesta.puntaje < PUNTAJE_MINIMO + 15) {
      lineas.push(
        'Aviso: la propuesta no es contundente. Antes de darla por buena, graba otra captura con ' +
          'el animal quieto y, si se puede, con el peso conocido.',
      )
      lineas.push('')
    }

    const plan = resultado.planDeConexion
    if (plan !== null) {
      lineas.push('Para conectarla, en este orden:')
      lineas.push(`  1. Fin de línea: ${NOMBRE_DEL_FINAL[plan.finDeLinea] ?? plan.finDeLinea}.`)

      const primero = plan.velocidades[0]
      const resto = plan.velocidades.slice(1)
      lineas.push(
        `  2. Velocidad: empieza en ${String(primero ?? '')} baudios y sigue con ${resto.join(', ')}.`,
      )

      if (plan.velocidadDelArchivo !== null) {
        lineas.push(
          `     ${String(plan.velocidadDelArchivo)} baudios es la que anotaste al grabar; es la más probable.`,
        )
      }
      lineas.push(
        '     La velocidad no se puede saber desde los bytes: el detector no la confirma, la prueba el aparato.',
      )
      lineas.push('')
    }
  }

  return lineas.join('\n').trimEnd()
}

/** Corre el detector con los perfiles de estilo del laboratorio. */
export function detectarEnCaptura(
  bytes: Uint8Array,
  pesoConocido: string | null,
  velocidad: number | null = null,
): ResultadoDelDetector {
  return detectarPerfil(bytes, PERFILES_DE_ESTILO, {
    ...(pesoConocido === null ? {} : { pesoConocidoKilos: pesoConocido }),
    velocidadDeLaCaptura: velocidad,
  })
}

export { escaparBytes, leerCapturaDeArchivo, resumirBytes }
