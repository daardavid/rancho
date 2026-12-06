import type { Escenario } from '../escenario/esquema.ts'
import { interpretarKilos } from '../captura/kilos.ts'
import type { TrazaDeCaptura } from '../captura/manual.ts'
import type {
  AnimalEnVerdad,
  Evento,
  EventoPesaje,
} from '../motor/tipos.ts'
import type {
  AnimalEnRancho,
  ConteoDeMetrica,
  Discrepancia,
  EntradaDelArbitro,
  EvaluacionDeEvento,
  IdentidadDeAnimales,
  Latencia,
  MetricasDeCalidad,
  OpcionesDelArbitro,
  Reporte,
  SinDestino,
  EstadoDeEvento,
} from './tipos.ts'
import { TOLERANCIA_KILOS_POR_OMISION } from './tipos.ts'

/**
 * El árbitro (R-50, ADR-020).
 *
 * Compara, hecho por hecho, la verdad del motor con lo que quedó en RANCHO.
 * No inventa nada: cuando algo no se puede saber —de dónde salió un peso, si
 * alguien lo tecleó— lo dice como supuesto o como «sin clasificar», y nunca lo
 * da por bueno.
 *
 * Reglas que respeta:
 *
 * - Un peso `measured` en RANCHO solo cuenta como honesto si la traza del
 *   emulador dice que salió de una báscula. Un peso tecleado de un mensaje que
 *   quedó como `measured` es un hecho de calidad falsa y se reporta así.
 * - Un hueco («esperado y no pesado») no es un peso ni una baja: no completa
 *   la cobertura de un pesaje ni suma a los duplicados.
 * - Un duplicado es un hecho de RANCHO que ninguna verdad explica. Si aparece
 *   porque el arete se equivocó, el ejemplo lo muestra; el árbitro no adivina
 *   la intención de quien tecleó.
 * - Las tolerancias y los supuestos van en el reporte; no se esconden.
 */

/** Una verdad de tipo que hoy no tiene dónde guardarse en RANCHO. */
const SIN_DESTINO: Readonly<Record<string, string>> = {
  faltante:
    'un faltante no confirmado no es una baja; RANCHO no tiene un hecho de «no se encontró»',
  destete: 'RANCHO tiene destete, pero este cliente de captura no lo manda',
  movimiento: 'RANCHO tiene potreros, pero este cliente de captura no lo manda',
}

const MOTIVO_DE_SALIDA: Readonly<Record<string, string>> = {
  venta: 'sale',
  muerte: 'death',
}

/** El peso tal como lo vio la verdad, para comparar contra lo guardado. */
type PesoEsperado = {
  readonly kilos: string
  readonly gramos: bigint
}

/**
 * Lo que la persona hizo con este hecho, según la traza del emulador.
 *
 * `sinTraza` no es «no enviado»: el hecho se intentó y se empareja, pero el
 * árbitro no puede decir cuándo se tecleó ni de dónde salió un peso, así que
 * deja la latencia y el canal en blanco en vez de inventarlos.
 */
type Intento =
  | { readonly clase: 'hecho'; readonly diaDelTecleo: string }
  | {
      readonly clase: 'peso'
      readonly diaDelTecleo: string
      readonly canal: 'bascula' | 'mensaje'
    }
  | { readonly clase: 'hueco' }
  | { readonly clase: 'sinTraza' }

/** Un hecho que RANCHO debería tener, con lo mínimo para compararlo. */
type Expectativa = {
  readonly tipo: string
  /** Descripción corta y estable para el reporte y el orden. */
  readonly evento: string
  /** El animal en la verdad. */
  readonly animalId: string | null
  /** El día del hecho según la verdad. */
  readonly dia: string
  readonly intento: Intento | null
  /** Solo en un alta: el sexo y la categoría que la verdad declara. */
  readonly alta?: { readonly sexo: string; readonly categoria: string }
  /** Solo en una marca: el valor que la verdad declara. */
  readonly marca?: string
  /** En una marca: el día desde cuándo se trae no se conoce (el parto no lo anota). */
  readonly sinFecha?: boolean
  /** Solo en un pesaje. */
  readonly peso?: PesoEsperado
}

