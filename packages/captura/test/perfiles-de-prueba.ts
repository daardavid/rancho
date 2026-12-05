import { codificarTexto } from '../src/bytes'
import { parsearPerfil, type PerfilValidado } from '../src/perfil'

/**
 * Perfiles de prueba con tramas armadas a mano.
 *
 * No son perfiles de marca: son formatos inventados para probar el intérprete.
 * Los perfiles de estilo de una báscula real llegan en R-54.
 */

/** Flujo continuo: `ST,351.500,kg` o `US,351.500,kg`. Sin pregunta. */
export const PERFIL_DE_PRUEBA: PerfilValidado = parsearPerfil({
  id: 'prueba-flujo',
  nombre: 'Flujo de prueba',
  descripcion: 'Perfil de prueba con estabilidad, peso y unidad en cada línea.',
  conexion: {
    tipo: 'serial',
    baudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    paridad: 'none',
    finDeLinea: 'crlf',
  },
  formato: {
    separadorDeMensajes: { tipo: 'fin-de-linea' },
    peso: {
      patron: '^(?<estable>ST|US),(?<peso>[+-]?\\d+(?:\\.\\d+)?),(?<unidad>kg|lb)$',
    },
    unidad: {
      tipo: 'grupo',
      grupo: 'unidad',
      valores: [
        { texto: 'kg', unidad: 'kg' },
        { texto: 'lb', unidad: 'lb' },
      ],
    },
    estable: { tipo: 'grupo', grupo: 'estable', valoresEstables: ['ST'] },
    netoBruto: { tipo: 'no-lo-dice' },
    peticion: { tipo: 'ninguna' },
  },
})

/** Paquete con neto o bruto: `PESO;351.500;kg;S;N`. */
export const PERFIL_DE_PRUEBA_CON_NETO: PerfilValidado = parsearPerfil({
  id: 'prueba-paquete',
  nombre: 'Paquete de prueba',
  descripcion: 'Perfil de prueba con bandera de estable y de neto o bruto.',
  conexion: {
    tipo: 'serial',
    baudRate: 4800,
    dataBits: 8,
    stopBits: 1,
    paridad: 'none',
    finDeLinea: 'crlf',
  },
  formato: {
    separadorDeMensajes: { tipo: 'fin-de-linea' },
    peso: {
      patron:
        '^PESO;(?<peso>[+-]?\\d+(?:\\.\\d+)?);(?<unidad>kg|lb);(?<estable>S|M);(?<neto>N|B)$',
    },
    unidad: {
      tipo: 'grupo',
      grupo: 'unidad',
      valores: [
        { texto: 'kg', unidad: 'kg' },
        { texto: 'lb', unidad: 'lb' },
      ],
    },
    estable: { tipo: 'grupo', grupo: 'estable', valoresEstables: ['S'] },
    netoBruto: { tipo: 'grupo', grupo: 'neto', valoresNeto: ['N'], valoresBruto: ['B'] },
    peticion: { tipo: 'ninguna' },
  },
})

/** Sin separador de mensajes: el peso se reconoce por patrón. */
export const PERFIL_SIN_SEPARADOR: PerfilValidado = parsearPerfil({
  id: 'prueba-sin-separador',
  nombre: 'Sin separador',
  descripcion: 'Perfil de prueba sin separador: el peso se reconoce por su patrón.',
  conexion: {
    tipo: 'serial',
    baudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    paridad: 'none',
    finDeLinea: 'ninguno',
  },
  formato: {
    separadorDeMensajes: { tipo: 'ninguno' },
    peso: { patron: '^(?<peso>[+-]?\\d+(?:\\.\\d+)?)kg$' },
    unidad: { tipo: 'fija', unidad: 'kg' },
    /** El aparato solo contesta; por eso se puede afirmar que ya se congeló. */
    estable: { tipo: 'siempre' },
    netoBruto: { tipo: 'no-lo-dice' },
    peticion: { tipo: 'comando', comando: 'P\\r', esperaMs: 1000 },
  },
})

/** Reloj fijo: la misma trama siempre da el mismo instante. */
export const RELOJ_FIJO = (): Date => new Date('2026-05-01T16:00:00.000Z')

export const OPCIONES = {
  referenciaInstrumento: 'puerto-de-prueba',
  reloj: RELOJ_FIJO,
} as const

export function bytes(texto: string): Uint8Array {
  return codificarTexto(texto)
}
