import type { Reporte } from './tipos.ts'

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
  ]

  if (metricas.sinDestino.length === 0) {
    lineas.push('Ninguno: todo lo que pasó en la verdad tiene dónde guardarse hoy.')
  } else {
    for (const faltante of metricas.sinDestino) {
      lineas.push(`- **${faltante.tipo}**: ${String(faltante.eventos)}. ${faltante.motivo}`)
    }
  }

  lineas.push('', '## Supuestos', '')
  for (const supuesto of reporte.supuestos) {
    lineas.push(`- ${supuesto}`)
  }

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

  lineas.push('')
  return lineas.join('\n')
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
