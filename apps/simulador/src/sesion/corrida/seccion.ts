import type {
  CorridaPorTemperamento,
  FilaDeCorrida,
  SeccionDeSesion,
  TasaDeNivel,
} from '../../arbitro/tipos'
import { NIVELES_DE_FALLAS } from './niveles'
import type { FallasDelNivel, NivelDeCorrida, ResultadoDeCorrida } from './tipos'

/**
 * La sección de sesión del reporte del árbitro (R-64).
 *
 * Junta las corridas —un nivel por una fuente— en la forma que imprime
 * `reporte.md` y deja por escrito, junto a los números, de dónde sale cada
 * tasa. Ninguna tasa de esta corrida es una medida de la manga de Balancán:
 * todas son supuestos del laboratorio y así se declaran.
 *
 * Las tasas se imprimen en un bloque propio, no solo se declaran en prosa: un
 * conteo de pesos perdidos sin la tasa que lo produjo no se puede leer. Así se
 * compara el «normal» con el «difícil» sabiendo qué cambió en la manga.
 */

const NOMBRE_DE_NIVEL: Readonly<Record<NivelDeCorrida, string>> = {
  bueno: 'bueno (manga cuidada, supuesto)',
  normal: 'normal (supuesto)',
  dificil: 'difícil (supuesto)',
}

/** Los nombres con los que el dueño lee cada falla, no los del código. */
const NOMBRE_DE_FALLA: Readonly<Record<string, string>> = {
  lodo: 'cuadro con lodo',
  dosAnimales: 'dos animales en la báscula',
  noRegresaACero: 'báscula que no vuelve a cero',
  sinAsentar: 'animal que no se asienta',
  seRegresa: 'animal que se regresa sin pesarse',
  digitoMalOido: 'dígito mal oído',
  areteOmitido: 'arete no dicho',
  dichoTarde: 'arete dicho tarde',
  ruidoDeFondo: 'ruido de fondo',
  areteRepetido: 'arete dicho dos veces',
  lecturaPerdida: 'lectura del bastón perdida',
  lecturaDoble: 'lectura del bastón doble',
  lecturaDelVecino: 'lectura del animal vecino',
  bastonSinBateria: 'bastón sin batería',
}

const GRUPO_DE_LA_FALLA: Readonly<Record<keyof FallasDelNivel, string>> = {
  sesion: 'báscula',
  voz: 'voz',
  rfid: 'bastón',
}

/** Las tasas de un nivel, en el orden en que se declararon, no alfabético. */
export function tasasDelNivel(nivel: NivelDeCorrida): TasaDeNivel {
  const fallas = NIVELES_DE_FALLAS[nivel]
  const valores: { nombre: string; valor: string }[] = []

  const grupos: readonly (keyof FallasDelNivel)[] = ['sesion', 'voz', 'rfid']
  for (const grupo of grupos) {
    const tasas: Readonly<Record<string, number>> = fallas[grupo]
    for (const [nombre, valor] of Object.entries(tasas)) {
      const etiqueta = NOMBRE_DE_FALLA[nombre] ?? nombre
      valores.push({
        nombre: `${GRUPO_DE_LA_FALLA[grupo]}: ${etiqueta}`,
        valor: valor === 0 ? 'cero' : valor.toFixed(2),
      })
    }
  }

  return { nivel: NOMBRE_DE_NIVEL[nivel], tasas: valores }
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

  /** Un bloque de tasas por nivel corrido, sin repetirlo si corre en dos fuentes. */
  const nivelesCorridos = [...new Set(corridas.map((corrida) => corrida.nivel))]
  const niveles = nivelesCorridos.map((nivel) => tasasDelNivel(nivel))

  const porTemperamento: CorridaPorTemperamento[] = corridas.map((corrida) => ({
    nivel: NOMBRE_DE_NIVEL[corrida.nivel],
    fuente: corrida.fuente,
    filas: corrida.porTemperamento.map((fila) => ({
      temperamento: fila.temperamento,
      animales: fila.animales,
      subieron: fila.subieron,
      pesosPerdidos: fila.pesosPerdidos,
      identidadesFaltantes: fila.identidadesFaltantes,
      tiempoExtraMs: fila.tiempoExtraMs,
      perdidosPorAnimal: fila.perdidosPorAnimal,
    })),
  }))

  return {
    titulo: 'Sesión de pesaje por video con voz (sesión simulada)',
    corridas: filas,
    niveles,
    porTemperamento,
    equivocados,
    equivocadosSinDuda: equivocados.filter((equivocado) => equivocado.dudas.length === 0).length,
    supuestos: [
      'las tasas de falla de los tres niveles son supuestos del laboratorio: no hay una tasa medida en la manga de Balancán (OQ-SCALE-001 sigue abierta)',
      'los efectos del temperamento (oscilación más larga, más fallas, más animal que se regresa) son supuestos del laboratorio, no medidas del corral: la escala va del 1 al 5 y el 1 reproduce la manga de antes de R-78',
      'el temperamento es fijo por animal y sale de la distribución del escenario; no se mide en el rancho ni se guarda en RANCHO',
      'la cámara se movió y la lente se ensució más en cada nivel; sus intensidades son supuestos del mismo laboratorio, calibrados con la medición del lector de R-58',
      'un nivel no se recorta para lucir: el difícil se queda en las fallas que el lector todavía entrega; una cámara que no lee nada esconde el resto de la cadena',
      'el compás de la sesión es de un animal cada 10 s de reloj: es un supuesto holgado para que la ventana de la voz no se traslape, no el ritmo del rancho',
      'la historia de la curva sale de los dos pesajes anteriores de la verdad: en RANCHO saldría de los pesos ya guardados del animal',
      'un animal que se fue con otro no subió solo y no cuenta como peso perdido: no hubo peso suyo que medir',
      'un animal que se regresó de la manga es un hueco de pesaje: no es una baja ni una verificación del hato',
      'la verdad con que se compara es la del motor: los kilos del animal, no los de la pantalla; la tolerancia es de ±0.500 kg, media unidad de la pantalla',
      'la corrida por RFID solo identifica a los animales que la verdad dice que traen chip; el resto queda sin identidad y se cuenta como un toque humano',
      'la relación entre el chip y el arete SINIIGA sigue abierta (OQ-ID-001): cada fuente se compara contra su propio número, no contra el otro',
      'los pesos con el animal equivocado que el emparejador marca son candidatos para que el dueño los revise; ninguno se convierte en un hecho de RANCHO en esta corrida (la bandeja de capturas llega con su incremento)',
    ],
  }
}
