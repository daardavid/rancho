import { cuerpoDeLaTrama } from '../basculas/tramas.ts'
import type { EstiloDeBascula } from '../basculas/perfiles.ts'
import {
  compararCableYCamara,
  ventanaDelCable,
  type ComparacionDelAnimal,
  type LecturaDeLaCamaraComparable,
  type LecturaDelCable,
  type TrazaDelCable,
} from './panel-del-cable.ts'
import type { Jornada, VacaDeJornada } from './jornada.ts'

/**
 * El texto del panel del cable (R-70).
 *
 * `panel-del-cable.ts` decide qué bytes salieron y qué leyó el intérprete; este
 * archivo los pone en lenguaje del rancho para que `vista/jornada-mando.ts` solo
 * tenga que escribir nodos en el DOM. Separar el texto del dibujo es lo que deja
 * probar lo que David va a leer sin abrir un navegador.
 *
 * Ver [INC-014](../../../../../docs/product/increments/INC-014-modo-jornada.md).
 */

/** Los tres estilos de R-54, con el nombre que se ve en el selector. */
export const ESTILOS_EN_EL_PANEL: readonly {
  readonly estilo: EstiloDeBascula
  readonly nombre: string
}[] = Object.freeze([
  { estilo: 'flujo-continuo', nombre: 'Flujo continuo (habla solo)' },
  { estilo: 'pregunta-respuesta', nombre: 'Pregunta y respuesta (habla si le preguntas)' },
  { estilo: 'paquete-con-estable', nombre: 'Paquete con bandera (dice neto o bruto)' },
])

/** Cómo se llama el motivo de un descarte, en lenguaje del rancho. */
const DESCARTES_EN_PALABRAS: Readonly<Record<string, string>> = {
  'mensaje-vacio': 'llegó un mensaje vacío',
  'no-coincide': 'el mensaje no es del estilo elegido',
  'sin-peso': 'el mensaje no traía peso',
  'unidad-desconocida': 'no se sabe si es kilo o libra',
  'peso-invalido': 'el número no es un peso que se pueda anotar',
  inestable: 'el animal todavía se movía',
  incompleto: 'la trama se cortó a la mitad',
  'demasiado-largo': 'llegó basura demasiado larga',
}

export function motivoDelDescarteEnPalabras(motivo: string): string {
  return DESCARTES_EN_PALABRAS[motivo] ?? motivo
}

/** Cómo se escribe la calidad de un peso, que no es lo mismo para el cable y la cámara. */
export const CALIDAD_EN_PALABRAS: Readonly<Record<string, string>> = {
  measured: 'medido',
  observed: 'observado',
}

/** Una línea de la consola del cable, ya lista para pintarse. */
export type LineaDelPanel = {
  readonly indice: number
  /** «00:04.3», el reloj de la jornada. */
  readonly reloj: string
  /** El arete del animal cuya plataforma habló. */
  readonly arete: string
  /** Los bytes en texto, con `\r\n` visible. */
  readonly texto: string
  /** Los mismos bytes en hexadecimal. */
  readonly hex: string
}

/** Una lectura del intérprete, ya lista para pintarse. */
export type LecturaDelPanel = {
  readonly indice: number
  readonly reloj: string
  readonly arete: string
  readonly kilos: string
  /** Siempre `measured`: el cable solo entrega pesos estables. */
  readonly calidad: string
  /** Cuántas tramas dijeron el mismo peso. */
  readonly tramas: string
  /** «neto», «bruto» o «el indicador no lo dice». */
  readonly tipoDePeso: string
}

/** Un descarte del intérprete, ya listo para pintarse. */
export type DescarteDelPanel = {
  readonly indice: number
  readonly reloj: string
  readonly arete: string
  readonly motivo: string
}

/** Todo lo que el panel del cable pinta en un instante de la jornada. */
export type PanelDelCablePintado = {
  /** El estilo que se está viendo, con su nombre. */
  readonly estilo: EstiloDeBascula
  readonly estiloEnPalabras: string
  /** Cuántos baudios y qué fin de línea declara el perfil de ese estilo. */
  readonly conexion: string
  /** Una línea por estilo con la trama de ejemplo, para el selector. */
  readonly ejemplo: string
  readonly lineas: readonly LineaDelPanel[]
  readonly lecturas: readonly LecturaDelPanel[]
  readonly descartes: readonly DescarteDelPanel[]
  /** «12 de 1,203»: qué tanto del cable se ha visto. */
  readonly progreso: string
  /** Lo que se dice cuando todavía no hay una sola trama. */
  readonly aviso: string | null
  readonly comparacion: ComparacionDelAnimal
}

