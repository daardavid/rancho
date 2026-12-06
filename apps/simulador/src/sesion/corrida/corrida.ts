import {
  cuadroDeResultado,
  detectarPesosEstables,
  emparejarSesion,
  leerIdentidadDeVoz,
  leerPantalla,
  EMPAREJADOR_POR_OMISION,
  type CuadroDePantalla,
  type HistoriaDeArete,
  type PesoEstable,
} from '@rancho/captura'

import type { FallasParciales } from '../../pantalla/tipos'
import { TEMPERAMENTOS, type Temperamento } from '../../motor/temperamento'
import { chipDeAnimal, emularRfid, identidadesDelBaston } from '../../rfid/index'
import { emularSesion, type PesajeDeLaVerdad } from '../index'
import { emularTranscripcion, digitosDelArete } from '../../voz/index'
import { NIVELES_DE_FALLAS, SIN_FALLAS } from './niveles'
import { diasDePesajeDeLaVerdad } from './verdad'
import type {
  DesglosePorTemperamento,
  DiaDePesaje,
  FallasDelNivel,
  FuenteDeCorrida,
  NivelDeCorrida,
  OpcionesDeLaCorrida,
  PesoConAnimalEquivocado,
  ResultadoDeCorrida,
  SuertesDeCorrida,
} from './tipos'

/**
 * La corrida completa de una sesión de pesaje por video con voz (R-64).
 *
 * Por cada día de pesaje de la verdad:
 *
 * 1. Se arma la sesión de báscula con el emulador de R-59, que produce el guion
 *    (quién subió, cuándo, con qué kilos) y los cuadros de la pantalla.
 * 2. Cada cuadro se pasa por el lector de R-58. Un cuadro tapado por el lodo se
 *    salta, que es lo que hace el celular cuando no ve nada.
 * 3. El detector de R-59 junta los pesos estables.
 * 4. La identidad llega por voz (R-60) o por el bastón (R-62).
 * 5. El emparejador de R-61 arma las filas candidatas y marca las dudas.
 *
 * Al final se compara contra la verdad: qué peso se perdió, cuál salió dos
 * veces, cuánto se equivocó en kilos y —lo que el dueño no puede permitirse—
 * qué peso quedó con el animal de otro.
 *
 * ### Cómo se mide
 *
 * La llave de la comparación es el **tiempo**, no el arete: un peso detectado
 * pertenece al animal de la verdad cuya subida cae entre el momento en que ese
 * animal subió y el momento en que se bajó. El arete no sirve para emparejar
 * la medición porque el arete equivocado es justo lo que se quiere medir; con
 * el arete como llave, un error de identidad se vería como un animal perdido y
 * otro inventado, y el error se escondería.
 *
 * Un animal que la báscula no pudo fijar —se movió y se fue, o se sumó con
 * otro— es un peso perdido. Un animal que se fue con otro no subió solo y no
 * cuenta como perdido: no hubo peso suyo que medir.
 *
 * Todo es determinista: el mismo escenario, la misma semilla y las mismas
 * opciones dan el mismo resultado, sin `Math.random()` ni la hora del reloj.
 */

/** Días sintéticos que no son del rancho real: el calendario de la corrida. */
const INICIO_DE_SESION_DIA = 'T16:00:00.000Z'

/**
 * El compás de la sesión: un animal cada 10 s de reloj.
 *
 * No es el ritmo de Balancán —es un supuesto del laboratorio—, pero tiene que
 * ser holgado: la voz llega hasta 5 s después de la subida y el emparejador
 * decide con esa ventana. Con un compás más apretado las ventanas se traslapan
 * y la corrida mediría el emparejador, no la cadena de captura.
 */
const COMPAS_DE_LA_SESION = Object.freeze({
  intervaloDeCuadroMs: 2000,
  esperaInicialMs: 2000,
  esperaEntreAnimalesMs: 0,
  subidaMs: 2000,
  oscilacionMs: 2000,
  estableMs: 4000,
  bajadaMs: 2000,
})

