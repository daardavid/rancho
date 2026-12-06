import {
  LARGO_MAXIMO_DE_TEXTO_ORIGINAL,
  crearLecturaDeIdentidad,
  type LecturaDeIdentidad,
  type MotivoDeIdentidadNoLeida,
} from './identidad'
import { leerAreteDicho } from './voz'

export type OpcionesDeLecturaDeVoz = {
  /**
   * La confianza que trae el transcriptor, de 0 a 1. La lectura final se queda
   * con la menor de las dos: un número claro dicho por un transcriptor que no
   * está seguro no es una identidad segura.
   */
  readonly confianzaDelTranscriptor?: number
}

export type ResultadoDeLecturaDeVoz =
  | { readonly ok: true; readonly lectura: LecturaDeIdentidad }
  | { readonly ok: false; readonly motivo: MotivoDeIdentidadNoLeida; readonly detalle: string }

/**
 * El camino completo de una frase dicha a una lectura de identidad (R-60).
 *
 * Junta el lector de aretes con la validación de la lectura: la confianza es la
 * menor entre la del lector y la del transcriptor, y el texto original se
 * conserva para poder auditar qué se oyó. Si el texto no trae un arete claro,
 * no se arma ninguna lectura.
 */
export function leerIdentidadDeVoz(
  texto: string,
  ocurridoEn: string,
  opciones: OpcionesDeLecturaDeVoz = {},
): ResultadoDeLecturaDeVoz {
  const arete = leerAreteDicho(texto)
  if (!arete.ok) {
    return { ok: false, motivo: arete.motivo, detalle: arete.detalle }
  }

  const delTranscriptor = opciones.confianzaDelTranscriptor ?? 1
  if (!Number.isFinite(delTranscriptor) || delTranscriptor < 0 || delTranscriptor > 1) {
    throw new RangeError('«confianzaDelTranscriptor» va de 0 a 1.')
  }

  /**
   * El texto original se guarda sin tocar: si no cabe, la lectura no se arma.
   * Recortarlo sería guardar una frase que nadie dijo.
   */
  if (texto.length > LARGO_MAXIMO_DE_TEXTO_ORIGINAL) {
    return {
      ok: false,
      motivo: 'demasiado-largo',
      detalle: `La frase tiene ${texto.length} caracteres y no cabe en una lectura de identidad.`,
    }
  }

  const lectura = crearLecturaDeIdentidad({
    arete: arete.arete,
    fuente: 'voz',
    ocurridoEn,
    confianza: Math.min(arete.confianza, delTranscriptor),
    textoOriginal: texto,
  })

  return { ok: true, lectura }
}
