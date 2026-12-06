import { crearAzar } from '../azar.ts'
import { definicionDe } from '../paquetes/index.ts'
import { FECHA_INICIO_POR_OMISION, sumarDias } from '../tiempo.ts'
import type { Escenario, Raza } from '../escenario/esquema.ts'
import { resolverParametros } from './parametros.ts'
import { azarDeRazas, crearPerfilRazas, elegirRaza, factorDeGanancia, factoresDeRaza } from './razas.ts'
import {
  azarDeTemperamento,
  crearPerfilTemperamento,
  elegirTemperamento,
} from './temperamento.ts'
import type {
  Animal,
  AnimalEnVerdad,
  ContextoMotor,
  DatosNuevoAnimal,
  Evento,
  MotivoAlta,
  ResultadoSimulacion,
} from './tipos.ts'
import { calcularImporte, formatearDinero, formatearKilos } from './unidades.ts'
import { serializarVerdad } from './verdad.ts'

/**
 * Motor común de vida (R-48).
 *
 * Avanza día a día, aplica el crecimiento por categoría y deja que el paquete
 * del tipo de rancho decida qué eventos pasan. El mismo escenario y la misma
 * semilla producen la misma `verdad.jsonl`, byte por byte.
 *
 * Desde R-83 el motor también reparte las razas del escenario. La raza de un
 * animal es fija —la que le tocó o la de su madre— y ajusta su crecimiento y su
 * peso de nacimiento o de adulto. El reparto usa su propio flujo de azar, así
 * que cambiar la mezcla no mueve el manejo del paquete.
 */