/**
 * Cuánto antes de la subida detectada puede haberse dicho el arete.
 *
 * No es un gusto: la voz se dice cuando el animal sube, pero el detector marca
 * la subida en el primer cuadro en que el número ya salió de cero, hasta un
 * cuadro **después** del momento en que el vaquero habló. Con un cuadro cada
 * 2 s, el arete llega hasta 2 s antes de la subida que ve el emparejador; a eso
 * se le suma el adelanto normal de la voz. Sin esta holgura, cada arete caería
 * fuera de la ventana de su propio peso y la corrida mediría un desfase de
 * relojes, no la captura.
 */
const ADELANTO_DE_VOZ_CON_LA_TOMA_MS =
  COMPAS_DE_LA_SESION.intervaloDeCuadroMs + EMPAREJADOR_POR_OMISION.adelantoDeVozMs

/** Con cuánta diferencia un peso detectado deja de ser el de la verdad. */
const TOLERANCIA_KILOS = 0.5

export function corridaDeSesion(
  escenario: {
    readonly id: string
    readonly semilla: number
  },
  eventos: readonly { readonly tipo: string }[],
  animales: readonly { readonly id: string; readonly chip: boolean }[],
  opciones: OpcionesDeLaCorrida = {},
): readonly ResultadoDeCorrida[] {
  const semilla = opciones.semilla ?? escenario.semilla
  const niveles = opciones.niveles ?? ['bueno', 'normal', 'dificil']
  const fuentes = opciones.fuentes ?? ['voz', 'rfid']
  const todosLosDias = diasDePesajeDeLaVerdad(eventos, animales)
  const maximo = opciones.maximoDeDias ?? todosLosDias.length
  const dias = recortarDias(todosLosDias.slice(0, Math.max(0, maximo)), opciones.maximoDeAnimalesPorDia)

  const resultados: ResultadoDeCorrida[] = []
  for (const nivel of niveles) {
    for (const fuente of fuentes) {
      resultados.push(
        correrNivel({
          escenario: escenario.id,
          semilla,
          nivel,
          fuente,
          dias,
          fallas: NIVELES_DE_FALLAS[nivel],
          fallasDePantalla: fallasDeLaFoto(nivel),
          ancho: opciones.ancho ?? 900,
          alto: opciones.alto ?? 380,
        }),
      )
    }
  }
  return resultados
}

/**
 * Recorta cada día a los primeros animales.
 *
 * Existe para la corrida chica de las pruebas: leer cuadros de pantalla cuesta
 * y una sesión de veinte animales tarda minutos. El recorte no cambia la verdad
 * de ningún animal —solo se dejan de pesar algunos— y la corrida lo dice en
 * `maximoDeAnimalesPorDia`.
 */
function recortarDias(
  dias: readonly DiaDePesaje[],
  maximoDeAnimales: number | undefined,
): readonly DiaDePesaje[] {
  if (maximoDeAnimales === undefined) {
    return dias
  }
  return dias.map((dia) => ({
    ...dia,
    pesajes: dia.pesajes.slice(0, Math.max(0, maximoDeAnimales)),
    aretesEsperados: dia.aretesEsperados.slice(0, Math.max(0, maximoDeAnimales)),
  }))
}

/**
 * La corrida con las fallas en cero, para la prueba del criterio de terminado.
 *
 * Es aparte de los tres niveles porque no es un nivel de manga: es la garantía
 * de que la cadena no inventa errores propios. Con la cámara limpia, la voz
 * clara y la báscula quieta, nada se pierde, nada se duplica y nadie queda con
 * el animal de otro.
 */
