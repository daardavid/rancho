import type { Reporte, SeccionDeSesion } from './tipos.ts'

/**
 * Los dos reportes de la corrida (R-50): `reporte.md` para leer y
 * `reporte.json` para comparar.
 *
 * El JSON no lleva ni una marca de tiempo: el mismo escenario y la misma
 * semilla producen el mismo texto, byte por byte, y dos corridas se pueden
 * diferenciar con `diff`. El Markdown es una vista del mismo JSON, no una
 * segunda fuente: todo número de aquí está allá.
 *
 * Nada se redondea al escribir, salvo lo que el árbitro ya redondeó: el texto
 * es el mismo que se lee.
 */

export function reporteEnJson(reporte: Reporte): string {
  return `${JSON.stringify(reporte, null, 2)}\n`
}

export function reporteEnMarkdown(reporte: Reporte): string {
  const { metricas, escenario } = reporte
  const { cobertura, latencia, calidad } = metricas

  /**
   * La corrida de sesión no habla con RANCHO. Sus métricas de captura no
   * significan nada: no es que RANCHO esté vacío, es que no se le preguntó.
   * Imprimirlas como ceros y veinte discrepancias taparía la sección de sesión
   * con un diagnóstico inventado, así que se dice y no se imprimen.
   */
  const capturaEvaluada = reporte.capturaEvaluada ?? true

  const lineas: string[] = [
    `# Reporte de línea base: ${escenario.id}`,
    '',
    'Laboratorio de captura de RANCHO (INC-011, ADR-020). Datos sintéticos: no son del rancho real.',
    '',
    '## Escenario',
    '',
    `- Tipo de rancho: ${escenario.tipoRancho}`,
    `- Cabezas: ${String(escenario.cabezas)}`,
    `- Días: ${String(escenario.dias)}`,
    `- Semilla: ${String(escenario.semilla)}`,
    `- Eventos en la verdad: ${String(metricas.eventosEnLaVerdad)}`,
    '',
  ]

  if (capturaEvaluada) {
    lineas.push(
      '## Métricas',
      '',
      '| Métrica | Valor |',
      '| --- | --- |',
      `| Cobertura (hechos con registro) | ${String(cobertura.cubiertos)} de ${String(cobertura.eventos)} (${porcentaje(cobertura.cubiertos, cobertura.eventos)}) |`,
      `| Cobertura sobre lo que se intentó | ${porcentajeSuelto(metricas.coberturaSobreIntentados)} |`,
      `| Exactitud de lo cubierto | ${porcentajeSuelto(metricas.exactitud)} |`,
      `| Hechos exactos | ${String(cobertura.exactos)} |`,
      `| Faltantes (se intentó y no quedó) | ${String(cobertura.faltantes)} |`,
      `| No enviados por el emulador | ${String(cobertura.noEnviados)} |`,
      `| Sin destino en RANCHO | ${String(cobertura.sinDestino)} |`,
      `| Duplicados (hechos que la verdad no explica) | ${String(metricas.duplicados)} |`,
      `| Toques humanos | ${String(metricas.toquesHumanos)} |`,
      `| Toques humanos por 100 eventos | ${numero(metricas.toquesHumanosPorCien)} |`,
      `| Latencia promedio (horas) | ${numero(latencia.horasPromedio)} |`,
      `| Latencia mediana (horas) | ${numero(latencia.horasMediana)} |`,
      `| Latencia máxima (horas) | ${numero(latencia.horasMaxima)} |`,
      '',
      '## Calidad honesta',
      '',
      '| Dato | Valor |',
      '| --- | --- |',
      `| Pesos guardados en RANCHO | ${String(calidad.pesadosEnRancho)} |`,
      `| Guardados como medidos | ${String(calidad.medidosEnRancho)} |`,
      `| Medidos que salieron de la báscula | ${String(calidad.medidosHonestos)} |`,
      `| Medidos que se teclearon de un mensaje | ${String(calidad.medidosDeshonestos)} |`,
      `| Medidos sin clasificar por falta de traza | ${String(calidad.medidosSinClasificar)} |`,
      `| De la báscula y no guardados como medidos | ${String(calidad.basculaSinMedir)} |`,
      '',
      '## Eventos sin destino',
      '',
    )

    if (metricas.sinDestino.length === 0) {
      lineas.push('Ninguno: todo lo que pasó en la verdad tiene dónde guardarse hoy.')
    } else {
      for (const faltante of metricas.sinDestino) {
        lineas.push(`- **${faltante.tipo}**: ${String(faltante.eventos)}. ${faltante.motivo}`)
      }
    }
  } else {
    lineas.push(
      '## Métricas de captura: no evaluadas',
      '',
      'Esta corrida no mandó nada a RANCHO ni leyó lo que hay ahí, así que no puede decir qué se guardó: mide la cadena de captura contra la verdad, no la captura manual. Un cero aquí no es «RANCHO está vacío», es «no se preguntó».',
    )
  }

  lineas.push('', '## Supuestos', '')
  for (const supuesto of reporte.supuestos) {
    lineas.push(`- ${supuesto}`)
  }

  if (reporte.sesion !== undefined) {
    lineas.push(...seccionDeSesion(reporte.sesion))
  }

  if (capturaEvaluada) {
    lineas.push('', '## Las 20 peores discrepancias', '')
    if (reporte.peores.length === 0) {
      lineas.push('Ninguna: cada hecho de la verdad quedó igual en RANCHO.')
    } else {
      lineas.push(
        '| # | Día | Tipo | Evento | Qué pasó | Esperado | Encontrado |',
        '| --- | --- | --- | --- | --- | --- | --- |',
      )
      reporte.peores.forEach((discrepancia, indice) => {
        lineas.push(
          `| ${String(indice + 1)} | ${discrepancia.dia} | ${discrepancia.tipo} | ${escapar(discrepancia.evento)} | ${escapar(discrepancia.problema)} | ${escapar(discrepancia.esperado)} | ${escapar(discrepancia.encontrado)} |`,
        )
      })
    }
  }

  lineas.push('')
  return lineas.join('\n')
}