/** Un hecho guardado en RANCHO que el árbitro puede emparejar. */
type Registro =
  | { readonly clase: 'marca'; readonly animalId: string; readonly valor: string; readonly dia: string }
  | { readonly clase: 'nacimiento'; readonly animalId: string; readonly dia: string | null }
  | {
      readonly clase: 'peso'
      readonly animalId: string
      readonly dia: string
      readonly kilos: string
      readonly calidad: string
    }

/** Lo que el árbitro aprendió al emparejar un peso. Alimenta la calidad. */
type CanalObservado = {
  readonly canal: 'bascula' | 'mensaje'
  readonly calidad: string
}

export function arbitrar(
  escenario: Escenario,
  entrada: EntradaDelArbitro,
  opciones: OpcionesDelArbitro = {},
): Reporte {
  const tolerancia = opciones.toleranciaKilos ?? TOLERANCIA_KILOS_POR_OMISION
  const gramosDeTolerancia = gramosDe(tolerancia, 'la tolerancia de kilos')
  // La traza manda; sin traza, la identidad que declaró el emulador sigue
  // sirviendo para saber qué animales son de esta corrida y con qué id.
  const identidad = entrada.traza?.identidad ?? entrada.identidad
  const registros = soloDeLaCaptura(entrada.registros, identidad)
  const indice = indexar(registros)
  const consumidos = new Set<Registro>()
  const expectativas = expandirVerdad(entrada.eventos, entrada.traza)

  const evaluaciones: EvaluacionDeEvento[] = []
  const discrepancias: Discrepancia[] = []
  const latencias: number[] = []
  const canales: CanalObservado[] = []

  const supuestos = [
    'la traza de la captura la declara el emulador: RANCHO no sabe cuántos toques hubo ni de dónde salió un peso',
    'un alta se compara por el animal registrado, su sexo y su categoría; RANCHO no guarda el peso inicial',
    `un peso se da por exacto dentro de ±${tolerancia} kg; una diferencia mayor es otro peso, no redondeo`,
    'un hueco no se cuenta como peso: no completa la cobertura de un pesaje ni suma a los duplicados',
    'un hecho de RANCHO que ninguna verdad explica se cuenta como duplicado, aunque el motivo haya sido un arete equivocado',
    'solo se juzgan los animales que esta corrida registró: los de otra corrida en el mismo RANCHO no entran',
  ]

  for (const expectativa of expectativas) {
    const resultado = evaluar(expectativa, indice, consumidos, {
      identidad,
      gramosDeTolerancia,
      tolerancia,
      animales: registros.animales,
    })

    evaluaciones.push(resultado.evaluacion)
    if (resultado.evaluacion.latenciaHoras !== null) {
      latencias.push(resultado.evaluacion.latenciaHoras)
    }
    if (resultado.discrepancia !== null) {
      discrepancias.push(resultado.discrepancia)
    }
    if (resultado.canal !== null) {
      canales.push(resultado.canal)
    }
  }

  if (entrada.traza === undefined) {
    supuestos.push(
      'sin traza de captura no se puede juzgar la calidad honesta ni la latencia; esas métricas salen vacías',
    )
  }

  const cobertura = contarCobertura(evaluaciones)
  const intentados = cobertura.cubiertos + cobertura.faltantes
  const eventosEnLaVerdad = evaluaciones.length

  return {
    escenario: {
      id: escenario.id,
      tipoRancho: escenario.tipoRancho,
      cabezas: escenario.cabezas,
      dias: escenario.dias,
      semilla: escenario.semilla,
    },
    supuestos,
    metricas: {
      eventosEnLaVerdad,
      cobertura,
      coberturaSobreIntentados:
        intentados === 0 ? null : redondear(cobertura.cubiertos / intentados, 4),
      exactitud:
        cobertura.cubiertos === 0 ? null : redondear(cobertura.exactos / cobertura.cubiertos, 4),
      duplicados: contarDuplicados(indice, consumidos),
      toquesHumanos: entrada.traza?.toquesHumanos ?? 0,
      toquesHumanosPorCien:
        entrada.traza === undefined || eventosEnLaVerdad === 0
          ? null
          : redondear((entrada.traza.toquesHumanos / eventosEnLaVerdad) * 100, 2),
      latencia: resumirLatencia(latencias, eventosEnLaVerdad - latencias.length),
      calidad: medirCalidad(registros.pesos, canales),
      sinDestino: contarSinDestino(expectativas),
    },
    peores: peores(discrepancias, 20),
  }
}