export function corridaSinFallas(
  escenario: {
    readonly id: string
    readonly semilla: number
  },
  eventos: readonly { readonly tipo: string }[],
  animales: readonly { readonly id: string; readonly chip: boolean }[],
  opciones: OpcionesDeLaCorrida = {},
): readonly ResultadoDeCorrida[] {
  const semilla = opciones.semilla ?? escenario.semilla
  const fuentes = opciones.fuentes ?? ['voz']
  const todosLosDias = diasDePesajeDeLaVerdad(eventos, animales)
  const maximo = opciones.maximoDeDias ?? todosLosDias.length
  const dias = recortarDias(todosLosDias.slice(0, Math.max(0, maximo)), opciones.maximoDeAnimalesPorDia)

  const resultados: ResultadoDeCorrida[] = []
  for (const fuente of fuentes) {
    resultados.push(
      correrNivel({
        escenario: escenario.id,
        semilla,
        nivel: 'bueno',
        fuente,
        dias,
        fallas: SIN_FALLAS,
        /** La cámara también limpia: nada tiene que ensuciar la cadena. */
        fallasDePantalla: {},
        ancho: opciones.ancho ?? 900,
        alto: opciones.alto ?? 380,
      }),
    )
  }
  return resultados
}

type EntradaDeUnNivel = {
  readonly escenario: string
  readonly semilla: number
  readonly nivel: NivelDeCorrida
  readonly fuente: FuenteDeCorrida
  readonly dias: readonly DiaDePesaje[]
  readonly fallas: FallasDelNivel
  /**
   * Las fallas de la foto que acompañan al nivel. Van explícitas y no se
   * derivan del nombre del nivel: la corrida con las fallas en cero corre bajo
   * la etiqueta `bueno` y tiene que quedarse con la cámara limpia, o mediría
   * las fallas de la cámara en vez de probar la cadena.
   */
  readonly fallasDePantalla: FallasParciales
  readonly ancho: number
  readonly alto: number
}

/** Lo que la corrida acumula de un temperamento (R-78). */
type CuentaDeTemperamento = {
  animales: number
  subieron: number
  pesosPerdidos: number
  identidadesFaltantes: number
  tiempoExtraMs: number
}

/** Los mismos campos que `SuertesDeCorrida`, pero mutables mientras se cuenta. */
type SuertesMutables = { -readonly [K in keyof SuertesDeCorrida]: number }

/** Los contadores de una corrida, que al final se vuelven un resultado. */
type Cuenta = {
  animalesDeLaVerdad: number
  pesosDetectados: number
  pesosPerdidos: number
  duplicados: number
  errorEnKilos: number
  peorErrorGramos: number | null
  conAnimalEquivocado: PesoConAnimalEquivocado[]
  filasConDuda: number
  filas: number
  huecos: number
  suertes: SuertesMutables
  porTemperamento: Map<Temperamento, CuentaDeTemperamento>
}

function cuentaVacia(): Cuenta {
  const porTemperamento = new Map<Temperamento, CuentaDeTemperamento>()
  for (const temperamento of TEMPERAMENTOS) {
    porTemperamento.set(temperamento, {
      animales: 0,
      subieron: 0,
      pesosPerdidos: 0,
      identidadesFaltantes: 0,
      tiempoExtraMs: 0,
    })
  }
  return {
    animalesDeLaVerdad: 0,
    pesosDetectados: 0,
    pesosPerdidos: 0,
    duplicados: 0,
    errorEnKilos: 0,
    peorErrorGramos: null,
    conAnimalEquivocado: [],
    filasConDuda: 0,
    filas: 0,
    huecos: 0,
    suertes: { claro: 0, conDuda: 0, sinArete: 0, otroAnimal: 0, perdido: 0, noPaso: 0 },
    porTemperamento,
  }
}

/** La cuenta de un temperamento; nunca falta porque la cuenta nace completa. */
function cuentaDeTemperamento(cuenta: Cuenta, temperamento: Temperamento): CuentaDeTemperamento {
  const actual = cuenta.porTemperamento.get(temperamento)
  if (actual !== undefined) {
    return actual
  }
  const nueva: CuentaDeTemperamento = {
    animales: 0,
    subieron: 0,
    pesosPerdidos: 0,
    identidadesFaltantes: 0,
    tiempoExtraMs: 0,
  }
  cuenta.porTemperamento.set(temperamento, nueva)
  return nueva
}

