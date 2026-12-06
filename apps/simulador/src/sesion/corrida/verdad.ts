import { temperamentoValido, type Temperamento } from '../../motor/temperamento'
import { digitosDelArete } from '../../voz/index'
import type { DiaDePesaje, PesajeDeLaCorrida } from './tipos'

/**
 * Saca de la verdad del motor las sesiones de pesaje, día por día (R-64).
 *
 * El motor ya dice quién pesó, qué día y con cuántos kilos: los `pesaje` de la
 * verdad. Un día de pesaje es una sesión de báscula, así que la corrida arma
 * una sesión por día, en el orden de los pesajes de la verdad.
 *
 * `conChip` sale del `alta` del animal, no del pesaje: la verdad del pesaje no
 * lo trae y el bastón no puede inventar un chip que el hato no tiene. Un
 * animal sin alta conocida se queda sin chip, que es lo que el emulador de
 * R-62 necesita para no leerlo.
 *
 * `temperamento` (R-78) sale también del evento que dio de alta al animal —su
 * `alta`, su `compra` o el `parto` que lo trajo al mundo—, porque el pesaje en
 * sí no lo repite: el temperamento es del animal y no cambia con los días. Una
 * verdad vieja, escrita antes de R-78, no lo trae y el animal se lee como
 * tranquilo (1) en vez de inventarle un número.
 *
 * Los aretes esperados son los dígitos del arete tal como el vaquero los diría:
 * `SINIIGA-balancan-hoy-000000001` se dice `000000001`. Un arete sin dígitos no
 * se espera por voz: no hay número que decir.
 */
export function diasDePesajeDeLaVerdad(
  eventos: readonly { readonly tipo: string }[],
  animales: readonly {
    readonly id: string
    readonly chip: boolean
    /** Temperamento del animal (R-78); ausente en una verdad anterior a R-78. */
    readonly temperamento?: Temperamento | undefined
  }[],
): readonly DiaDePesaje[] {
  const datosDelAnimal = new Map<string, { readonly conChip: boolean; readonly temperamento: Temperamento }>()
  for (const animal of animales) {
    datosDelAnimal.set(animal.id, {
      conChip: animal.chip,
      temperamento: temperamentoValido(animal.temperamento),
    })
  }

  /** El temperamento que declara el evento de alta, para el animal que no venga en la lista. */
  const temperamentoPorAlta = new Map<string, Temperamento>()
  const anotarAlta = (animal: { readonly id: string; readonly temperamento?: Temperamento | undefined }): void => {
    if (!temperamentoPorAlta.has(animal.id)) {
      temperamentoPorAlta.set(animal.id, temperamentoValido(animal.temperamento))
    }
  }
  for (const evento of eventos) {
    if (evento.tipo === 'alta') {
      const alta = evento as unknown as {
        readonly animal: { readonly id: string; readonly temperamento?: Temperamento }
      }
      anotarAlta(alta.animal)
    } else if (evento.tipo === 'compra') {
      const compra = evento as unknown as {
        readonly animales: readonly { readonly id: string; readonly temperamento?: Temperamento }[]
      }
      for (const animal of compra.animales) {
        anotarAlta(animal)
      }
    } else if (evento.tipo === 'parto') {
      const parto = evento as unknown as {
        readonly cria: { readonly id: string; readonly temperamento?: Temperamento }
      }
      anotarAlta(parto.cria)
    }
  }

  const porDia = new Map<string, PesajeDeLaCorrida[]>()

  for (const evento of eventos) {
    if (evento.tipo !== 'pesaje') {
      continue
    }
    const pesaje = evento as {
      readonly tipo: 'pesaje'
      readonly dia: string
      readonly animalId: string
      readonly arete: string | null
      readonly kilos: string
    }

    const datos = datosDelAnimal.get(pesaje.animalId)
    const lista = porDia.get(pesaje.dia) ?? []
    lista.push({
      animalId: pesaje.animalId,
      arete: pesaje.arete,
      kilos: pesaje.kilos,
      conChip: datos?.conChip === true,
      temperamento:
        datos?.temperamento ?? temperamentoPorAlta.get(pesaje.animalId) ?? 1,
    })
    porDia.set(pesaje.dia, lista)
  }

  const dias = [...porDia.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

  return dias.map(([dia, pesajes]) => ({
    dia,
    pesajes,
    aretesEsperados: aretesEsperadosDe(pesajes),
  }))
}

/**
 * Los aretes del día tal como el dueño los tendría en la lista de esperados.
 *
 * Se deduplican porque la lista es un conjunto: dos pesajes del mismo arete en
 * un día son cosa del laboratorio, no una razón para pedir dos veces el mismo
 * arete. Un arete con los mismos dígitos que otro (dos aretes que se dicen
 * igual) cuenta una sola vez, que es justo la limitación que la voz tiene.
 */
function aretesEsperadosDe(pesajes: readonly PesajeDeLaCorrida[]): readonly string[] {
  const esperados = new Set<string>()
  for (const pesaje of pesajes) {
    const digitos = digitosDelArete(pesaje.arete)
    if (digitos !== null) {
      esperados.add(digitos)
    }
  }
  return [...esperados]
}