/**
 * Deja solo lo que esta corrida registró.
 *
 * Un mismo RANCHO puede tener animales de otra corrida del laboratorio. Esos no
 * son duplicados ni faltantes de esta captura: el árbitro mide esta corrida, y
 * su llave es la identidad que declaró el emulador. Sin llave —una identidad
 * vacía— no hay con qué separar y se juzga todo lo que llegó.
 */
function soloDeLaCaptura(
  registros: EntradaDelArbitro['registros'],
  identidad: IdentidadDeAnimales,
): EntradaDelArbitro['registros'] {
  const propios = new Set(Object.values(identidad))
  if (propios.size === 0) {
    return registros
  }
  return {
    animales: registros.animales.filter((animal) => propios.has(animal.id)),
    pesos: registros.pesos.filter((peso) => propios.has(peso.animalId)),
    nacimientos: registros.nacimientos.filter((nacimiento) =>
      propios.has(nacimiento.animalId),
    ),
  }
}

/**
 * Convierte la verdad en la lista de hechos que RANCHO debería tener.
 *
 * Es un hecho por cosa guardable, no un renglón de `verdad.jsonl`: una compra
 * de tres animales son tres altas, y un alta con arete son un animal más su
 * marca, porque RANCHO guarda el SINIIGA en su propia tabla. Por eso el conteo
 * puede ser mayor que los renglones del archivo, y el reporte lo dice.
 */