function correrNivel(entrada: EntradaDeUnNivel): ResultadoDeCorrida {
  const cuenta = cuentaVacia()

  /**
   * Las fallas de la foto ya vienen con el nivel: el barro ensucia la lente y
   * el celular se mueve. Son supuestos del laboratorio, como todas las tasas, y
   * van en el reporte. Llegan resueltas desde fuera para que la corrida sin
   * fallas pueda correr con la cámara limpia aunque se etiquete `bueno`.
   */
  for (const dia of entrada.dias) {
    correrDia(entrada, dia, entrada.fallasDePantalla, cuenta)
  }

  return {
    escenario: entrada.escenario,
    semilla: entrada.semilla,
    nivel: entrada.nivel,
    fuente: entrada.fuente,
    dias: entrada.dias.length,
    animalesDeLaVerdad: cuenta.animalesDeLaVerdad,
    pesosDetectados: cuenta.pesosDetectados,
    pesosPerdidos: cuenta.pesosPerdidos,
    duplicados: cuenta.duplicados,
    errorEnKilos: cuenta.errorEnKilos,
    peorErrorKilos:
      cuenta.peorErrorGramos === null ? null : textoDeGramos(cuenta.peorErrorGramos),
    conAnimalEquivocado: cuenta.conAnimalEquivocado,
    filasConDuda: cuenta.filasConDuda,
    filas: cuenta.filas,
    huecos: cuenta.huecos,
    toquesHumanos: cuenta.filasConDuda + cuenta.huecos,
    suertes: cuenta.suertes,
    porTemperamento: desglosePorTemperamento(cuenta),
  }
}

/**
 * El desglose por temperamento, del 1 al 5, ya ordenado.
 *
 * Siempre salen los cinco renglones, aunque un temperamento no haya aparecido en
 * el día: un cero es información —ese hato no tenía animales bravos— y una
 * tabla que salta renglones según la semilla no se puede leer. La tasa de pesos
 * perdidos por animal subido se calcula aquí y queda `null` cuando no subió
 * ninguno, que es «no aplica» y no un cero que parezca una manga perfecta.
 */
function desglosePorTemperamento(cuenta: Cuenta): readonly DesglosePorTemperamento[] {
  return TEMPERAMENTOS.map((temperamento): DesglosePorTemperamento => {
    const parcial = cuentaDeTemperamento(cuenta, temperamento)
    return {
      temperamento,
      animales: parcial.animales,
      subieron: parcial.subieron,
      pesosPerdidos: parcial.pesosPerdidos,
      identidadesFaltantes: parcial.identidadesFaltantes,
      tiempoExtraMs: parcial.tiempoExtraMs,
      perdidosPorAnimal:
        parcial.subieron > 0 ? parcial.pesosPerdidos / parcial.subieron : null,
    }
  })
}

/**
 * Las fallas de la cámara para un nivel.
 *
 * Con la pantalla limpia, la corrida mide la cadena de captura; con la lente
 * sucia, mide lo que de verdad pasa en el corral. Las intensidades son
 * supuestos del laboratorio, del mismo tipo que las de la sesión, y el reporte
 * las declara. Están calibradas con la medición del lector de R-58: con
 * `dificil` el lector sigue entregando pesos estables, pero pierde cuadros, que
 * es lo que se quiere comparar. Una cámara tan sucia que no se lea nada no
 * enseña nada: deja el nivel en cero y esconde el resto de la cadena.
 */