/** El reloj de la jornada en `mm:ss.d`, igual que la barra de abajo. */
function relojDe(instanteMs: number, inicioMs: number): string {
  const total = Math.max(0, Math.round(instanteMs - inicioMs))
  const minutos = Math.floor(total / 60_000)
  const segundos = Math.floor((total % 60_000) / 1000)
  const decimas = Math.floor((total % 1000) / 100)
  return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}.${decimas}`
}

function armarMapaDeAretes(jornada: Jornada): ReadonlyMap<string, string> {
  const mapa = new Map<string, string>()
  for (const vaca of jornada.vacas) {
    mapa.set(vaca.id, vaca.arete ?? 'sin arete')
  }
  return mapa
}

function conexionEnPalabras(perfil: TrazaDelCable['perfil']): string {
  const conexion = perfil.conexion
  if (conexion.tipo !== 'serial') {
    return `por ${conexion.tipo}, fin de línea ${conexion.finDeLinea}`
  }
  return `${String(conexion.baudRate)} baudios, ${String(conexion.dataBits)}N${String(conexion.stopBits)}, fin de línea ${conexion.finDeLinea}`
}

/**
 * La trama de ejemplo de un estilo, con el peso de 352.5 kg.
 *
 * Es lo que David compara con lo que manda su báscula: el formato del estilo,
 * escrito una vez y tomado de la misma función que arma los bytes de verdad.
 */
export function ejemploDelEstilo(estilo: EstiloDeBascula): string {
  return cuerpoDeLaTrama(estilo, { kilos: '352.5', estable: true })
}

/** El nombre del estilo, como lo muestra el panel. */
export function nombreDelEstilo(estilo: EstiloDeBascula): string {
  return ESTILOS_EN_EL_PANEL.find((entrada) => entrada.estilo === estilo)?.nombre ?? estilo
}

const NUMERO_DE_TRAMAS = new Intl.NumberFormat('es-MX')

/**
 * Todo lo que el panel del cable pinta en un instante de la jornada.
 *
 * Recibe la traza del día —que ya está calculada de una vez— y el instante que
 * corre, y devuelve solo texto. La cámara entra aquí como el número y el peso que
 * entregó su lector, para que la comparación sea entre lo que dijo cada uno y no
 * entre un peso y la verdad.
 */
export function pintarPanelDelCable(opciones: {
  readonly jornada: Jornada
  readonly traza: TrazaDelCable
  readonly hastaMs: number
  readonly vaca: VacaDeJornada | null
  readonly camara: LecturaDeLaCamaraComparable | null
}): PanelDelCablePintado {
  const { jornada, traza, hastaMs, vaca, camara } = opciones
  const aretes = armarMapaDeAretes(jornada)

  const ventana = ventanaDelCable(traza, hastaMs)

  const lineas: LineaDelPanel[] = ventana.lineas.map((linea) => ({
    indice: linea.indice,
    reloj: relojDe(linea.ocurridoEnMs, jornada.inicioMs),
    arete: aretes.get(linea.animalId) ?? 'sin arete',
    texto: linea.texto,
    hex: linea.hex,
  }))

  const lecturas: LecturaDelPanel[] = ventana.lecturas.map((lectura) => ({
    indice: lectura.indice,
    reloj: relojDe(lectura.ocurridoEnMs, jornada.inicioMs),
    arete: aretes.get(lectura.animalId) ?? 'sin arete',
    kilos: lectura.lectura.kilos,
    calidad: CALIDAD_EN_PALABRAS[lectura.lectura.calidad] ?? lectura.lectura.calidad,
    tramas:
      lectura.tramas === 1 ? '1 trama' : `${NUMERO_DE_TRAMAS.format(lectura.tramas)} tramas`,
    tipoDePeso:
      lectura.lectura.tipoDePeso === null
        ? 'el indicador no lo dice'
        : lectura.lectura.tipoDePeso,
  }))

  const descartes: DescarteDelPanel[] = ventana.descartes.map((descarte) => ({
    indice: descarte.indice,
    reloj: relojDe(descarte.ocurridoEnMs, jornada.inicioMs),
    arete: aretes.get(descarte.animalId) ?? 'sin arete',
    motivo: motivoDelDescarteEnPalabras(descarte.descarte.motivo),
  }))

  const ultima: LecturaDelCable | null =
    vaca === null ? null : (traza.lecturas.filter((lectura) => lectura.animalId === vaca.id).at(-1) ?? null)
  /** Una lectura que el reloj todavía no alcanza no se compara como si hubiera pasado. */
  const delCable = ultima !== null && ultima.ocurridoEnMs <= hastaMs ? ultima : null

  return {
    estilo: traza.estilo,
    estiloEnPalabras: nombreDelEstilo(traza.estilo),
    conexion: conexionEnPalabras(traza.perfil),
    ejemplo: ejemploDelEstilo(traza.estilo),
    lineas,
    lecturas,
    descartes,
    progreso: `${NUMERO_DE_TRAMAS.format(ventana.totalDeLineas)} de ${NUMERO_DE_TRAMAS.format(traza.lineas.length)} tramas · ${NUMERO_DE_TRAMAS.format(ventana.totalDeLecturas)} de ${NUMERO_DE_TRAMAS.format(traza.lecturas.length)} lecturas`,
    aviso:
      traza.lineas.length === 0
        ? 'Este día no tiene animales que suban a la báscula: no hay bytes que mostrar.'
        : ventana.totalDeLineas === 0
          ? 'La jornada todavía no llega a la primera trama: dale reproducir o avanza el reloj.'
          : null,
    comparacion: compararCableYCamara(vaca, delCable, camara),
  }
}