function expandirVerdad(
  eventos: readonly Evento[],
  traza: TrazaDeCaptura | undefined,
): Expectativa[] {
  const tecleos = new Map<string, string>()
  const pesosTecleados = new Map<string, { diaDelTecleo: string; canal: 'bascula' | 'mensaje' }>()
  const huecos = new Set<string>()

  for (const hecho of traza?.hechos ?? []) {
    tecleos.set(`${hecho.tipo}|${hecho.animalId}|${hecho.diaDelHecho}`, hecho.diaDelTecleo)
  }
  for (const peso of traza?.pesos ?? []) {
    pesosTecleados.set(`${peso.animalId}|${peso.diaDeLaVerdad}`, {
      diaDelTecleo: peso.diaDelTecleo,
      canal: peso.canal,
    })
  }
  for (const hueco of traza?.huecos ?? []) {
    huecos.add(`${hueco.animalId}|${hueco.diaDeLaVerdad}`)
  }

  /**
   * Qué hizo la persona con un hecho, según la traza.
   *
   * Con traza, un hecho que no aparece en ella no se envió. Sin traza no se
   * sabe: el hecho se intentó y hay que emparejarlo, pero la latencia y el
   * canal quedan en blanco. Declararlo «no enviado» contaría como faltante
   * todo lo que sí está en RANCHO.
   */
  const intentoDeHecho = (tipo: string, animalId: string, dia: string): Intento | null => {
    if (traza === undefined) {
      return { clase: 'sinTraza' }
    }
    const tecleo = tecleos.get(`${tipo}|${animalId}|${dia}`)
    return tecleo === undefined ? null : { clase: 'hecho', diaDelTecleo: tecleo }
  }

  /**
   * Un animal del hato inicial o de una compra.
   *
   * La verdad trae el arete dentro del alta; RANCHO lo guarda como una marca
   * aparte (la ficha no tiene columna de SINIIGA). Por eso un alta con arete
   * son dos hechos esperados: el animal y su marca.
   */
  const altasDe = (dia: string, animal: AnimalEnVerdad): Expectativa[] => {
    const alta: Expectativa = {
      tipo: 'alta',
      evento: `alta de ${animal.id}`,
      animalId: animal.id,
      dia,
      intento: intentoDeHecho('alta', animal.id, dia),
      alta: {
        sexo: animal.sexo === 'macho' ? 'male' : 'female',
        categoria: categoriaDe(animal.categoria),
      },
    }
    if (animal.arete === null) {
      return [alta]
    }
    return [
      alta,
      {
        tipo: 'marca',
        evento: `arete ${animal.arete} de ${animal.id}`,
        animalId: animal.id,
        dia,
        intento: intentoDeHecho('marca', animal.id, dia),
        marca: animal.arete,
      },
    ]
  }

  const pesajeDe = (evento: EventoPesaje): Expectativa => {
    const clave = `${evento.animalId}|${evento.dia}`
    const tecleado = pesosTecleados.get(clave)
    const intento: Intento | null =
      tecleado !== undefined
        ? { clase: 'peso', ...tecleado }
        : huecos.has(clave)
          ? { clase: 'hueco' }
          : traza === undefined
            ? { clase: 'sinTraza' }
            : null
    return {
      tipo: 'pesaje',
      evento: `pesaje de ${evento.animalId} (${evento.kilos} kg)`,
      animalId: evento.animalId,
      dia: evento.dia,
      intento,
      peso: { kilos: evento.kilos, gramos: gramosDe(evento.kilos, 'un peso de la verdad') },
    }
  }

  const expectativas: Expectativa[] = []
  for (const evento of eventos) {
    switch (evento.tipo) {
      case 'alta':
        expectativas.push(...altasDe(evento.dia, evento.animal))
        break
      case 'compra':
        for (const animal of evento.animales) {
          expectativas.push(...altasDe(evento.dia, animal))
        }
        break
      case 'parto': {
        // El nacimiento y el arete de la cría viajan en un solo comando
        // (`POST /api/births`), así que el arete se intentó si el parto se
        // intentó. RANCHO guarda el arete en su tabla de marcas: sin esta
        // expectativa, esa marca se contaría como un hecho que la verdad no
        // explica.
        const intento = intentoDeHecho('nacimiento', evento.cria.id, evento.dia)
        expectativas.push({
          tipo: 'nacimiento',
          evento: `parto de ${evento.cria.id}`,
          animalId: evento.cria.id,
          dia: evento.dia,
          intento,
        })
        if (evento.cria.arete !== null) {
          expectativas.push({
            tipo: 'marca',
            evento: `arete ${evento.cria.arete} de ${evento.cria.id}`,
            animalId: evento.cria.id,
            dia: evento.dia,
            intento,
            marca: evento.cria.arete,
            // El comando de nacimiento no anota desde cuándo trae el arete; la
            // fecha del parto es el hecho, no el día que la marca declara.
            sinFecha: true,
          })
        }
        break
      }
      case 'arete':
        expectativas.push({
          tipo: 'marca',
          evento: `arete ${evento.arete} de ${evento.animalId}`,
          animalId: evento.animalId,
          dia: evento.dia,
          intento: intentoDeHecho('marca', evento.animalId, evento.dia),
          marca: evento.arete,
        })
        break
      case 'pesaje':
        expectativas.push(pesajeDe(evento))
        break
      case 'venta':
      case 'muerte':
        expectativas.push({
          tipo: evento.tipo,
          evento: `${evento.tipo} de ${evento.animalId}`,
          animalId: evento.animalId,
          dia: evento.dia,
          intento: intentoDeHecho('salida', evento.animalId, evento.dia),
        })
        break
      case 'faltante':
      case 'destete':
      case 'movimiento': {
        const animalId =
          evento.tipo === 'faltante'
            ? evento.animalId
            : evento.tipo === 'destete'
              ? evento.criaId
              : evento.animalId
        expectativas.push({
          tipo: evento.tipo,
          evento: `${evento.tipo} de ${animalId}`,
          animalId,
          dia: evento.dia,
          intento: null,
        })
        break
      }
      default:
        break
    }
  }

  return expectativas
}

type ContextoDeEvaluacion = {
  readonly identidad: Readonly<Record<string, string>>
  readonly gramosDeTolerancia: bigint
  readonly tolerancia: string
  readonly animales: readonly AnimalEnRancho[]
}

type ResultadoDeEvaluacion = {
  readonly evaluacion: EvaluacionDeEvento
  readonly discrepancia: Discrepancia | null
  readonly canal: CanalObservado | null
}