function fallasDeLaFoto(nivel: NivelDeCorrida): FallasParciales {
  switch (nivel) {
    case 'bueno':
      return { giro: 0.2, perspectiva: 0.2 }
    case 'normal':
      return {
        ruido: 0.15,
        desenfoque: 0.1,
        reflejo: 0.1,
        pocaLuz: 0.15,
        giro: 0.4,
        perspectiva: 0.4,
      }
    case 'dificil':
      return {
        ruido: 0.2,
        desenfoque: 0.12,
        reflejo: 0.12,
        pocaLuz: 0.2,
        giro: 0.5,
        perspectiva: 0.5,
      }
  }
}

function correrDia(
  entrada: EntradaDeUnNivel,
  dia: DiaDePesaje,
  fallasDePantalla: FallasParciales,
  cuenta: Cuenta,
): void {
  const pesajes: readonly PesajeDeLaVerdad[] = dia.pesajes.map((pesaje) => ({
    animalId: pesaje.animalId,
    arete: pesaje.arete,
    kilos: pesaje.kilos,
    conChip: pesaje.conChip,
    temperamento: pesaje.temperamento,
  }))

  const sesion = emularSesion(pesajes, {
    ...COMPAS_DE_LA_SESION,
    semilla: entrada.semilla,
    inicio: `${dia.dia}${INICIO_DE_SESION_DIA}`,
    ancho: entrada.ancho,
    alto: entrada.alto,
    fallas: entrada.fallas.sesion,
    fallasDePantalla,
  })

  const cuadros: CuadroDePantalla[] = sesion.cuadros.map((cuadro) => {
    if (cuadro.dudoso) {
      return { ocurridoEn: cuadro.ocurridoEn, texto: '', lectura: null, confianza: 0 }
    }
    const lectura = leerPantalla(
      cuadro.imagen,
      {
        esquinas: [...cuadro.verdad.region] as [
          { readonly x: number; readonly y: number },
          { readonly x: number; readonly y: number },
          { readonly x: number; readonly y: number },
          { readonly x: number; readonly y: number },
        ],
        digitos: 6,
        estilo: cuadro.verdad.estilo,
        unidad: 'kg',
      },
      { ocurridoEn: cuadro.ocurridoEn },
    )
    return cuadroDeResultado(lectura, cuadro.ocurridoEn)
  })

  const detectado = detectarPesosEstables(cuadros)

  const identidades =
    entrada.fuente === 'voz'
      ? identidadesDeVoz(sesion, entrada.semilla, entrada.fallas.voz)
      : identidadesDeRfid(sesion, entrada.semilla, entrada.fallas.rfid)

  const emparejado = emparejarSesion(
    {
      pesos: detectado.pesos,
      identidades,
      historia: entrada.fuente === 'voz' ? historiaDeLaSesion(dia, entrada.dias) : undefined,
      esperados: dia.pesajes
        .map((pesaje) => identidadEsperada(pesaje, entrada.fuente))
        .filter((arete): arete is string => arete !== null),
    },
    entrada.fuente === 'voz'
      ? {
          adelantoDeVozMs: ADELANTO_DE_VOZ_CON_LA_TOMA_MS,
          adelantoEsperadoMs: COMPAS_DE_LA_SESION.intervaloDeCuadroMs,
        }
      : {},
  )

  cuenta.pesosDetectados += detectado.pesos.length
  cuenta.filas += emparejado.filas.length
  cuenta.filasConDuda += emparejado.filas.filter((fila) => fila.dudas.length > 0).length
  cuenta.huecos += emparejado.esperadosSinPeso.length

  medirContraLaVerdad({ sesion, detectado: detectado.pesos, emparejado, entrada, dia, cuenta })
}

/**
 * La identidad que se espera de un animal según la fuente.
 *
 * La voz dice los dígitos del arete SINIIGA; el bastón lee el número del chip,
 * que es otro número. Comparar uno con el otro cerraría `OQ-ID-001` por la
 * puerta de atrás, así que cada fuente usa su propio número y el chip solo se
 * espera del animal que la verdad dice que lo trae.
 */
