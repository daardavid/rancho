import { sumarDias } from '../tiempo.ts'
import type {
  Animal,
  ContextoMotor,
  DatosNuevoAnimal,
  PaqueteTipoRancho,
  Sexo,
} from '../motor/tipos.ts'

/**
 * Paquete `cria-extensiva` (R-48): vacas, un toro, partos, destete,
 * movimientos de potrero, muertes y faltantes.
 *
 * Todos los valores de `PARAMETROS_CRIA` son **supuestos del laboratorio**: no
 * son datos del rancho de Balancán ni una recomendación de manejo. Se pueden
 * cambiar desde `parametros` en el escenario.
 */

export const CATEGORIAS_CRIA = ['vaca', 'toro', 'becerro'] as const

export const PARAMETROS_CRIA: Readonly<Record<string, number>> = {
  // Supuesto: un toro por hato (BR-REPRO-001) y el resto son vacas.
  torosPorHato: 1,

  // Supuesto: vacas de 3 a 9 años y de 360 a 480 kg; toro de 700 a 850 kg.
  diasEdadVacaMinimo: 1_095,
  diasEdadVacaMaximo: 3_285,
  pesoInicialVacaMinimoGramos: 360_000,
  pesoInicialVacaMaximoGramos: 480_000,
  diasEdadToroMinimo: 2_190,
  diasEdadToroMaximo: 3_650,
  pesoInicialToroMinimoGramos: 700_000,
  pesoInicialToroMaximoGramos: 850_000,

  // Supuesto: 85 % de las vacas ya viene preñada; los partos se reparten en el año.
  probabilidadPrenezInicial: 0.85,
  diaMinimoPartoInicial: 10,
  diaMaximoPartoInicial: 340,

  // Supuesto: cría de 28 a 42 kg; gana 0.65 kg/día con ruido de ±0.12 kg/día.
  pesoNacimientoMinimoGramos: 28_000,
  pesoNacimientoMaximoGramos: 42_000,
  gananciaBecerroGramosPorDia: 650,
  ruidoGananciaBecerroGramos: 120,

  // Supuesto: el arete se pone alrededor del mes (BR-ID-003) y el destete a
  // los 7 meses. No cierra OQ-WEAN-001: es un supuesto del laboratorio.
  diasHastaAreteMinimo: 28,
  diasHastaAreteMaximo: 45,
  diasHastaDesteteMinimo: 195,
  diasHastaDesteteMaximo: 225,

  // Supuesto: revisión de las vacas y el toro cada 45 días (entre 30 y 60,
  // como la práctica de cría), con pesaje en la manga. Las crías se pesan al
  // destete, que es cuando de verdad se manejan.
  diasEntrePesajes: 45,

  // Supuesto: movimiento ocasional entre potreros, 0.2 % por animal por día.
  probabilidadMovimientoPorDia: 0.002,

  // Supuesto: conteo cada 30 días; 0.1 % de faltantes por conteo.
  diasEntreConteos: 30,
  probabilidadFaltantePorConteo: 0.001,

  // Supuesto: muertes raras por categoría y día.
  probabilidadMuerteVacaPorDia: 0.00002,
  probabilidadMuerteToroPorDia: 0.00001,
  probabilidadMuerteBecerroPorDia: 0.0001,

  // Supuesto: la mitad de los aretes trae chip y la mitad de las crías son hembras.
  probabilidadChip: 0.5,
  probabilidadHembra: 0.5,
}