function evaluar(
  expectativa: Expectativa,
  indice: Indice,
  consumidos: Set<Registro>,
  contexto: ContextoDeEvaluacion,
): ResultadoDeEvaluacion {
  const base = {
    tipo: expectativa.tipo,
    evento: expectativa.evento,
    animal: expectativa.animalId,
    dia: expectativa.dia,
    latenciaHoras: latenciaDe(expectativa),
  }

  if (SIN_DESTINO[expectativa.tipo] !== undefined) {
    return {
      evaluacion: {
        ...base,
        estado: 'sinDestino',
        exacto: null,
        problemas: ['RANCHO no tiene dónde guardar este hecho'],
      },
      discrepancia: null,
      canal: null,
    }
  }

  if (expectativa.intento === null) {
    return {
      evaluacion: {
        ...base,
        estado: 'noEnviado',
        exacto: null,
        problemas: ['el emulador no lo mandó'],
      },
      discrepancia: null,
      canal: null,
    }
  }

  const animalIdEnRancho =
    expectativa.animalId === null ? null : contexto.identidad[expectativa.animalId] ?? null
  const emparejado = emparejar(expectativa, animalIdEnRancho, indice, consumidos, contexto)

  if (emparejado === null) {
    const problema =
      expectativa.intento.clase === 'hueco'
        ? 'se mandó como «no se pesó» y el peso no está'
        : 'RANCHO no tiene el hecho'
    return {
      evaluacion: { ...base, estado: 'faltante', exacto: false, problemas: [problema] },
      discrepancia: {
        tipo: expectativa.tipo,
        evento: expectativa.evento,
        animalEnLaVerdad: expectativa.animalId,
        dia: expectativa.dia,
        problema,
        esperado: esperarDe(expectativa),
        encontrado: 'nada',
        faltante: true,
      },
      canal: null,
    }
  }

  return {
    evaluacion: {
      ...base,
      estado: 'cubierto',
      exacto: emparejado.problemas.length === 0,
      problemas: emparejado.problemas,
    },
    discrepancia:
      emparejado.problemas.length === 0
        ? null
        : {
            tipo: expectativa.tipo,
            evento: expectativa.evento,
            animalEnLaVerdad: expectativa.animalId,
            dia: expectativa.dia,
            problema: emparejado.problemas.join('; '),
            esperado: esperarDe(expectativa),
            encontrado: emparejado.encontrado,
            faltante: false,
          },
    canal: emparejado.canal,
  }
}

type Emparejado = {
  readonly problemas: readonly string[]
  readonly encontrado: string
  readonly canal: CanalObservado | null
}

function emparejar(
  expectativa: Expectativa,
  animalIdEnRancho: string | null,
  indice: Indice,
  consumidos: Set<Registro>,
  contexto: ContextoDeEvaluacion,
): Emparejado | null {
  if (expectativa.animalId === null) {
    return null
  }

  switch (expectativa.tipo) {
    case 'alta':
      return emparejarAlta(expectativa, animalIdEnRancho, contexto)
    case 'marca':
      return emparejarMarca(expectativa, animalIdEnRancho, indice, consumidos)
    case 'nacimiento':
      return emparejarNacimiento(expectativa, animalIdEnRancho, indice, consumidos)
    case 'pesaje':
      return emparejarPeso(expectativa, animalIdEnRancho, indice, consumidos, contexto)
    case 'venta':
    case 'muerte':
      return emparejarSalida(expectativa, animalIdEnRancho, contexto)
    default:
      return null
  }
}

function emparejarAlta(
  expectativa: Expectativa,
  animalIdEnRancho: string | null,
  contexto: ContextoDeEvaluacion,
): Emparejado | null {
  if (animalIdEnRancho === null) {
    return null
  }
  const animal = contexto.animales.find((candidato) => candidato.id === animalIdEnRancho)
  if (animal === undefined) {
    return null
  }

  const problemas: string[] = []
  if (expectativa.alta !== undefined) {
    if (animal.sexo !== expectativa.alta.sexo) {
      problemas.push(`sexo ${animal.sexo}; la verdad dice ${expectativa.alta.sexo}`)
    }
    if (animal.categoria !== expectativa.alta.categoria) {
      problemas.push(`categoría ${animal.categoria}; la verdad dice ${expectativa.alta.categoria}`)
    }
  }

  return { problemas, encontrado: `animal ${animal.id}`, canal: null }
}

