import type {
  Animal,
  ContextoMotor,
  DatosNuevoAnimal,
  PaqueteTipoRancho,
  Sexo,
} from '../motor/tipos.ts'

/**
 * Paquete `engorda-corral` (R-63): engorda intensiva en corral de 500 a 5,000
 * cabezas sobre el mismo motor.
 *
 * El corral trabaja por lotes. Cada lote llega un día, baja de la jaula y pasa
 * por la báscula (pesaje de entrada), se enferma o no de las vías respiratorias
 * en sus primeros días, se vuelve a pesar cada 30 días y sale completo a rastro
 * el día que su promedio llega al peso meta. Cuando un corral queda libre, el
 * siguiente lote lo ocupa: la corrida no se llena una sola vez.
 *
 * El motor llama «potrero» a cualquier lugar. En este paquete `P1`…`Pn` son
 * **corrales**, no áreas de pastoreo. Cambiar el vocabulario del motor está
 * fuera de esta tarea y quedó anotado en el README y en la nota.
 *
 * Todos los valores de `PARAMETROS_CORRAL` son **supuestos del laboratorio**:
 * no son datos de ningún corral real ni una recomendación de manejo. Se pueden
 * cambiar desde `parametros` en el escenario.
 */

export const CATEGORIAS_CORRAL = ['becerro'] as const

/** Causa de muerte que este paquete anota cuando la enfermedad respiratoria mata. */
export const CAUSA_MUERTE_RESPIRATORIA = 'enfermedad respiratoria'

export const PARAMETROS_CORRAL: Readonly<Record<string, number>> = {
  // Supuesto: el lote estándar de llegada es de 100 cabezas y ocupa un corral.
  // Un escenario con más cabezas que `corrales × cabezasPorLote` no se llena.
  cabezasPorLote: 100,

  // Supuesto: llega un lote cada 6 a 10 días mientras haya corral libre.
  diasEntreLotesMinimo: 6,
  diasEntreLotesMaximo: 10,

  // Supuesto: el becerro entra al corral con 230–270 kg de recepción.
  pesoEntradaMinimoGramos: 230_000,
  pesoEntradaMaximoGramos: 270_000,

  // Supuesto: ganancia alta de corral, 1.25 kg/día con ruido uniforme de
  // ±0.18 kg/día. No es un dato del rancho de Balancán ni de ningún corral.
  gananciaBecerroGramosPorDia: 1_250,
  ruidoGananciaBecerroGramos: 180,

  // Supuesto: pesaje intermedio de cada lote cada 30 días. La sesión de pesaje
  // admite huecos (BR-WEIGH-003); el motor no inventa un peso que no se tomó.
  diasEntrePesajes: 30,

  // Supuesto: el lote sale a rastro cuando su promedio llega a 440 kg vivos.
  pesoSalidaGramos: 440_000,

  // Supuesto: 6 % de las cabezas muestra enfermedad respiratoria al llegar y
  // 10 % de esas muere; el cuadro dura de 2 a 8 días. No hay fuente en el
  // repositorio para estas tasas: son supuestos y así se reportan.
  probabilidadEnfermedadRespiratoria: 0.06,
  probabilidadMuertePorEnfermedadRespiratoria: 0.1,
  diasEnfermedadMinimo: 2,
  diasEnfermedadMaximo: 8,

  // Supuesto: muerte por otras causas, 0.005 % por cabeza por día. La causa
  // queda desconocida (`null`), que es un valor válido en la verdad.
  probabilidadMuertePorDia: 0.00005,

  // Supuesto: precios de laboratorio, no precios de ningún corral.
  precioCompraPorKiloCentavos: 4_800,
  precioVentaPorKiloCentavos: 5_500,

  // Supuesto: un corral de este tamaño identifica la mayoría de las cabezas
  // con chip RFID y compra sobre todo machos (15 % hembras).
  probabilidadChip: 0.8,
  probabilidadHembra: 0.15,
}

/** Estado de la enfermedad respiratoria de una cabeza recién llegada. */
type Enfermedad = {
  /** Día en que deja de estar enfermo si no muere. */
  readonly diaFin: number
  /** Día en que muere por la enfermedad, o `null` si se recupera. */
  readonly diaMuere: number | null
}

/** Un lote que entró junto, ocupa un corral y sale junto. */
type Lote = {
  readonly corral: string
  readonly diaLlegada: number
  readonly animales: readonly string[]
  readonly enfermos: Map<string, Enfermedad>
  /** Ya salió a rastro o se quedó sin cabezas: su corral está libre. */
  cerrado: boolean
}

function numero(parametros: Readonly<Record<string, number>>, nombre: string): number {
  const valor = parametros[nombre]
  if (valor === undefined) {
    throw new Error(`El paquete engorda-corral necesita el parámetro «${nombre}».`)
  }
  return valor
}