/**
 * La sección de la sesión por video con voz (R-64).
 *
 * Primero la tabla de las corridas —un renglón por nivel y por fuente— y
 * después los pesos que quedaron con el animal de otro, con las dudas que
 * llevaban. Un peso con el animal equivocado **sin** ninguna duda es un error
 * del producto y el reporte lo dice: no se esconde entre los números.
 */
function seccionDeSesion(sesion: SeccionDeSesion): readonly string[] {
  const lineas: string[] = [
    '',
    `## ${sesion.titulo}`,
    '',
    '| Nivel | Fuente | Días | Animales | Pesos | Perdidos | Duplicados | Error en kilos | Peor error | Animal equivocado | Filas | Con duda | Huecos | Toques humanos |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]

  for (const corrida of sesion.corridas) {
    lineas.push(
      `| ${corrida.nivel} | ${corrida.fuente} | ${String(corrida.dias)} | ` +
        `${String(corrida.animalesDeLaVerdad)} | ${String(corrida.pesosDetectados)} | ` +
        `${String(corrida.pesosPerdidos)} | ${String(corrida.duplicados)} | ` +
        `${String(corrida.errorEnKilos)} | ${corrida.peorErrorKilos ?? 'no aplica'} | ` +
        `${String(corrida.animalesEquivocados)} | ${String(corrida.filas)} | ` +
        `${String(corrida.filasConDuda)} | ${String(corrida.huecos)} | ` +
        `${String(corrida.toquesHumanos)} |`,
    )
  }

  lineas.push(
    '',
    '**Animal equivocado** es un peso que quedó con el arete de otro animal. **Toques humanos** es lo que el dueño tiene que revisar: cada fila con duda más cada hueco de pesaje.',
    '',
  )

  const silenciosos = sesion.equivocadosSinDuda
  lineas.push('### Pesos con el animal equivocado', '')
  if (sesion.equivocados.length === 0) {
    lineas.push('Ninguno: cada peso que se fijó quedó con el animal que de verdad subió.')
  } else {
    lineas.push(
      '| Nivel | Fuente | Día | Animal de la verdad | Kilos | Arete pegado | Dudas |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    )
    for (const equivocado of sesion.equivocados) {
      lineas.push(
        `| ${equivocado.nivel} | ${equivocado.fuente} | ${equivocado.dia} | ` +
          `${equivocado.animalDeLaVerdad} | ${equivocado.kilosDeLaVerdad} | ` +
          `${equivocado.aretePegado ?? 'sin arete'} | ` +
          `${equivocado.dudas.length === 0 ? '**ninguna**' : equivocado.dudas.join(', ')} |`,
      )
    }
  }

  if (silenciosos > 0) {
    lineas.push(
      '',
      `**Alarma:** ${String(silenciosos)} peso(s) con el animal equivocado no llevan ninguna duda. Un error que el dueño no tiene dónde revisar es un error del producto, no del rancho.`,
    )
  }

  lineas.push('', '### Supuestos de la sesión', '')
  for (const supuesto of sesion.supuestos) {
    lineas.push(`- ${supuesto}`)
  }

  if (sesion.niveles.length > 0) {
    lineas.push('', '### Tasas de falla de cada nivel', '')
    lineas.push(
      'Todas son supuestos del laboratorio, no medidas del rancho. Se imprimen completas para que un número se pueda leer junto a la manga que lo produjo.',
      '',
    )
    for (const nivel of sesion.niveles) {
      lineas.push(`**${nivel.nivel}**`, '')
      for (const tasa of nivel.tasas) {
        lineas.push(`- ${tasa.nombre}: ${tasa.valor}`)
      }
      lineas.push('')
    }
  }

  lineas.push(...desglosePorTemperamento(sesion))

  return lineas
}

/**
 * El desglose por temperamento (R-78), del 1 al 5.
 *
 * Va después de las tasas porque es su consecuencia: los números de aquí no se
 * pueden leer sin saber qué tan difícil era la manga. El título dice «supuesto»
 * para que nadie tome el tiempo extra o los pesos perdidos como una medida del
 * rancho: son los efectos que el laboratorio decidió a cada temperamento.
 */
function desglosePorTemperamento(sesion: SeccionDeSesion): readonly string[] {
  if (sesion.porTemperamento.length === 0) {
    return []
  }

  const lineas: string[] = [
    '',
    '### Efecto del temperamento en la captura (supuesto del laboratorio)',
    '',
    'Cada animal tiene un temperamento del 1 (tranquila) al 5 (muy brava). Los efectos que se miden aquí —más oscilación, más identidad faltante, más animal que se regresa— son supuestos del laboratorio: no hay una medición de chute score en el corral de Balancán.',
    '',
  ]

  for (const corrida of sesion.porTemperamento) {
    lineas.push(
      `**${corrida.nivel} · ${corrida.fuente}**`,
      '',
      '| Temperamento | Animales | Subieron | Pesos perdidos | Identidades faltantes | Tiempo extra en la báscula (s) |',
      '| --- | --- | --- | --- | --- | --- |',
    )
    for (const fila of corrida.filas) {
      lineas.push(
        `| ${String(fila.temperamento)} | ${String(fila.animales)} | ${String(fila.subieron)} | ` +
          `${String(fila.pesosPerdidos)} | ${String(fila.identidadesFaltantes)} | ` +
          `${(fila.tiempoExtraMs / 1000).toFixed(1)} |`,
      )
    }
    lineas.push('')
  }

  lineas.push(
    '**Tiempo extra** es lo que la báscula tardó de más en asentarse por el temperamento, contra un animal tranquilo con el mismo compás. **Identidades faltantes** cuenta los pesos que quedaron sin arete o con el arete de otro, más los animales que se regresaron sin subir. Todo se declara supuesto.',
    '',
  )

  return lineas
}

function porcentaje(parte: number, total: number): string {
  if (total === 0) {
    return 'no aplica'
  }
  return `${((parte / total) * 100).toFixed(2)} %`
}

/** Una fracción ya calculada por el árbitro (0 a 1), o `null`. */
function porcentajeSuelto(fraccion: number | null): string {
  return fraccion === null ? 'no aplica' : `${(fraccion * 100).toFixed(2)} %`
}

function numero(valor: number | null): string {
  return valor === null ? 'no aplica' : String(valor)
}

/** Una barra vertical rompe la tabla del Markdown; se escapa. */
function escapar(texto: string): string {
  return texto.replace(/\|/g, '\\|')
}