function emparejarMarca(
  expectativa: Expectativa,
  animalIdEnRancho: string | null,
  indice: Indice,
  consumidos: Set<Registro>,
): Emparejado | null {
  if (animalIdEnRancho === null) {
    return null
  }
  const elegida =
    indice.marcas.find(
      (registro) =>
        registro.animalId === animalIdEnRancho &&
        registro.valor === expectativa.marca &&
        !consumidos.has(registro),
    ) ?? null
  if (elegida === null) {
    return null
  }
  consumidos.add(elegida)

  const problemas: string[] = []
  // Una marca nacida con el parto no anota desde cuándo: la verdad tampoco
  // trae ese día, así que no se juzga la fecha.
  if (expectativa.sinFecha !== true && elegida.dia !== expectativa.dia) {
    problemas.push(`desde ${elegida.dia}; la verdad dice ${expectativa.dia}`)
  }
  return {
    problemas,
    encontrado: `marca ${elegida.valor} desde ${elegida.dia === '' ? 'sin día' : elegida.dia}`,
    canal: null,
  }
}

function emparejarNacimiento(
  expectativa: Expectativa,
  animalIdEnRancho: string | null,
  indice: Indice,
  consumidos: Set<Registro>,
): Emparejado | null {
  if (animalIdEnRancho === null) {
    return null
  }
  const elegido = indice.nacimientos.find(
    (registro) => registro.animalId === animalIdEnRancho && !consumidos.has(registro),
  )
  if (elegido === undefined) {
    return null
  }
  consumidos.add(elegido)

  const problemas: string[] = []
  if (elegido.dia === null) {
    problemas.push('la fecha del parto no se anotó')
  } else if (elegido.dia !== expectativa.dia) {
    problemas.push(`nació el ${elegido.dia}; la verdad dice ${expectativa.dia}`)
  }
  return {
    problemas,
    encontrado: `nacimiento del ${elegido.dia ?? 'sin fecha'}`,
    canal: null,
  }
}

function emparejarPeso(
  expectativa: Expectativa,
  animalIdEnRancho: string | null,
  indice: Indice,
  consumidos: Set<Registro>,
  contexto: ContextoDeEvaluacion,
): Emparejado | null {
  if (animalIdEnRancho === null) {
    return null
  }

  const elegido = indice.pesos.find(
    (registro) =>
      registro.animalId === animalIdEnRancho &&
      registro.dia === expectativa.dia &&
      !consumidos.has(registro),
  )
  if (elegido === undefined) {
    return null
  }
  consumidos.add(elegido)

  const problemas: string[] = []
  if (expectativa.peso !== undefined) {
    const guardados = gramosDe(elegido.kilos, 'un peso de RANCHO')
    const diferencia =
      guardados >= expectativa.peso.gramos
        ? guardados - expectativa.peso.gramos
        : expectativa.peso.gramos - guardados
    if (diferencia > contexto.gramosDeTolerancia) {
      problemas.push(
        `pesó ${elegido.kilos} kg; la verdad dice ${expectativa.peso.kilos} kg (más de ±${contexto.tolerancia})`,
      )
    }
  }

  const canal = expectativa.intento?.clase === 'peso' ? expectativa.intento.canal : null
  if (canal === 'mensaje' && elegido.calidad === 'measured') {
    problemas.push('quedó como measured y la verdad dice que se tecleó de un mensaje')
  }
  if (canal === 'bascula' && elegido.calidad !== 'measured') {
    problemas.push(`salió de la báscula y quedó como ${elegido.calidad}`)
  }

  return {
    problemas,
    encontrado: `peso de ${elegido.kilos} kg (${elegido.calidad})`,
    canal: canal === null ? null : { canal, calidad: elegido.calidad },
  }
}

