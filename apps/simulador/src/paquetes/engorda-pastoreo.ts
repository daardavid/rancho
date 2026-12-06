import { sumarDias } from '../tiempo.ts'
import type {
  ContextoMotor,
  DatosNuevoAnimal,
  PaqueteTipoRancho,
  Sexo,
} from '../motor/tipos.ts'

/**
 * Paquete `engorda-pastoreo` (R-48): becerros que ganan peso en potrero,
 * pesaje programado cada 15 días, compras y ventas por kilo y muertes raras.
 *
 * Todos los valores de `PARAMETROS_ENGORDA` son **supuestos del laboratorio**:
 * no son datos del rancho de Balancán ni una recomendación de manejo. Se
 * pueden cambiar desde `parametros` en el escenario.
 */

export const CATEGORIAS_ENGORDA = ['becerro'] as const

export const PARAMETROS_ENGORDA: Readonly<Record<string, number>> = {
  // Supuesto: pesaje de becerros cada 15 días (BR-WEIGH-001, práctica actual).
  diasEntrePesajes: 15,

  // Supuesto: becerro de engorda en pastoreo tropical que entra con 150–240 kg
  // y gana alrededor de 0.75 kg/día con ruido de ±0.15 kg/día.
  pesoInicialBecerroMinimoGramos: 150_000,
  pesoInicialBecerroMaximoGramos: 240_000,
  gananciaBecerroGramosPorDia: 750,
  ruidoGananciaBecerroGramos: 150,

  // Supuesto: fecha de nacimiento desconocida; solo se estima la edad al alta.
  diasNacimientoMinimo: 180,
  diasNacimientoMaximo: 300,

  // Supuesto: se vende al alcanzar unos 350 kg y se espera hasta 10 días.
  // Así una corrida de 180 días alcanza a mostrar ventas por kilo.
  pesoObjetivoVentaGramos: 350_000,
  diasEsperaVentaMinimo: 0,
  diasEsperaVentaMaximo: 10,

  // Supuesto: compra ocasional de 1 a 3 becerros al día con probabilidad 1 %.
  probabilidadCompraPorDia: 0.01,
  compraMinimaCabezas: 1,
  compraMaximaCabezas: 3,
  pesoCompraMinimoGramos: 150_000,
  pesoCompraMaximoGramos: 240_000,

  // Supuesto: muerte rara, 0.003 % por cabeza por día.
  probabilidadMuerteBecerroPorDia: 0.00003,

  // Supuesto: precios de laboratorio, no precios del rancho.
  precioCompraPorKiloCentavos: 5_200,
  precioVentaPorKiloCentavos: 5_600,

  // Supuesto: la mitad de los aretes trae chip.
  probabilidadChip: 0.5,
  // Supuesto: la mitad de las compras y del hato inicial son hembras.
  probabilidadHembra: 0.5,
}

function numero(parametros: Readonly<Record<string, number>>, nombre: string): number {
  const valor = parametros[nombre]
  if (valor === undefined) {
    throw new Error(`El paquete engorda-pastoreo necesita el parámetro «${nombre}».`)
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

function becerroComprado(contexto: ContextoMotor): DatosNuevoAnimal {
  return {
    sexo: sexoDe(contexto),
    categoria: 'becerro',
    // Una compra no trae fecha de nacimiento: el dato queda como desconocido.
    fechaNacimiento: null,
    pesoGramos: rango(contexto, 'pesoCompraMinimoGramos', 'pesoCompraMaximoGramos'),
    potrero: contexto.potreroAleatorio(),
    madreId: null,
    conArete: true,
    conChip: conChip(contexto),
  }
}

export function crearPaqueteEngordaPastoreo(
  parametros: Readonly<Record<string, number>>,
): PaqueteTipoRancho {
  /** Animales que ya alcanzaron el peso de venta y esperan el día de salida. */
  const ventasPendientes = new Map<string, number>()

  const crecimiento = {
    becerro: {
      gramosPorDia: numero(parametros, 'gananciaBecerroGramosPorDia'),
      ruidoGramos: numero(parametros, 'ruidoGananciaBecerroGramos'),
    },
  }

  return {
    crecimiento,

    iniciar(contexto) {
      const fecha = contexto.fecha
      for (let i = 0; i < contexto.escenario.cabezas; i += 1) {
        contexto.crearInicial({
          sexo: sexoDe(contexto),
          categoria: 'becerro',
          fechaNacimiento: sumarDias(
            fecha,
            -rango(contexto, 'diasNacimientoMinimo', 'diasNacimientoMaximo'),
          ),
          pesoGramos: rango(
            contexto,
            'pesoInicialBecerroMinimoGramos',
            'pesoInicialBecerroMaximoGramos',
          ),
          potrero: contexto.potreroAleatorio(),
          madreId: null,
          conArete: true,
          conChip: conChip(contexto),
        })
      }
    },

    planearDia(contexto) {
      const dia = contexto.dia

      // Muertes raras: se revisan antes de pesar para no pesar un animal muerto.
      for (const animal of contexto.animalesPresentes()) {
        if (
          contexto.azar.siguiente() <
          probabilidad(contexto.parametros, 'probabilidadMuerteBecerroPorDia')
        ) {
          contexto.morir(animal.id, null)
        }
      }

      if (
        contexto.azar.siguiente() <
        probabilidad(contexto.parametros, 'probabilidadCompraPorDia')
      ) {
        const cantidad = rango(contexto, 'compraMinimaCabezas', 'compraMaximaCabezas')
        const lote = Array.from({ length: cantidad }, () => becerroComprado(contexto))
        contexto.comprar(
          lote,
          entero(contexto.parametros, 'precioCompraPorKiloCentavos'),
        )
      }

      // Pesaje programado de todos los animales presentes.
      const cadaCuantosDias = Math.max(
        1,
        entero(contexto.parametros, 'diasEntrePesajes'),
      )
      if (dia % cadaCuantosDias === 0) {
        for (const animal of contexto.animalesPresentes()) {
          contexto.pesar(animal.id)
        }
      }

      // El animal que llega al peso objetivo se aparta para venta.
      const pesoObjetivo = numero(parametros, 'pesoObjetivoVentaGramos')
      for (const animal of contexto.animalesPresentes()) {
        if (ventasPendientes.has(animal.id) || animal.pesoGramos < pesoObjetivo) {
          continue
        }
        ventasPendientes.set(
          animal.id,
          dia + rango(contexto, 'diasEsperaVentaMinimo', 'diasEsperaVentaMaximo'),
        )
      }

      for (const [animalId, diaDeVenta] of ventasPendientes) {
        if (diaDeVenta > dia) {
          continue
        }
        ventasPendientes.delete(animalId)
        contexto.vender(
          animalId,
          entero(contexto.parametros, 'precioVentaPorKiloCentavos'),
        )
      }
    },
  }
}