function probabilidad(
  parametros: Readonly<Record<string, number>>,
  nombre: string,
): number {
  return Math.min(1, Math.max(0, numero(parametros, nombre)))
}

function entero(
  parametros: Readonly<Record<string, number>>,
  nombre: string,
): number {
  return Math.round(numero(parametros, nombre))
}

function rango(
  contexto: ContextoMotor,
  minNombre: string,
  maxNombre: string,
): number {
  const minimo = entero(contexto.parametros, minNombre)
  const maximo = entero(contexto.parametros, maxNombre)
  return maximo >= minimo ? contexto.azar.entero(minimo, maximo) : minimo
}

function sexoDe(contexto: ContextoMotor): Sexo {
  return contexto.azar.siguiente() < probabilidad(contexto.parametros, 'probabilidadHembra')
    ? 'hembra'
    : 'macho'
}

function conChip(contexto: ContextoMotor): boolean {
  return contexto.azar.siguiente() < probabilidad(contexto.parametros, 'probabilidadChip')
}

export function crearPaqueteEngordaCorral(
  parametros: Readonly<Record<string, number>>,
): PaqueteTipoRancho {
  const crecimiento = {
    becerro: {
      gramosPorDia: numero(parametros, 'gananciaBecerroGramosPorDia'),
      ruidoGramos: numero(parametros, 'ruidoGananciaBecerroGramos'),
    },
  }

  /** Lotes de la corrida, cerrados incluidos: sirven para leer la historia. */
  const lotes: Lote[] = []
  /** Cabezas que caben a la vez; sale de `cabezas` del escenario. */
  let capacidad = 0
  /** Cabezas presentes hoy en los corrales. */
  let residentes = 0
  /** Día en que se vuelve a intentar la llegada de un lote. */
  let proximaLlegada = 0

  /** Las cabezas del lote que siguen presentes, en el orden en que llegaron. */
  const presentes = (contexto: ContextoMotor, lote: Lote): Animal[] => {
    const lista: Animal[] = []
    for (const animalId of lote.animales) {
      const animal = contexto.buscarAnimal(animalId)
      if (animal !== undefined && animal.estado === 'presente') {
        lista.push(animal)
      }
    }
    return lista
  }

  /**
   * El primer corral libre. `null` cuando todos están ocupados. Un escenario
   * sin corrales declarados cae en `sin-potrero`, como el resto del motor.
   */
  const corralLibre = (contexto: ContextoMotor): string | null => {
    if (contexto.potreros.length === 0) {
      return 'sin-potrero'
    }
    const ocupados = new Set(
      lotes.filter((lote) => !lote.cerrado).map((lote) => lote.corral),
    )
    for (const corral of contexto.potreros) {
      if (!ocupados.has(corral)) {
        return corral
      }
    }
    return null
  }

  const becerroDeLlegada = (
    contexto: ContextoMotor,
    corral: string,
  ): DatosNuevoAnimal => ({
    sexo: sexoDe(contexto),
    categoria: 'becerro',
    // La compra de corral no trae fecha de nacimiento: el dato queda como
    // desconocido en lugar de inventarse.
    fechaNacimiento: null,
    pesoGramos: rango(contexto, 'pesoEntradaMinimoGramos', 'pesoEntradaMaximoGramos'),
    potrero: corral,
    madreId: null,
    conArete: true,
    conChip: conChip(contexto),
  })

  const muere = (
    contexto: ContextoMotor,
    animalId: string,
    causa: string | null,
  ): void => {
    const animal = contexto.buscarAnimal(animalId)
    if (animal === undefined || animal.estado !== 'presente') {
      return
    }
    contexto.morir(animalId, causa)
    residentes -= 1
  }

  /** Llega un lote si hay un corral libre y cabida. Devuelve si entró. */
  const llegaLote = (contexto: ContextoMotor): boolean => {
    const corral = corralLibre(contexto)
    if (corral === null) {
      return false
    }

    // El lote es de tamaño fijo; solo el último, cuando ya no cabe el lote
    // completo, entra más chico. Un corral libre se llena hasta la cabida.
    const cabida = capacidad - residentes
    if (cabida <= 0) {
      return false
    }
    const tamano = Math.min(entero(contexto.parametros, 'cabezasPorLote'), cabida)
    const creados = contexto.comprar(
      Array.from({ length: tamano }, () => becerroDeLlegada(contexto, corral)),
      entero(contexto.parametros, 'precioCompraPorKiloCentavos'),
    )

    const lote: Lote = {
      corral,
      diaLlegada: contexto.dia,
      animales: creados.map((animal) => animal.id),
      enfermos: new Map(),
      cerrado: false,
    }
    lotes.push(lote)
    residentes += creados.length

    const diasEnfermedadMinimo = Math.max(
      1,
      entero(parametros, 'diasEnfermedadMinimo'),
    )
    const diasEnfermedadMaximo = Math.max(
      diasEnfermedadMinimo,
      entero(parametros, 'diasEnfermedadMaximo'),
    )
    const enferma = probabilidad(parametros, 'probabilidadEnfermedadRespiratoria')
    const muereDeEnfermedad = probabilidad(
      parametros,
      'probabilidadMuertePorEnfermedadRespiratoria',
    )

    for (const animal of creados) {
      // Pesaje de entrada: cada cabeza baja de la jaula y pasa por la báscula.
      contexto.pesar(animal.id)

      // Enfermedad respiratoria de llegada. El motor no tiene un hecho de
      // sanidad: hoy la enfermedad solo se ve en la verdad si mata, con su
      // causa. Mientras tanto se sigue solo aquí, dentro del lote.
      if (contexto.azar.siguiente() < enferma) {
        const dias = contexto.azar.entero(diasEnfermedadMinimo, diasEnfermedadMaximo)
        const muereEl = contexto.azar.siguiente() < muereDeEnfermedad
        lote.enfermos.set(animal.id, {
          diaFin: contexto.dia + dias,
          diaMuere: muereEl
            ? contexto.dia + contexto.azar.entero(1, dias)
            : null,
        })
      }
    }
    return true
  }

  const revisarEnfermos = (contexto: ContextoMotor): void => {
    for (const lote of lotes) {
      if (lote.enfermos.size === 0) {
        continue
      }
      for (const [animalId, enfermedad] of lote.enfermos) {
        if (enfermedad.diaMuere !== null && enfermedad.diaMuere <= contexto.dia) {
          muere(contexto, animalId, CAUSA_MUERTE_RESPIRATORIA)
          lote.enfermos.delete(animalId)
          continue
        }
        if (enfermedad.diaFin <= contexto.dia) {
          lote.enfermos.delete(animalId)
        }
      }
    }
  }

  const muertesPorOtrasCausas = (contexto: ContextoMotor): void => {
    const tasa = probabilidad(parametros, 'probabilidadMuertePorDia')
    if (tasa <= 0) {
      return
    }
    for (const lote of lotes) {
      if (lote.cerrado) {
        continue
      }
      for (const animal of presentes(contexto, lote)) {
        if (contexto.azar.siguiente() < tasa) {
          muere(contexto, animal.id, null)
        }
      }
    }
  }

  const pesajesIntermedios = (contexto: ContextoMotor): void => {
    const cadaCuantosDias = Math.max(1, entero(parametros, 'diasEntrePesajes'))
    for (const lote of lotes) {
      if (lote.cerrado) {
        continue
      }
      const diasEnCorral = contexto.dia - lote.diaLlegada
      if (diasEnCorral <= 0 || diasEnCorral % cadaCuantosDias !== 0) {
        continue
      }
      for (const animal of presentes(contexto, lote)) {
        contexto.pesar(animal.id)
      }
    }
  }

  const salidaDeLotes = (contexto: ContextoMotor): void => {
    const pesoMeta = numero(parametros, 'pesoSalidaGramos')
    const precioVenta = entero(parametros, 'precioVentaPorKiloCentavos')

    for (const lote of lotes) {
      // Un lote recién llegado no se juzga por su peso de entrada.
      if (lote.cerrado || contexto.dia <= lote.diaLlegada) {
        continue
      }
      const vivos = presentes(contexto, lote)
      if (vivos.length === 0) {
        lote.cerrado = true
        continue
      }
      const promedio =
        vivos.reduce((suma, animal) => suma + animal.pesoGramos, 0) / vivos.length
      if (promedio < pesoMeta) {
        continue
      }
      // El lote sale completo a rastro el mismo día, por kilo.
      for (const animal of vivos) {
        contexto.vender(animal.id, precioVenta)
        residentes -= 1
      }
      lote.cerrado = true
    }
  }

  return {
    crecimiento,

    iniciar(contexto) {
      capacidad = contexto.escenario.cabezas
      // El corral no se llena el día 0: llega el primer lote y los demás van
      // entrando cada tantos días. Toda cabeza entra por una llegada con su
      // pesaje de entrada; no hay «hato inicial» inventado.
      llegaLote(contexto)
      proximaLlegada =
        contexto.dia +
        Math.max(1, rango(contexto, 'diasEntreLotesMinimo', 'diasEntreLotesMaximo'))
    },

    planearDia(contexto) {
      // Primero la salud: ni un animal muerto se pesa ni se vende.
      revisarEnfermos(contexto)
      muertesPorOtrasCausas(contexto)

      if (contexto.dia >= proximaLlegada && llegaLote(contexto)) {
        proximaLlegada =
          contexto.dia +
          Math.max(1, rango(contexto, 'diasEntreLotesMinimo', 'diasEntreLotesMaximo'))
      }

      pesajesIntermedios(contexto)
      salidaDeLotes(contexto)
    },
  }
}