function emparejarSalida(
  expectativa: Expectativa,
  animalIdEnRancho: string | null,
  contexto: ContextoDeEvaluacion,
): Emparejado | null {
  if (animalIdEnRancho === null) {
    return null
  }
  const animal = contexto.animales.find((candidato) => candidato.id === animalIdEnRancho)
  if (animal === undefined || animal.salida === null) {
    return null
  }

  const problemas: string[] = []
  const esperado = MOTIVO_DE_SALIDA[expectativa.tipo] ?? expectativa.tipo
  if (animal.salida.motivo !== esperado) {
    problemas.push(`motivo ${animal.salida.motivo}; la verdad dice ${esperado}`)
  }
  if (animal.salida.fecha !== expectativa.dia) {
    problemas.push(`salida del ${animal.salida.fecha}; la verdad dice ${expectativa.dia}`)
  }
  return {
    problemas,
    encontrado: `salida ${animal.salida.motivo} del ${animal.salida.fecha}`,
    canal: null,
  }
}

function esperarDe(expectativa: Expectativa): string {
  return expectativa.evento
}

function latenciaDe(expectativa: Expectativa): number | null {
  const intento = expectativa.intento
  if (
    intento === null ||
    intento.clase === 'hueco' ||
    intento.clase === 'sinTraza'
  ) {
    return null
  }
  const dias = diasEntre(expectativa.dia, intento.diaDelTecleo)
  return dias === null ? null : dias * 24
}