function numero(parametros: Readonly<Record<string, number>>, nombre: string): number {
  const valor = parametros[nombre]
  if (valor === undefined) {
    throw new Error(`El paquete cria-extensiva necesita el parámetro «${nombre}».`)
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

function conChip(contexto: ContextoMotor): boolean {
  return contexto.azar.siguiente() < probabilidad(contexto.parametros, 'probabilidadChip')
}

function sexoDeCria(contexto: ContextoMotor): Sexo {
  return contexto.azar.siguiente() < probabilidad(contexto.parametros, 'probabilidadHembra')
    ? 'hembra'
    : 'macho'
}

function probabilidadDeMuerte(
  parametros: Readonly<Record<string, number>>,
  categoria: string,
): number {
  if (categoria === 'vaca') {
    return probabilidad(parametros, 'probabilidadMuerteVacaPorDia')
  }
  if (categoria === 'toro') {
    return probabilidad(parametros, 'probabilidadMuerteToroPorDia')
  }
  return probabilidad(parametros, 'probabilidadMuerteBecerroPorDia')
}

function otroPotrero(contexto: ContextoMotor, actual: string): string | null {
  const opciones = contexto.potreros.filter((potrero) => potrero !== actual)
  return opciones.length === 0 ? null : contexto.azar.elegir(opciones)
}

function criaDe(
  contexto: ContextoMotor,
  madre: Animal,
): DatosNuevoAnimal {
  return {
    sexo: sexoDeCria(contexto),
    categoria: 'becerro',
    fechaNacimiento: contexto.fecha,
    pesoGramos: rango(
      contexto,
      'pesoNacimientoMinimoGramos',
      'pesoNacimientoMaximoGramos',
    ),
    potrero: madre.potrero,
    madreId: madre.id,
    // Al nacer puede no tener arete (BR-ID-001); se pone unos días después.
    conArete: false,
    conChip: false,
    // R-83: el peso al nacer se ajusta por la raza de la madre. El rango del
    // paquete es el de la raza de referencia (`cruzas`).
    escalaPeso: 'nacimiento',
  }
}

export function crearPaqueteCriaExtensiva(
  parametros: Readonly<Record<string, number>>,
): PaqueteTipoRancho {
  /** Día en que se espera cada parto, por vaca. */
  const partosPendientes = new Map<string, number>()
  /** Día en que se pone el arete a cada cría. */
  const aretesPendientes = new Map<string, number>()
  /** Día en que se desteta a cada cría. */
  const destetesPendientes = new Map<string, number>()

  const crecimiento = {
    becerro: {
      gramosPorDia: numero(parametros, 'gananciaBecerroGramosPorDia'),
      ruidoGramos: numero(parametros, 'ruidoGananciaBecerroGramos'),
    },
    // Las vacas y el toro adultos no ganan peso en esta corrida.
    vaca: { gramosPorDia: 0, ruidoGramos: 0 },
    toro: { gramosPorDia: 0, ruidoGramos: 0 },
  }

  return {
    crecimiento,

    iniciar(contexto) {
      const fecha = contexto.fecha

      for (let i = 0; i < contexto.escenario.cabezas; i += 1) {
        const vaca = contexto.crearInicial({
          sexo: 'hembra',
          categoria: 'vaca',
          fechaNacimiento: sumarDias(
            fecha,
            -rango(contexto, 'diasEdadVacaMinimo', 'diasEdadVacaMaximo'),
          ),
          pesoGramos: rango(
            contexto,
            'pesoInicialVacaMinimoGramos',
            'pesoInicialVacaMaximoGramos',
          ),
          potrero: contexto.potreroAleatorio(),
          madreId: null,
          conArete: true,
          conChip: conChip(contexto),
          // R-83: las vacas del hato inicial se pesan con el rango adulto de la
          // raza de referencia; el motor lo ajusta por la raza que le toque.
          escalaPeso: 'adulto',
        })
        if (
          contexto.azar.siguiente() <
          probabilidad(contexto.parametros, 'probabilidadPrenezInicial')
        ) {
          partosPendientes.set(
            vaca.id,
            contexto.dia + rango(contexto, 'diaMinimoPartoInicial', 'diaMaximoPartoInicial'),
          )
        }
      }

      const toros = Math.max(0, entero(contexto.parametros, 'torosPorHato'))
      for (let i = 0; i < toros; i += 1) {
        contexto.crearInicial({
          sexo: 'macho',
          categoria: 'toro',
          fechaNacimiento: sumarDias(
            fecha,
            -rango(contexto, 'diasEdadToroMinimo', 'diasEdadToroMaximo'),
          ),
          pesoGramos: rango(
            contexto,
            'pesoInicialToroMinimoGramos',
            'pesoInicialToroMaximoGramos',
          ),
          potrero: contexto.potreroAleatorio(),
          madreId: null,
          conArete: true,
          conChip: conChip(contexto),
          // R-83: el toro también se pesa con el rango adulto de su raza.
          escalaPeso: 'adulto',
        })
      }
    },

    planearDia(contexto) {
      const dia = contexto.dia

      // Muertes antes de los partos: una vaca muerta ya no pare.
      for (const animal of contexto.animalesPresentes()) {
        if (
          contexto.azar.siguiente() <
          probabilidadDeMuerte(contexto.parametros, animal.categoria)
        ) {
          contexto.morir(animal.id, null)
        }
      }

      for (const [madreId, diaDeParto] of partosPendientes) {
        if (diaDeParto > dia) {
          continue
        }
        partosPendientes.delete(madreId)
        const madre = contexto.buscarAnimal(madreId)
        if (madre === undefined || madre.estado !== 'presente') {
          continue
        }

        const cria = contexto.nacer(criaDe(contexto, madre))
        aretesPendientes.set(
          cria.id,
          dia + rango(contexto, 'diasHastaAreteMinimo', 'diasHastaAreteMaximo'),
        )
        destetesPendientes.set(
          cria.id,
          dia + rango(contexto, 'diasHastaDesteteMinimo', 'diasHastaDesteteMaximo'),
        )
      }

      for (const [criaId, diaDeArete] of aretesPendientes) {
        if (diaDeArete > dia) {
          continue
        }
        aretesPendientes.delete(criaId)
        contexto.ponerArete(criaId, conChip(contexto))
      }

      for (const [criaId, diaDeDestete] of destetesPendientes) {
        if (diaDeDestete > dia) {
          continue
        }
        destetesPendientes.delete(criaId)
        // Al destete la cría pasa por la báscula: es un pesaje medido, no una
        // estimación de la vista.
        contexto.pesar(criaId)
        contexto.destetar(criaId)
      }

      // Revisión periódica del hato adulto. La cría no se suma aquí porque su
      // día de manejo es el destete; pesarla cada vez que se revisan las vacas
      // inventaría manejo que el rancho no hace.
      const cadaCuantosDiasPesaje = Math.max(
        1,
        entero(contexto.parametros, 'diasEntrePesajes'),
      )
      if (dia > 0 && dia % cadaCuantosDiasPesaje === 0) {
        for (const animal of contexto.animalesPresentes()) {
          if (animal.categoria === 'becerro') {
            continue
          }
          contexto.pesar(animal.id)
        }
      }

      // Movimientos: las vacas y el toro cambian de potrero; la cría sigue a su
      // madre para que no quede sola en otro potrero.
      if (contexto.potreros.length > 1) {
        for (const animal of contexto.animalesPresentes()) {
          if (animal.categoria === 'becerro') {
            continue
          }
          if (
            contexto.azar.siguiente() >=
            probabilidad(contexto.parametros, 'probabilidadMovimientoPorDia')
          ) {
            continue
          }
          const destino = otroPotrero(contexto, animal.potrero)
          if (destino === null) {
            continue
          }
          contexto.mover(animal.id, destino)
          for (const cria of contexto.animalesPresentes()) {
            if (cria.madreId === animal.id && cria.estado === 'presente') {
              contexto.mover(cria.id, destino)
            }
          }
        }
      }

      const cadaCuantosDias = Math.max(
        1,
        entero(contexto.parametros, 'diasEntreConteos'),
      )
      if (dia % cadaCuantosDias === 0) {
        for (const animal of contexto.animalesPresentes()) {
          if (
            contexto.azar.siguiente() <
            probabilidad(contexto.parametros, 'probabilidadFaltantePorConteo')
          ) {
            contexto.faltar(animal.id)
          }
        }
      }
    },
  }
}
