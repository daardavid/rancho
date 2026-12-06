import { crearAzar } from '../azar.ts'
import { definicionDe } from '../paquetes/index.ts'
import { FECHA_INICIO_POR_OMISION, sumarDias } from '../tiempo.ts'
import type { Escenario } from '../escenario/esquema.ts'
import { resolverParametros } from './parametros.ts'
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
  })

  const crearAnimal = (datos: DatosNuevoAnimal, motivo: MotivoAlta): Animal => {
    siguienteAnimal += 1
    const animal: Animal = {
      id: `animal-${String(siguienteAnimal).padStart(6, '0')}`,
      arete: datos.conArete ? generarArete() : null,
      chip: datos.conArete && datos.conChip,
      sexo: datos.sexo,
      categoria: datos.categoria,
      fechaNacimiento: datos.fechaNacimiento,
      pesoGramos: datos.pesoGramos,
      potrero: datos.potrero,
      madreId: datos.madreId,
      estado: 'presente',
      motivoAlta: motivo,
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
      const media = Math.round(regla.gramosPorDia)
      const amplitud = Math.max(0, Math.round(regla.ruidoGramos))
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