function diasEntre(desde: string, hasta: string): number | null {
  const a = Date.parse(`${desde}T00:00:00Z`)
  const b = Date.parse(`${hasta}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) {
    return null
  }
  return Math.round((b - a) / 86_400_000)
}

type Indice = {
  readonly marcas: readonly Extract<Registro, { clase: 'marca' }>[]
  readonly nacimientos: readonly Extract<Registro, { clase: 'nacimiento' }>[]
  readonly pesos: readonly Extract<Registro, { clase: 'peso' }>[]
}

function indexar(registros: EntradaDelArbitro['registros']): Indice {
  return {
    marcas: registros.animales.flatMap((animal) =>
      animal.marcas.map((marca) => ({
        clase: 'marca' as const,
        animalId: animal.id,
        valor: marca.valor,
        dia: marca.desde ?? '',
      })),
    ),
    nacimientos: registros.nacimientos.map((nacimiento) => ({
      clase: 'nacimiento' as const,
      animalId: nacimiento.animalId,
      dia: nacimiento.dia,
    })),
    pesos: registros.pesos.map((peso) => ({
      clase: 'peso' as const,
      animalId: peso.animalId,
      dia: peso.dia,
      kilos: peso.kilos,
      calidad: peso.calidad,
    })),
  }
}

/**
 * Hechos de RANCHO que ninguna verdad explica.
 *
 * Un arete equivocado deja un peso bajo otro animal: ese peso no explica nada
 * de la verdad y aquí se ve. No se etiqueta de «inventado» porque el árbitro no
 * puede saber por qué llegó; se cuenta y el ejemplo lo muestra.
 */
function contarDuplicados(indice: Indice, consumidos: Set<Registro>): number {
  return [...indice.marcas, ...indice.nacimientos, ...indice.pesos].filter(
    (registro) => !consumidos.has(registro),
  ).length
}

/**
 * Calidad honesta.
 *
 * Un peso `measured` en RANCHO sale de la báscula según la traza, o no. Los
 * que llegan de un mensaje y quedaron `measured` son calidad falsa; los que
 * llegan de la báscula y quedaron `declared` se pierden en el otro sentido.
 * Lo que no se pudo emparejar no se da por bueno: cuenta como «sin clasificar».
 */
function medirCalidad(
  pesosDeRancho: readonly EntradaDelArbitro['registros']['pesos'][number][],
  canales: readonly CanalObservado[],
): MetricasDeCalidad {
  let medidosHonestos = 0
  let medidosDeshonestos = 0
  let basculaSinMedir = 0

  for (const canal of canales) {
    if (canal.canal === 'bascula' && canal.calidad === 'measured') {
      medidosHonestos += 1
    } else if (canal.canal === 'mensaje' && canal.calidad === 'measured') {
      medidosDeshonestos += 1
    } else if (canal.canal === 'bascula' && canal.calidad !== 'measured') {
      basculaSinMedir += 1
    }
  }

  const medidosEnRancho = pesosDeRancho.filter((peso) => peso.calidad === 'measured').length
  return {
    medidosEnRancho,
    medidosHonestos,
    medidosDeshonestos,
    medidosSinClasificar: Math.max(0, medidosEnRancho - medidosHonestos - medidosDeshonestos),
    basculaSinMedir,
    medidosSobrePesados:
      pesosDeRancho.length === 0 ? 0 : redondear(medidosEnRancho / pesosDeRancho.length, 4),
    pesadosEnRancho: pesosDeRancho.length,
  }
}

function contarSinDestino(expectativas: readonly Expectativa[]): readonly SinDestino[] {
  const conteo = new Map<string, number>()
  for (const expectativa of expectativas) {
    if (SIN_DESTINO[expectativa.tipo] !== undefined) {
      conteo.set(expectativa.tipo, (conteo.get(expectativa.tipo) ?? 0) + 1)
    }
  }
  return [...conteo.entries()]
    .map(([tipo, eventos]) => ({ tipo, eventos, motivo: SIN_DESTINO[tipo] ?? '' }))
    .sort((a, b) => (a.tipo < b.tipo ? -1 : 1))
}

function contarCobertura(evaluaciones: readonly EvaluacionDeEvento[]): ConteoDeMetrica {
  const conteo: Record<EstadoDeEvento, number> = {
    cubierto: 0,
    faltante: 0,
    noEnviado: 0,
    sinDestino: 0,
  }
  let exactos = 0
  for (const evaluacion of evaluaciones) {
    conteo[evaluacion.estado] += 1
    if (evaluacion.exacto === true) {
      exactos += 1
    }
  }
  return {
    eventos: evaluaciones.length,
    cubiertos: conteo.cubierto,
    noEnviados: conteo.noEnviado,
    sinDestino: conteo.sinDestino,
    faltantes: conteo.faltante,
    exactos,
  }
}

function resumirLatencia(horas: readonly number[], sinMedir: number): Latencia {
  if (horas.length === 0) {
    return {
      horasPromedio: null,
      horasMediana: null,
      horasMaxima: null,
      medidos: 0,
      sinMedir,
    }
  }
  const ordenadas = [...horas].sort((a, b) => a - b)
  const suma = ordenadas.reduce((total, valor) => total + valor, 0)
  const medio =
    ordenadas.length % 2 === 0
      ? ((ordenadas[ordenadas.length / 2 - 1] ?? 0) + (ordenadas[ordenadas.length / 2] ?? 0)) / 2
      : (ordenadas[(ordenadas.length - 1) / 2] ?? 0)

  return {
    horasPromedio: redondear(suma / ordenadas.length, 2),
    horasMediana: redondear(medio, 2),
    horasMaxima: ordenadas[ordenadas.length - 1] ?? null,
    medidos: ordenadas.length,
    sinMedir,
  }
}

/**
 * Las peores discrepancias para el reporte.
 *
 * Primero las que no se cubrieron —un hecho perdido pesa más que uno torcido—
 * y luego las inexactas. El orden es total y estable (por día, tipo, evento y
 * problema) para que dos corridas iguales escriban el mismo reporte.
 */
function peores(discrepancias: readonly Discrepancia[], cuantas: number): readonly Discrepancia[] {
  return [...discrepancias]
    .sort((a, b) => {
      if (a.faltante !== b.faltante) {
        return a.faltante ? -1 : 1
      }
      if (a.dia !== b.dia) {
        return a.dia < b.dia ? -1 : 1
      }
      if (a.tipo !== b.tipo) {
        return a.tipo < b.tipo ? -1 : 1
      }
      if (a.evento !== b.evento) {
        return a.evento < b.evento ? -1 : 1
      }
      return a.problema < b.problema ? -1 : 1
    })
    .slice(0, cuantas)
}

function categoriaDe(categoria: string): string {
  switch (categoria) {
    case 'becerro':
      return 'calf'
    case 'vaca':
      return 'cow'
    case 'toro':
      return 'bull'
    default:
      return 'unknown'
  }
}

function gramosDe(texto: string, que: string): bigint {
  const lectura = interpretarKilos(texto)
  if (!lectura.ok) {
    throw new Error(`El árbitro no pudo leer ${que}: «${texto}». ${lectura.motivo}`)
  }
  return lectura.gramos
}

function redondear(valor: number, decimales: number): number {
  const factor = 10 ** decimales
  return Math.round(valor * factor) / factor
}