function identidadEsperada(
  animal: {
    readonly animalId: string
    readonly arete: string | null
    readonly conChip: boolean
  },
  fuente: FuenteDeCorrida,
): string | null {
  if (fuente === 'voz') {
    return digitosDelArete(animal.arete)
  }
  return animal.conChip ? chipDeAnimal(animal.animalId) : null
}

/** La identidad por voz: el transcriptor de R-60, el lector y el emparejador. */
function identidadesDeVoz(
  sesion: ReturnType<typeof emularSesion>,
  semilla: number,
  fallas: FallasDelNivel['voz'],
) {
  const transcripcion = emularTranscripcion(sesion, { semilla, fallas })
  const identidades = []
  for (const lectura of transcripcion.lecturas) {
    const leida = leerIdentidadDeVoz(lectura.texto, lectura.ocurridoEn, {
      confianzaDelTranscriptor: lectura.confianza,
    })
    if (leida.ok) {
      identidades.push(leida.lectura)
    }
  }
  return identidades
}

/** La identidad por bastón: el emulador de R-62 y el lector de RFID. */
function identidadesDeRfid(
  sesion: ReturnType<typeof emularSesion>,
  semilla: number,
  fallas: FallasDelNivel['rfid'],
) {
  const rfid = emularRfid(sesion, { semilla, fallas })
  return identidadesDelBaston(rfid)
}

/**
 * La historia de cada arete para revisar la curva.
 *
 * Es lo que RANCHO ya sabría del animal antes de este día: sus dos últimos
 * pesajes, la ganancia diaria que hicieron y el día del último. Sin dos pesos
 * anteriores no hay ganancia que esperar, y eso se queda desconocido en vez de
 * suponerse. Solo se arma para la fuente de voz: el bastón lee un número que no
 * es el arete SINIIGA (`OQ-ID-001` sigue abierta) y comparar la curva contra un
 * arete que no es el del animal sería inventar.
 */
function historiaDeLaSesion(
  dia: DiaDePesaje,
  dias: readonly DiaDePesaje[],
): readonly HistoriaDeArete[] | undefined {
  const anteriores = dias.filter((otro) => otro.dia < dia.dia)
  if (anteriores.length === 0) {
    return undefined
  }

  const historia: HistoriaDeArete[] = []
  for (const pesaje of dia.pesajes) {
    const digitos = digitosDelArete(pesaje.arete)
    if (digitos === null) {
      continue
    }

    const suyos = anteriores.flatMap((otro) =>
      otro.pesajes
        .filter((candidato) => candidato.animalId === pesaje.animalId)
        .map((candidato) => ({ dia: otro.dia, kilos: candidato.kilos })),
    )

    const ultimo = suyos[suyos.length - 1]
    const anterior = suyos[suyos.length - 2]
    const diasEntre = ultimo !== undefined && anterior !== undefined ? diasDe(anterior.dia, ultimo.dia) : null
    const ganancia =
      ultimo !== undefined && anterior !== undefined && diasEntre !== null && diasEntre > 0
        ? ((Number(ultimo.kilos) - Number(anterior.kilos)) / diasEntre).toFixed(3)
        : null

    historia.push({
      arete: digitos,
      ultimoPesoKilos: ultimo === undefined ? null : ultimo.kilos,
      ultimoPesoEn: ultimo === undefined ? null : ultimo.dia,
      gananciaDiariaKilos: ganancia,
    })
  }
  return historia
}

