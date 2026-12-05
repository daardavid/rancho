import type { FichaConHistoria } from '@rancho/api-contracts'

import { ClienteRancho, ErrorDeRancho, type OpcionesCliente } from '../captura/cliente'
import { leerCsv, columna } from './csv'
import type {
  AnimalEnRancho,
  NacimientoEnRancho,
  PesoEnRancho,
  RegistrosDeRancho,
} from './tipos'

/**
 * Lee lo que quedó en RANCHO por HTTP (R-50).
 *
 * Solo usa lo que la app ya expone: la lista y la ficha de animales viajan por
 * las rutas de lectura, y los pesos y los eventos por la exportación
 * (`/api/exports/weights`, `/api/exports/events`). No importa nada de
 * `apps/api/src` ni pide una ruta nueva.
 *
 * Las columnas del CSV se buscan por su nombre en español, que es el de la
 * exportación; si falta una, el lector rompe con un mensaje que la nombra.
 */

export type OpcionesDeLectura = OpcionesCliente

export async function leerRegistrosDeRancho(
  opciones: OpcionesDeLectura,
): Promise<RegistrosDeRancho> {
  const cliente = new ClienteRancho(opciones)
  await cliente.entrar()
  try {
    const lista = (await cliente.leer('/api/animals')) as {
      animales: readonly { readonly id: string }[]
    }
    const animales: AnimalEnRancho[] = []
    for (const resumen of lista.animales) {
      const ficha = (await cliente.leer(`/api/animals/${resumen.id}`)) as FichaConHistoria
      animales.push(animalDe(ficha))
    }

    const pesos = pesosDe(await cliente.leerTexto('/api/exports/weights'))
    const nacimientos = nacimientosDe(await cliente.leerTexto('/api/exports/events'))

    return { animales, pesos, nacimientos }
  } finally {
    await cliente.salir()
  }
}

function animalDe(ficha: FichaConHistoria): AnimalEnRancho {
  return {
    id: ficha.id,
    sexo: ficha.sexo,
    categoria: ficha.categoria,
    activo: ficha.activo,
    salida:
      ficha.salida === null
        ? null
        : { motivo: ficha.salida.motivo, fecha: ficha.salida.fecha },
    marcas: ficha.marcas.map((marca) => ({
      tipo: marca.tipo,
      valor: marca.valor,
      desde: marca.desde,
      estado: marca.estado,
    })),
  }
}

/**
 * Las filas pesadas de la exportación.
 *
 * Un hueco no trae fila: la exportación de pesos no lo incluye, y el árbitro no
 * lo cuenta como peso.
 */
function pesosDe(texto: string): PesoEnRancho[] {
  const { filas } = leerCsv(texto)
  return filas.map((fila) => ({
    animalId: columna(fila, 'Id del animal'),
    dia: columna(fila, 'Día'),
    kilos: columna(fila, 'Kilos'),
    calidad: calidadDe(columna(fila, 'Calidad')),
  }))
}

/**
 * Los nacimientos de la exportación de eventos.
 *
 * Solo el renglón `Nacimiento` trae una cría con su día. Las salidas no se usan
 * aquí: la salida se lee de la ficha, donde está el motivo y el día en que se
 * supo.
 */
function nacimientosDe(texto: string): NacimientoEnRancho[] {
  const { filas } = leerCsv(texto)
  const nacimientos: NacimientoEnRancho[] = []
  for (const fila of filas) {
    if (columna(fila, 'Tipo') !== 'Nacimiento') {
      continue
    }
    const dia = columna(fila, 'Día')
    nacimientos.push({
      animalId: columna(fila, 'Id del animal'),
      dia: dia === '' ? null : dia,
    })
  }
  return nacimientos
}

const CALIDADES: Readonly<Record<string, string>> = {
  'Medido en la báscula': 'measured',
  'Visto, no medido': 'observed',
  'Me lo dijeron': 'declared',
}

/** La etiqueta de la exportación de vuelta al código de RANCHO. */
function calidadDe(etiqueta: string): string {
  const codigo = CALIDADES[etiqueta]
  if (codigo === undefined) {
    throw new ErrorDeRancho(
      `La exportación trajo una calidad que el árbitro no reconoce: «${etiqueta}».`,
      null,
      null,
    )
  }
  return codigo
}