export function simular(escenario: Escenario): ResultadoSimulacion {
  const definicion = definicionDe(escenario.tipoRancho)
  const parametros = resolverParametros(
    definicion.id,
    definicion.parametrosPorOmision,
    escenario.parametros,
  )
  const paquete = definicion.crear(parametros)
  const azar = crearAzar(escenario.semilla)
  const perfilRazas = crearPerfilRazas(escenario.razas)
  const azarRazas = azarDeRazas(escenario.semilla)
  const perfilTemperamento = crearPerfilTemperamento(escenario.temperamento)
  const azarTemperamento = azarDeTemperamento(escenario.semilla)
  const fechaInicio = escenario.fechaInicio ?? FECHA_INICIO_POR_OMISION
  const potreros = Array.from(
    { length: escenario.potreros },
    (_, indice) => `P${indice + 1}`,
  )

  const animales: Animal[] = []
  const animalesPorId = new Map<string, Animal>()
  const eventos: Evento[] = []
  let siguienteAnimal = 0
  let siguienteArete = 0
  let diaActual = 0
  let fechaActual = fechaInicio

  const generarArete = (): string => {
    siguienteArete += 1
    // El arete lleva el escenario además del número. El SINIIGA es único en
    // todo el rancho: dos escenarios del laboratorio corridos contra el mismo
    // RANCHO chocarían con el mismo `SINIIGA-000000001`, y el segundo se
    // rechazaría como `marca_siniiga_duplicada`. Además deja ver que el arete
    // es sintético y de qué corrida salió.
    return `SINIIGA-${escenario.id}-${String(siguienteArete).padStart(9, '0')}`
  }

  const animalEnVerdad = (animal: Animal): AnimalEnVerdad => ({
    id: animal.id,
    arete: animal.arete,
    chip: animal.chip,
    sexo: animal.sexo,
    categoria: animal.categoria,
    fechaNacimiento: animal.fechaNacimiento,
    kilos: formatearKilos(animal.pesoGramos),
    potrero: animal.potrero,
    madreId: animal.madreId,
    raza: animal.raza,
    temperamento: animal.temperamento,
  })

  /**
   * La raza del animal nuevo.
   *
   * Una cría hereda la raza de su madre: el laboratorio no modela al padre, y
   * una cría de madre Brahman es, como mínimo, media Brahman. Los demás
   * animales sacan su raza de la mezcla del escenario, en orden y con su propio
   * azar, así que la misma semilla reparte las mismas razas.
   */
  const razaDelNuevo = (datos: DatosNuevoAnimal): Raza => {
    const madre = datos.madreId === null ? undefined : animalesPorId.get(datos.madreId)
    if (madre !== undefined) {
      return madre.raza
    }
    return elegirRaza(perfilRazas, azarRazas)
  }

  /** El peso que declaró el paquete, ajustado por la raza del animal. */
  const pesoConRaza = (
    datos: DatosNuevoAnimal,
    raza: Raza,
  ): number => {
    if (datos.escalaPeso === undefined) {
      return datos.pesoGramos
    }
    const factores = factoresDeRaza(raza)
    const factor =
      datos.escalaPeso === 'nacimiento'
        ? factores.nacimiento
        : factores.adulto[datos.sexo]
    return Math.max(1, Math.round(datos.pesoGramos * factor))
  }

  const crearAnimal = (datos: DatosNuevoAnimal, motivo: MotivoAlta): Animal => {
    siguienteAnimal += 1
    const raza = razaDelNuevo(datos)
    /**
     * El temperamento se sortea por categoría y es fijo por animal. Se sortea
     * aquí, al nacer o al entrar al hato, porque el temperamento no cambia con
     * los días: un animal bravo lo es todo el año. El sorteo va en su propio
     * flujo, así que cambiar la distribución no mueve el manejo ni las razas.
     */
    const temperamento = elegirTemperamento(perfilTemperamento, datos.categoria, azarTemperamento)
    const animal: Animal = {
      id: `animal-${String(siguienteAnimal).padStart(6, '0')}`,
      arete: datos.conArete ? generarArete() : null,
      chip: datos.conArete && datos.conChip,
      sexo: datos.sexo,
      categoria: datos.categoria,
      fechaNacimiento: datos.fechaNacimiento,
      pesoGramos: pesoConRaza(datos, raza),
      potrero: datos.potrero,
      madreId: datos.madreId,
      estado: 'presente',
      motivoAlta: motivo,
      raza,
      temperamento,
    }
    animales.push(animal)
    animalesPorId.set(animal.id, animal)
    return animal
  }

  const presente = (animalId: string): Animal | undefined => {
    const animal = animalesPorId.get(animalId)
    return animal !== undefined && animal.estado === 'presente' ? animal : undefined
  }

  const contexto: ContextoMotor = {
    get dia() {
      return diaActual
    },
    get fecha() {
      return fechaActual
    },
    escenario,
    azar,
    parametros,
    animales,
    potreros,

    animalesPresentes() {
      return animales.filter((animal) => animal.estado === 'presente')
    },

    buscarAnimal(animalId) {
      return animalesPorId.get(animalId)
    },

    parametro(nombre) {
      const valor = parametros[nombre]
      if (valor === undefined) {
        throw new Error(`El paquete pidió el parámetro «${nombre}» y no existe.`)
      }
      return valor
    },

    potreroAleatorio() {
      if (potreros.length === 0) {
        return 'sin-potrero'
      }
      return potreros[azar.entero(0, potreros.length - 1)] ?? 'sin-potrero'
    },

    crearInicial(datos) {
      const animal = crearAnimal(datos, 'inicial')
      eventos.push({
        tipo: 'alta',
        dia: fechaActual,
        motivo: 'inicial',
        animal: animalEnVerdad(animal),
      })
      return animal
    },

    comprar(lote, precioPorKiloCentavos) {
      const creados = lote.map((datos) => crearAnimal(datos, 'compra'))
      if (creados.length > 0) {
        eventos.push({
          tipo: 'compra',
          dia: fechaActual,
          precioPorKilo: formatearDinero(precioPorKiloCentavos),
          animales: creados.map(animalEnVerdad),
        })
      }
      return creados
    },

    nacer(datos) {
      if (datos.madreId === null) {
        throw new Error('Un parto necesita la madre.')
      }
      const cria = crearAnimal(datos, 'nacimiento')
      eventos.push({
        tipo: 'parto',
        dia: fechaActual,
        madreId: datos.madreId,
        cria: animalEnVerdad(cria),
      })
      return cria
    },

    pesar(animalId) {
      const animal = presente(animalId)
      if (animal === undefined) {
        return
      }
      eventos.push({
        tipo: 'pesaje',
        dia: fechaActual,
        animalId: animal.id,
        arete: animal.arete,
        kilos: formatearKilos(animal.pesoGramos),
        calidad: 'measured',
        potrero: animal.potrero,
      })
    },

    vender(animalId, precioPorKiloCentavos) {
      const animal = presente(animalId)
      if (animal === undefined) {
        return
      }
      const kilos = formatearKilos(animal.pesoGramos)
      eventos.push({
        tipo: 'venta',
        dia: fechaActual,
        animalId: animal.id,
        kilos,
        precioPorKilo: formatearDinero(precioPorKiloCentavos),
        importe: formatearDinero(
          calcularImporte(animal.pesoGramos, precioPorKiloCentavos),
        ),
      })
      animal.estado = 'vendido'
    },

    morir(animalId, causa) {
      const animal = presente(animalId)
      if (animal === undefined) {
        return
      }
      eventos.push({
        tipo: 'muerte',
        dia: fechaActual,
        animalId: animal.id,
        causa,
      })
      animal.estado = 'muerto'
    },

    faltar(animalId) {
      const animal = presente(animalId)
      if (animal === undefined) {
        return
      }
      eventos.push({
        tipo: 'faltante',
        dia: fechaActual,
        animalId: animal.id,
      })
      animal.estado = 'faltante'
    },

    mover(animalId, potrero) {
      const animal = presente(animalId)
      if (animal === undefined || animal.potrero === potrero) {
        return
      }
      const anterior = animal.potrero
      animal.potrero = potrero
      eventos.push({
        tipo: 'movimiento',
        dia: fechaActual,
        animalId: animal.id,
        de: anterior,
        a: potrero,
      })
    },

    ponerArete(animalId, chip) {
      const animal = presente(animalId)
      if (animal === undefined || animal.arete !== null) {
        return
      }
      animal.arete = generarArete()
      animal.chip = chip
      eventos.push({
        tipo: 'arete',
        dia: fechaActual,
        animalId: animal.id,
        arete: animal.arete,
        chip: animal.chip,
      })
    },

    destetar(animalId) {
      const animal = presente(animalId)
      if (animal === undefined) {
        return
      }
      eventos.push({
        tipo: 'destete',
        dia: fechaActual,
        criaId: animal.id,
        madreId: animal.madreId,
      })
    },
  }

  const crecer = (): void => {
    for (const animal of animales) {
      if (animal.estado !== 'presente') {
        continue
      }
      const regla = paquete.crecimiento[animal.categoria]
      if (regla === undefined) {
        continue
      }
      // La raza multiplica la media y el ruido: una raza que gana 10 % más
      // gana 10 % más todos los días, no un extra fijo una sola vez.
      const factor = factorDeGanancia(animal.raza, animal.categoria)
      const media = Math.round(regla.gramosPorDia * factor)
      const amplitud = Math.max(0, Math.round(regla.ruidoGramos * factor))
      const ruido = amplitud > 0 ? azar.entero(-amplitud, amplitud) : 0
      animal.pesoGramos = Math.max(1, animal.pesoGramos + media + ruido)
    }
  }

  // Día 0: hato inicial y sus altas.
  paquete.iniciar(contexto)

  for (let dia = 1; dia <= escenario.dias; dia += 1) {
    diaActual = dia
    fechaActual = sumarDias(fechaInicio, dia)
    crecer()
    paquete.planearDia(contexto)
  }

  return {
    escenario,
    paquete: definicion.id,
    categorias: definicion.categorias,
    parametros,
    eventos,
    animales,
    verdad: serializarVerdad(eventos),
  }
}
