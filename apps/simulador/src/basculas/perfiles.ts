import { parsearPerfil, type PerfilValidado } from '@rancho/captura'

/**
 * Los tres perfiles de estilo de una báscula (R-54).
 *
 * Un perfil describe el **estilo** de un indicador, no una marca: cómo se
 * conecta y cómo manda el peso. Los formatos de aquí son inventados para el
 * laboratorio; no copian el de ningún aparato real. `OQ-SCALE-001` sigue
 * abierta: un perfil de marca entra solo con su manual o con tramas reales
 * capturadas.
 *
 * Los tres hablan ASCII, terminan cada mensaje con retorno de carro y salto de
 * línea (CR LF) y mandan el peso en kilos o libras con signo opcional. La
 * letra `Q` es «quieto» y `M` «moviéndose».
 *
 * | Estilo | Cuándo manda | Trama |
 * | --- | --- | --- |
 * | `flujo-continuo` | Todo el tiempo, sin que nadie le pregunte. | `Q,352.500,kg` quieto / `M,352.500,kg` moviéndose |
 * | `pregunta-respuesta` | Solo cuando le llega la pregunta `P` y un fin de línea. | `=352.500kg` quieto / `~352.500kg` moviéndose |
 * | `paquete-con-estable` | Todo el tiempo, en paquetes con bandera de estable y de neto o bruto. | `#W;N;352.500;kg;Q` neto y quieto / `#W;B;361.000;kg;M` bruto y moviéndose |
 *
 * En el paquete, `N` es neto y `B` bruto: el peso bruto todavía trae la tara
 * del corral dentro y quien lo lea tiene que saberlo. El único estilo que dice
 * neto o bruto es ese; los otros dos dejan el tipo de peso desconocido.
 *
 * El detalle de cada formato es lo que ve el intérprete de `@rancho/captura`;
 * aquí se documenta para que David pueda compararlo con lo que manda su
 * báscula.
 */

/** El peso se manda como un flujo continuo, con una letra de quieto o moviéndose. */
export const PERFIL_FLUJO_CONTINUO: PerfilValidado = parsearPerfil({
  id: 'flujo-continuo',
  nombre: 'Flujo continuo',
  descripcion:
    'Manda el peso todo el tiempo, sin que nadie le pregunte: «Q,352.500,kg» cuando el animal ya se quedó quieto y «M,352.500,kg» mientras se mueve.',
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
    peso: { patron: '^(?<estable>[QM]),(?<peso>[+-]?\\d+(?:\\.\\d+)?),(?<unidad>kg|lb)$' },
    unidad: {
      tipo: 'grupo',
      grupo: 'unidad',
      valores: [
        { texto: 'kg', unidad: 'kg' },
        { texto: 'lb', unidad: 'lb' },
      ],
    },
    estable: { tipo: 'grupo', grupo: 'estable', valoresEstables: ['Q'] },
    netoBruto: { tipo: 'no-lo-dice' },
    peticion: { tipo: 'ninguna' },
  },
})

/**
 * El peso solo sale cuando se pregunta: el aparato no manda nada por su
 * cuenta. Es el estilo en el que una persona aprieta «leer» y espera.
 */
export const PERFIL_PREGUNTA_RESPUESTA: PerfilValidado = parsearPerfil({
  id: 'pregunta-respuesta',
  nombre: 'Pregunta y respuesta',
  descripcion:
    'No manda nada por su cuenta: contesta «=352.500kg» (ya se quedó quieto) o «~352.500kg» (se está moviendo) cuando le llega la pregunta «P» y un fin de línea. Se le vuelve a preguntar cada 200 ms.',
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
    peso: { patron: '^(?<estable>[=~])(?<peso>[+-]?\\d+(?:\\.\\d+)?)kg$' },
    unidad: { tipo: 'fija', unidad: 'kg' },
    estable: { tipo: 'grupo', grupo: 'estable', valoresEstables: ['='] },
    netoBruto: { tipo: 'no-lo-dice' },
    peticion: { tipo: 'comando', comando: 'P\\r\\n', esperaMs: 400, cadaMs: 200 },
  },
})

/**
 * Cada mensaje es un paquete con bandera de estable y de neto o bruto. Es el
 * único estilo que puede decir que el peso trae tara dentro.
 */
export const PERFIL_PAQUETE_CON_ESTABLE: PerfilValidado = parsearPerfil({
  id: 'paquete-con-estable',
  nombre: 'Paquete con bandera de estable',
  descripcion:
    'Manda el peso todo el tiempo en paquetes con bandera de estable y de neto o bruto: «#W;N;352.500;kg;Q» es neto y quieto; «#W;B;361.000;kg;M» es bruto (trae la tara del corral) y todavía se mueve.',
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
        '^#W;(?<neto>[NB]);(?<peso>[+-]?\\d+(?:\\.\\d+)?);(?<unidad>kg|lb);(?<estable>[QM])$',
    },
    unidad: {
      tipo: 'grupo',
      grupo: 'unidad',
      valores: [
        { texto: 'kg', unidad: 'kg' },
        { texto: 'lb', unidad: 'lb' },
      ],
    },
    estable: { tipo: 'grupo', grupo: 'estable', valoresEstables: ['Q'] },
    netoBruto: { tipo: 'grupo', grupo: 'neto', valoresNeto: ['N'], valoresBruto: ['B'] },
    peticion: { tipo: 'ninguna' },
  },
})

/** Los ids de los tres estilos. */
export const ESTILOS_DE_BASCULA = [
  'flujo-continuo',
  'pregunta-respuesta',
  'paquete-con-estable',
] as const

export type EstiloDeBascula = (typeof ESTILOS_DE_BASCULA)[number]

const PERFILES: Readonly<Record<EstiloDeBascula, PerfilValidado>> = {
  'flujo-continuo': PERFIL_FLUJO_CONTINUO,
  'pregunta-respuesta': PERFIL_PREGUNTA_RESPUESTA,
  'paquete-con-estable': PERFIL_PAQUETE_CON_ESTABLE,
}

/** El perfil de un estilo, ya validado. */
export function perfilDeEstilo(estilo: EstiloDeBascula): PerfilValidado {
  return PERFILES[estilo]
}

/** Los tres perfiles, en el orden en que se documentan. */
export const PERFILES_DE_ESTILO: readonly PerfilValidado[] = ESTILOS_DE_BASCULA.map(perfilDeEstilo)