function diasDe(desde: string, hasta: string): number | null {
  const a = Date.parse(`${desde}T00:00:00Z`)
  const b = Date.parse(`${hasta}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return null
  }
  return Math.round((b - a) / 86_400_000)
}

type EntradaDeMedicion = {
  readonly sesion: ReturnType<typeof emularSesion>
  readonly detectado: readonly PesoEstable[]
  readonly emparejado: ReturnType<typeof emparejarSesion>
  readonly entrada: EntradaDeUnNivel
  readonly dia: DiaDePesaje
  readonly cuenta: Cuenta
}

/**
 * Compara lo detectado contra la verdad, animal por animal.
 *
 * La llave es el tiempo: un peso es de un animal cuando su subida cae entre la
 * subida y la bajada de ese animal en el guion. Así el arete equivocado no
 * confunde la cuenta —se mide aparte— y un peso de más se ve como duplicado.
 */
function medirContraLaVerdad({
  sesion,
  detectado,
  emparejado,
  entrada,
  dia,
  cuenta,
}: EntradaDeMedicion): void {
  const pesos = [...detectado].sort(
    (a, b) => Date.parse(a.subioEn) - Date.parse(b.subioEn),
  )
  const filasPorPeso = new Map(
    emparejado.filas
      .filter((fila) => fila.peso !== null)
      .map((fila) => [fila.peso?.subioEn ?? '', fila] as const),
  )

  /** Qué pesos ya se llevó un animal de la verdad, para contar los de más. */
  const usados = new Set<string>()

  for (const animal of sesion.guion) {
    const temperamento = cuentaDeTemperamento(cuenta, animal.temperamento)
    temperamento.animales += 1
    temperamento.tiempoExtraMs += Math.max(0, animal.tiempoExtraPorTemperamentoMs)

    /**
     * Un animal que se fue con otro subió, pero su peso no es suyo: la báscula
     * mostró la suma. No cuenta como perdido ni como animal pesado, y tampoco
     * entra a `animalesDeLaVerdad`.
     */
    if (animal.subioEn === null || animal.consumidoPor !== null) {
      /**
       * El animal que se regresó de la manga (R-78) es un hueco de pesaje, no
       * una baja: no subió y no se le inventa un peso. Entra en las identidades
       * faltantes de su temperamento porque, en la práctica, de ese animal no
       * quedó nada capturado.
       */
      if (animal.fallas.includes('se-regreso')) {
        temperamento.identidadesFaltantes += 1
      }
      cuenta.suertes.noPaso += 1
      continue
    }

    cuenta.animalesDeLaVerdad += 1
    temperamento.subieron += 1
    const desde = Date.parse(animal.subioEn)
    const hasta = animal.bajoEn === null ? desde + Number.MAX_SAFE_INTEGER / 4 : Date.parse(animal.bajoEn)

    const suyos = pesos.filter((peso) => {
      const t = Date.parse(peso.subioEn)
      return t >= desde && t < hasta && !usados.has(peso.subioEn)
    })

    if (suyos.length === 0) {
      cuenta.suertes.perdido += 1
      cuenta.pesosPerdidos += 1
      temperamento.pesosPerdidos += 1
      continue
    }

    /** El primero es el de su subida; el resto son pesos de más. */
    const [principal, ...sobrantes] = suyos
    for (const peso of suyos) {
      usados.add(peso.subioEn)
    }
    cuenta.duplicados += sobrantes.length

    if (principal !== undefined) {
      medirPesoDeUnAnimal({ principal, animal, filasPorPeso, entrada, dia, cuenta })
    }
  }

  /** Los pesos que ningún animal de la verdad explica también son de más. */
  for (const peso of pesos) {
    if (!usados.has(peso.subioEn)) {
      cuenta.duplicados += 1
    }
  }
}

type PesoDeUnAnimal = {
  readonly principal: PesoEstable
  readonly animal: ReturnType<typeof emularSesion>['guion'][number]
  readonly filasPorPeso: ReadonlyMap<string, ReturnType<typeof emparejarSesion>['filas'][number]>
  readonly entrada: EntradaDeUnNivel
  readonly dia: DiaDePesaje
  readonly cuenta: Cuenta
}

/**
 * Qué dice la verdad de una fila ya emparejada: si el arete que cargó es el del
 * animal que de verdad subió, si no lo es, o si no hay ninguno.
 *
 * Está aparte y es pura para que la regla se pueda probar sola, sin leer un
 * cuadro de pantalla:
 *
 * - Sin arete en la fila no hay identidad que juzgar: es un toque humano, no un
 *   error de identidad.
 * - Con un animal que no tiene identidad esperada (sin chip en el bastón, o con
 *   un arete que la voz no puede decir) cualquier arete que cargue la fila es
 *   ajeno: solo pudo salir de la lectura de otro animal.
 * - Con una identidad esperada, el arete tiene que ser exactamente esa. No se
 *   compara por parecido ni se completa.
 */
export type VeredictoDeIdentidad = 'sin-arete' | 'propio' | 'equivocado'

export function veredictoDeIdentidad(
  esperada: string | null,
  areteDeLaFila: string | null,
): VeredictoDeIdentidad {
  if (areteDeLaFila === null) {
    return 'sin-arete'
  }
  if (esperada === null) {
    return 'equivocado'
  }
  return areteDeLaFila === esperada ? 'propio' : 'equivocado'
}

function medirPesoDeUnAnimal({
  principal,
  animal,
  filasPorPeso,
  entrada,
  dia,
  cuenta,
}: PesoDeUnAnimal): void {
  const diferencia = diferenciaEnGramos(principal.kilos, animal.kilos)
  if (diferencia !== null && diferencia > TOLERANCIA_KILOS * 1000) {
    cuenta.errorEnKilos += 1
    if (cuenta.peorErrorGramos === null || diferencia > cuenta.peorErrorGramos) {
      cuenta.peorErrorGramos = diferencia
    }
  }

  const fila = filasPorPeso.get(principal.subioEn)
  const temperamento = cuentaDeTemperamento(cuenta, animal.temperamento)
  if (fila === undefined) {
    /** El detector fijó un peso que el emparejador no devolvió: no debería pasar. */
    cuenta.suertes.sinArete += 1
    temperamento.identidadesFaltantes += 1
    return
  }

  const dudas = fila.dudas.map((duda) => duda.tipo)
  const veredicto = veredictoDeIdentidad(identidadEsperada(animal, entrada.fuente), fila.arete)

  if (veredicto === 'sin-arete') {
    cuenta.suertes.sinArete += 1
    temperamento.identidadesFaltantes += 1
    return
  }

  if (veredicto === 'equivocado') {
    cuenta.suertes.otroAnimal += 1
    temperamento.identidadesFaltantes += 1
    cuenta.conAnimalEquivocado.push({
      animalDeLaVerdad: animal.animalId,
      kilosDeLaVerdad: animal.kilos,
      aretePegado: fila.arete,
      dudas,
      fuente: entrada.fuente,
      dia: dia.dia,
    })
    return
  }

  if (dudas.length > 0) {
    cuenta.suertes.conDuda += 1
    return
  }

  cuenta.suertes.claro += 1
}

/** Gramos absolutos entre dos pesos en kilos; `null` si alguno no se lee. */
function diferenciaEnGramos(a: string, b: string): number | null {
  const primero = interpretar(a)
  const segundo = interpretar(b)
  if (primero === null || segundo === null) {
    return null
  }
  return Math.abs(primero - segundo)
}

const PATRON_KILOS = /^(\d+)(?:\.(\d{1,3}))?$/

function interpretar(texto: string): number | null {
  const partes = PATRON_KILOS.exec(texto.trim())
  if (partes === null) {
    return null
  }
  const enteros = Number(partes[1])
  const decimales = Number((partes[2] ?? '').padEnd(3, '0'))
  const gramos = enteros * 1000 + decimales
  return Number.isSafeInteger(gramos) ? gramos : null
}

function textoDeGramos(gramos: number): string {
  const enteros = Math.trunc(gramos / 1000)
  const resto = String(gramos % 1000).padStart(3, '0')
  return `${enteros}.${resto}`
}
