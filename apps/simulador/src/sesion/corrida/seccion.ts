import type { FilaDeCorrida, SeccionDeSesion } from '../../arbitro/tipos'
import type { NivelDeCorrida } from './tipos'
import type { ResultadoDeCorrida } from './tipos'

/**
 * La sección de sesión del reporte del árbitro (R-64).
 *
 * Junta las corridas —un nivel por una fuente— en la forma que imprime
 * `reporte.md` y deja por escrito, junto a los números, de dónde sale cada
 * tasa. Ninguna tasa de esta corrida es una medida de la manga de Balancán:
 * todas son supuestos del laboratorio y así se declaran.
 */

const NOMBRE_DE_NIVEL: Readonly<Record<NivelDeCorrida, string>> = {
  bueno: 'bueno (manga cuidada, supuesto)',
  normal: 'normal (supuesto)',
  dificil: 'difícil (supuesto)',
}

export function seccionDeSesionDeLasCorridas(
  corridas: readonly ResultadoDeCorrida[],
): SeccionDeSesion {
  const filas: FilaDeCorrida[] = corridas.map((corrida) => ({
    nivel: NOMBRE_DE_NIVEL[corrida.nivel],
    fuente: corrida.fuente,
    dias: corrida.dias,
    animalesDeLaVerdad: corrida.animalesDeLaVerdad,
    pesosDetectados: corrida.pesosDetectados,
    pesosPerdidos: corrida.pesosPerdidos,
    duplicados: corrida.duplicados,
    errorEnKilos: corrida.errorEnKilos,
    peorErrorKilos: corrida.peorErrorKilos,
    animalesEquivocados: corrida.conAnimalEquivocado.length,
    filas: corrida.filas,
    filasConDuda: corrida.filasConDuda,
    huecos: corrida.huecos,
    toquesHumanos: corrida.toquesHumanos,
  }))

  const equivocados = corridas.flatMap((corrida) =>
    corrida.conAnimalEquivocado.map((equivocado) => ({
      nivel: NOMBRE_DE_NIVEL[corrida.nivel],
      fuente: corrida.fuente,
      dia: equivocado.dia,
      animalDeLaVerdad: equivocado.animalDeLaVerdad,
      kilosDeLaVerdad: equivocado.kilosDeLaVerdad,
      aretePegado: equivocado.aretePegado,
      dudas: equivocado.dudas,
    })),
  )

  return {
    titulo: 'Sesión de pesaje por video con voz (sesión simulada)',
    corridas: filas,
    equivocados,
    equivocadosSinDuda: equivocados.filter((equivocado) => equivocado.dudas.length === 0).length,
    supuestos: [
      'las tasas de falla de los tres niveles son supuestos del laboratorio: no hay una tasa medida en la manga de Balancán (OQ-SCALE-001 sigue abierta)',
      'la cámara se movió y la lente se ensució más en cada nivel; sus intensidades son supuestos del mismo laboratorio, calibrados con la medición del lector de R-58',
      'un nivel no se recorta para lucir: el difícil se queda en las fallas que el lector todavía entrega; una cámara que no lee nada esconde el resto de la cadena',
      'el compás de la sesión es de un animal cada 10 s de reloj: es un supuesto holgado para que la ventana de la voz no se traslape, no el ritmo del rancho',
      'la historia de la curva sale de los dos pesajes anteriores de la verdad: en RANCHO saldría de los pesos ya guardados del animal',
      'un animal que se fue con otro no subió solo y no cuenta como peso perdido: no hubo peso suyo que medir',
      'la verdad con que se compara es la del motor: los kilos del animal, no los de la pantalla; la tolerancia es de ±0.500 kg, media unidad de la pantalla',
      'la corrida por RFID solo identifica a los animales que la verdad dice que traen chip; el resto queda sin identidad y se cuenta como un toque humano',
      'la relación entre el chip y el arete SINIIGA sigue abierta (OQ-ID-001): cada fuente se compara contra su propio número, no contra el otro',
      'los pesos con el animal equivocado que el emparejador marca son candidatos para que el dueño los revise; ninguno se convierte en un hecho de RANCHO en esta corrida (la bandeja de capturas llega con su incremento)',
    ],
  }
}
