import type {
  AgregarMarca,
  RegistrarAnimal,
  RegistrarNacimiento,
  RegistrarSalida,
  RegistrarSesion,
} from '@rancho/api-contracts'

import { crearAzar, type GeneradorAzar } from '../azar.ts'
import type { Escenario } from '../escenario/esquema.ts'
import type {
  AnimalEnVerdad,
  Evento,
  EventoAlta,
  EventoArete,
  EventoCompra,
  EventoFaltante,
  EventoMuerte,
  EventoParto,
  EventoPesaje,
  EventoVenta,
  TipoEvento,
} from '../motor/tipos.ts'
import { sumarDias } from '../tiempo.ts'
import { resolverCaptura, type CapturaManual } from './esquema.ts'
import { uuidDe } from './uuid.ts'

/**
 * Emulador de captura manual (R-49).
 *
 * Toma la verdad del motor y decide, evento por evento, qué registraría una
 * persona en RANCHO: si lo registra, con qué retraso y con qué error. No habla
 * con nadie: produce un plan de comandos que el cliente HTTP manda después.
 *
 * Reglas del rancho que respeta:
 *
 * - Un peso leído en la báscula de la manga es `measured`; uno que el dueño
 *   teclea de un mensaje es `declared`. Una foto no cambia la calidad.
 * - Un renglón olvidado es un hueco («esperado y no pesado»), no una baja.
 * - Los hechos se mandan en el orden de la verdad: un animal no se pesa antes
 *   de estar dado de alta ni se vende antes de pesarse.
 *
 * Los comandos viajan en orden de la verdad aunque su fecha quede atrasada: la
 * app guarda la fecha del hecho, no la del tecleo. Así un retraso no rompe la
 * dependencia alta → pesaje → salida.
 */

export type TipoDeComando = 'alta' | 'marca' | 'nacimiento' | 'pesaje' | 'salida'

export type ComandoCaptura =
  | {
      readonly tipo: 'alta'
      readonly origenDia: string
      readonly dia: string
      readonly orden: number
      readonly cuerpo: RegistrarAnimal
    }
  | {
      readonly tipo: 'marca'
      readonly origenDia: string
      readonly dia: string
      readonly orden: number
      readonly animalId: string
      readonly cuerpo: AgregarMarca
    }
  | {
      readonly tipo: 'nacimiento'
      readonly origenDia: string
      readonly dia: string
      readonly orden: number
      readonly cuerpo: RegistrarNacimiento
    }
  | {
      readonly tipo: 'pesaje'
      readonly origenDia: string
      readonly dia: string
      readonly orden: number
      readonly cuerpo: RegistrarSesion
    }
  | {
      readonly tipo: 'salida'
      readonly origenDia: string
      readonly dia: string
      readonly orden: number
      readonly animalId: string
      readonly cuerpo: RegistrarSalida
    }

export type EventoOmitido = {
  readonly tipo: TipoEvento
  readonly dia: string
  readonly motivo: string
}

export type EventoFueraDeAlcance = {
  readonly tipo: TipoEvento
  readonly dia: string
  readonly motivo: string
}

export type ResumenDeCaptura = {
  readonly comandos: number
  readonly porTipo: Readonly<Record<TipoDeComando, number>>
  readonly sesiones: number
  readonly filasPesadas: number
  readonly huecos: number
  readonly porCalidad: Readonly<Record<'measured' | 'declared' | 'observed', number>>
  readonly pesajesVerdad: number
  readonly pesajesSinAlta: number
  readonly omitidos: number
  readonly fueraDeAlcance: number
  readonly datosSinDestino: {
    readonly comprasConPrecio: number
    readonly ventasConKilosYPrecio: number
  }
}

export type PlanDeCaptura = {
  readonly escenario: {
    readonly id: string
    readonly semilla: number
    readonly dias: number
  }
  readonly configuracion: CapturaManual
  readonly supuestos: readonly string[]
  readonly comandos: readonly ComandoCaptura[]
  readonly omitidos: readonly EventoOmitido[]
  readonly fueraDeAlcance: readonly EventoFueraDeAlcance[]
  readonly resumen: ResumenDeCaptura
  readonly traza: TrazaDeCaptura
}

/**
 * Lo que la persona hizo, en el lenguaje de la verdad (R-50).
 *
 * RANCHO no puede saber cuántas veces alguien tecleó ni de dónde salió un
 * peso, así que el árbitro recibe esta traza del emulador: qué se mandó, en
 * qué día se tecleó, con qué id quedó cada animal y, para cada peso, si salió
 * de la báscula o de un mensaje. Es una declaración del laboratorio, no un
 * hecho del rancho, y el reporte la marca como supuesto.
 */

/** Un alta, marca, nacimiento o salida que la persona sí registró. */
export type HechoTrazado = {
  readonly tipo: Exclude<TipoDeComando, 'pesaje'>
  /** El animal en la verdad. */
  readonly animalId: string
  /** El día en que pasó el hecho según la verdad. */
  readonly diaDelHecho: string
  /** El día en que la persona lo tecleó; puede ser posterior al del hecho. */
  readonly diaDelTecleo: string
}

/** Un renglón de peso tecleado en una sesión. */
export type PesoTrazado = {
  /** El animal al que la persona quiso pesarle, en la verdad. */
  readonly animalId: string
  /** El día en que pasó el pesaje según la verdad. */
  readonly diaDeLaVerdad: string
  readonly diaDelTecleo: string
  /** De dónde salió el número: de la báscula de la manga o de un mensaje. */
  readonly canal: 'bascula' | 'mensaje'
  readonly kilos: string
}

/** Un renglón que se mandó como «no se pesó». No es un peso. */
export type HuecoTrazado = {
  readonly animalId: string
  readonly diaDeLaVerdad: string
}

export type TrazaDeCaptura = {
  /**
   * Toques de la persona: uno por cada comando y uno más por cada renglón
   * tecleado dentro de una sesión de pesaje, sea pesada o hueco.
   */
  readonly toquesHumanos: number
  /** El id con que quedó cada animal en RANCHO, por id en la verdad. */
  readonly identidad: Readonly<Record<string, string>>
  readonly hechos: readonly HechoTrazado[]
  readonly pesos: readonly PesoTrazado[]
  readonly huecos: readonly HuecoTrazado[]
}

/** Mezcla fija para no compartir la corriente de azar con el motor de vida. */
function semillaDeCaptura(semilla: number): number {
  return Math.imul(semilla ^ 0x9e37_79b9, 0x85eb_ca6b) >>> 0
}

export function planearCapturaManual(
  escenario: Escenario,
  eventos: readonly Evento[],
): PlanDeCaptura {
  const { config, supuestos } = resolverCaptura(escenario.captura)
  const azar = crearAzar(semillaDeCaptura(escenario.semilla))
  const comandos: ComandoCaptura[] = []
  const omitidos: EventoOmitido[] = []
  const fueraDeAlcance: EventoFueraDeAlcance[] = []
  const hechos: HechoTrazado[] = []
  const pesos: PesoTrazado[] = []
  const huecos: HuecoTrazado[] = []
  const identidad: Record<string, string> = {}
  let toquesHumanos = 0
  const registrados = new Set<string>()
  const activos = new Set<string>()
  // Dos sesiones del mismo día (un evento intercalado puede partir el grupo)
  // necesitan ids distintos o RANCHO responde `409 sesion_ya_existe`.
  const sesionesPorDia = new Map<string, number>()
  let orden = 0
  let pesajesVerdad = 0
  let pesajesSinAlta = 0
  let comprasConPrecio = 0
  let ventasConKilosYPrecio = 0

  const idAnimal = (id: string): string =>
    uuidDe('animal', escenario.id, String(escenario.semilla), id)
  const idMarca = (animalId: string, valor: string): string =>
    uuidDe('marca', escenario.id, String(escenario.semilla), animalId, valor)
  const idFiliacion = (criaId: string): string =>
    uuidDe('filiacion', escenario.id, String(escenario.semilla), criaId)
  const idSesion = (dia: string, numero: number): string =>
    uuidDe('sesion', escenario.id, String(escenario.semilla), dia, String(numero))
  const idFila = (dia: string, animalId: string): string =>
    uuidDe('fila', escenario.id, String(escenario.semilla), dia, animalId)

  const nuevo = (tipo: TipoDeComando): { readonly orden: number; readonly commandId: string } => {
    const actual = orden
    orden += 1
    return {
      orden: actual,
      commandId: uuidDe('comando', escenario.id, String(escenario.semilla), tipo, String(actual)),
    }
  }

  const retraso = (): number => azar.entero(0, config.retrasoMaximoDias)
  const olvida = (): boolean => azar.siguiente() < config.tasaOlvido
  const olvidaPesaje = (): boolean => azar.siguiente() < config.tasaOlvidoPesaje

  const altaDe = (animal: AnimalEnVerdad, commandId: string): RegistrarAnimal => ({
    commandId,
    id: idAnimal(animal.id),
    sexo: animal.sexo === 'macho' ? 'male' : 'female',
    categoria: categoriaDe(animal.categoria),
    // La verdad del simulador no modela tenencia ni participación económica:
    // se dejan desconocidas, que es un valor válido y no una invención.
  })

  const marcaDe = (
    animal: AnimalEnVerdad,
    commandId: string,
    desde: string,
  ): AgregarMarca => ({
    commandId,
    marcaId: idMarca(animal.id, animal.arete ?? ''),
    tipo: 'siniiga',
    valor: animal.arete ?? '',
    desde,
  })

  const registrarAlta = (animal: AnimalEnVerdad, dia: string, atraso: number): void => {
    const { orden: numero, commandId } = nuevo('alta')
    const diaDeCaptura = sumarDias(dia, atraso)
    identidad[animal.id] = idAnimal(animal.id)
    toquesHumanos += 1
    hechos.push({
      tipo: 'alta',
      animalId: animal.id,
      diaDelHecho: dia,
      diaDelTecleo: diaDeCaptura,
    })
    comandos.push({
      tipo: 'alta',
      origenDia: dia,
      dia: diaDeCaptura,
      orden: numero,
      cuerpo: altaDe(animal, commandId),
    })
    if (animal.arete !== null) {
      const marca = nuevo('marca')
      toquesHumanos += 1
      hechos.push({
        tipo: 'marca',
        animalId: animal.id,
        diaDelHecho: dia,
        diaDelTecleo: diaDeCaptura,
      })
      comandos.push({
        tipo: 'marca',
        origenDia: dia,
        dia: diaDeCaptura,
        orden: marca.orden,
        animalId: idAnimal(animal.id),
        // El hecho —desde cuándo trae el arete— es el día del alta en la
        // verdad; el retraso solo mueve el día en que se tecleó.
        cuerpo: marcaDe(animal, marca.commandId, dia),
      })
    }
  }

  const procesarAlta = (evento: EventoAlta): void => {
    const omitido = olvida()
    const atraso = retraso()
    if (omitido) {
      omitidos.push({ tipo: evento.tipo, dia: evento.dia, motivo: 'olvido' })
    } else {
      registrados.add(evento.animal.id)
      registrarAlta(evento.animal, evento.dia, atraso)
    }
    activos.add(evento.animal.id)
  }

  const procesarCompra = (evento: EventoCompra): void => {
    comprasConPrecio += 1
    for (const animal of evento.animales) {
      const omitido = olvida()
      const atraso = retraso()
      if (omitido) {
        omitidos.push({ tipo: evento.tipo, dia: evento.dia, motivo: 'olvido' })
      } else {
        registrados.add(animal.id)
        registrarAlta(animal, evento.dia, atraso)
      }
      activos.add(animal.id)
    }
  }

  const procesarParto = (evento: EventoParto): void => {
    const madreRegistrada = registrados.has(evento.madreId)
    const omitido = olvida() || !madreRegistrada
    const atraso = retraso()
    if (omitido) {
      omitidos.push({
        tipo: evento.tipo,
        dia: evento.dia,
        motivo: madreRegistrada ? 'olvido' : 'la madre no está registrada en RANCHO',
      })
    } else {
      registrados.add(evento.cria.id)
      const { orden: numero, commandId } = nuevo('nacimiento')
      const diaDeCaptura = sumarDias(evento.dia, atraso)
      identidad[evento.cria.id] = idAnimal(evento.cria.id)
      toquesHumanos += 1
      hechos.push({
        tipo: 'nacimiento',
        animalId: evento.cria.id,
        diaDelHecho: evento.dia,
        diaDelTecleo: diaDeCaptura,
      })
      comandos.push({
        tipo: 'nacimiento',
        origenDia: evento.dia,
        dia: diaDeCaptura,
        orden: numero,
        cuerpo: nacimientoDe(evento, commandId, idAnimal(evento.madreId), idAnimal(evento.cria.id), idFiliacion(evento.cria.id), idMarca),
      })
    }
    activos.add(evento.cria.id)
  }

  const procesarArete = (evento: EventoArete): void => {
    const registrado = registrados.has(evento.animalId)
    const omitido = olvida() || !registrado
    const atraso = retraso()
    if (omitido) {
      omitidos.push({
        tipo: evento.tipo,
        dia: evento.dia,
        motivo: registrado ? 'olvido' : 'el animal no está registrado en RANCHO',
      })
      return
    }
    const { orden: numero, commandId } = nuevo('marca')
    const diaDeCaptura = sumarDias(evento.dia, atraso)
    toquesHumanos += 1
    hechos.push({
      tipo: 'marca',
      animalId: evento.animalId,
      diaDelHecho: evento.dia,
      diaDelTecleo: diaDeCaptura,
    })
    comandos.push({
      tipo: 'marca',
      origenDia: evento.dia,
      dia: diaDeCaptura,
      orden: numero,
      animalId: idAnimal(evento.animalId),
      cuerpo: {
        commandId,
        marcaId: idMarca(evento.animalId, evento.arete),
        tipo: 'siniiga',
        valor: evento.arete,
        desde: evento.dia,
      },
    })
  }

  const procesarSalida = (evento: EventoVenta | EventoMuerte): void => {
    const registrado = registrados.has(evento.animalId)
    const omitido = olvida() || !registrado
    const atraso = retraso()
    activos.delete(evento.animalId)
    if (evento.tipo === 'venta') {
      ventasConKilosYPrecio += 1
    }
    if (omitido) {
      omitidos.push({
        tipo: evento.tipo,
        dia: evento.dia,
        motivo: registrado ? 'olvido' : 'el animal no está registrado en RANCHO',
      })
      return
    }
    const { orden: numero, commandId } = nuevo('salida')
    const diaDeCaptura = sumarDias(evento.dia, atraso)
    toquesHumanos += 1
    hechos.push({
      tipo: 'salida',
      animalId: evento.animalId,
      diaDelHecho: evento.dia,
      diaDelTecleo: diaDeCaptura,
    })
    comandos.push({
      tipo: 'salida',
      origenDia: evento.dia,
      dia: diaDeCaptura,
      orden: numero,
      animalId: idAnimal(evento.animalId),
      // La fecha del hecho es la de la verdad; el retraso es cuándo se tecleó.
      cuerpo: salidaDe(evento, commandId, evento.dia),
    })
  }

  const procesarFaltante = (evento: EventoFaltante): void => {
    // La verdad dice que el animal no se encontró en el conteo, no que el
    // rancho lo haya dado de baja. `confirmed_missing` es una decisión del
    // dueño y no se inventa aquí.
    activos.delete(evento.animalId)
    fueraDeAlcance.push({
      tipo: evento.tipo,
      dia: evento.dia,
      motivo: 'un faltante no confirmado no es una baja; RANCHO no tiene un hecho de faltante',
    })
  }

  const procesarEvento = (evento: Exclude<Evento, EventoPesaje>): void => {
    switch (evento.tipo) {
      case 'alta':
        procesarAlta(evento)
        return
      case 'compra':
        procesarCompra(evento)
        return
      case 'parto':
        procesarParto(evento)
        return
      case 'arete':
        procesarArete(evento)
        return
      case 'venta':
      case 'muerte':
        procesarSalida(evento)
        return
      case 'faltante':
        procesarFaltante(evento)
        return
      case 'destete':
      case 'movimiento':
        fueraDeAlcance.push({
          tipo: evento.tipo,
          dia: evento.dia,
          motivo: 'el cliente de esta tarea no lo manda',
        })
        return
      default:
        return
    }
  }

  const procesarSesion = (dia: string, grupo: readonly EventoPesaje[]): void => {
    const atraso = retraso()
    const errorFecha = azar.siguiente() < config.tasaErrorFecha
    const desplazamiento = errorFecha
      ? (azar.siguiente() < 0.5 ? -1 : 1) * azar.entero(1, 2)
      : 0
    // El hecho pasó el día de la verdad (con el error de fecha, si lo hubo).
    // El retraso de captura vive solo en `dia`, que es cuándo se tecleó.
    const fecha = sumarDias(dia, desplazamiento)
    const numeroDeSesion = (sesionesPorDia.get(dia) ?? 0) + 1
    sesionesPorDia.set(dia, numeroDeSesion)
    const filas: RegistrarSesion['filas'] = []
    const enSesion = new Set(grupo.map((pesaje) => pesaje.animalId))
    const usados = new Set<string>()

    for (const pesaje of grupo) {
      pesajesVerdad += 1
      if (!registrados.has(pesaje.animalId)) {
        pesajesSinAlta += 1
        continue
      }

      // Cada renglón tecleado es un toque, sea un peso o un «no se pesó».
      toquesHumanos += 1

      if (olvidaPesaje()) {
        huecos.push({ animalId: pesaje.animalId, diaDeLaVerdad: dia })
        filas.push({
          id: idFila(dia, pesaje.animalId),
          animalId: idAnimal(pesaje.animalId),
          resultado: 'hueco',
        })
        continue
      }

      const calidad = azar.siguiente() < config.pesoPorMensaje ? 'declared' : 'measured'
      const errorArete = azar.siguiente() < config.tasaErrorArete
      const errorPeso = !errorArete && azar.siguiente() < config.tasaErrorPeso

      let objetivo = pesaje.animalId
      if (errorArete) {
        const candidatos = [...activos].filter(
          (id) => registrados.has(id) && !enSesion.has(id) && !usados.has(id),
        )
        if (candidatos.length > 0) {
          objetivo = azar.elegir(candidatos)
        }
      }
      usados.add(objetivo)

      const kilos = errorPeso ? conErrorDeDedo(pesaje.kilos, azar) : pesaje.kilos
      pesos.push({
        animalId: pesaje.animalId,
        diaDeLaVerdad: dia,
        diaDelTecleo: sumarDias(dia, atraso),
        canal: calidad === 'declared' ? 'mensaje' : 'bascula',
        kilos,
      })
      filas.push({
        id: idFila(dia, pesaje.animalId),
        animalId: idAnimal(objetivo),
        resultado: 'pesado',
        kilos,
        calidad,
      })
    }

    if (filas.length === 0) {
      return
    }

    const { orden: numero, commandId } = nuevo('pesaje')
    toquesHumanos += 1
    comandos.push({
      tipo: 'pesaje',
      origenDia: dia,
      dia: sumarDias(dia, atraso),
      orden: numero,
      cuerpo: { commandId, id: idSesion(dia, numeroDeSesion), fecha, filas },
    })
  }

  let indice = 0
  while (indice < eventos.length) {
    const evento = eventos[indice]
    if (evento === undefined) {
      break
    }

    if (evento.tipo === 'pesaje') {
      const dia = evento.dia
      const grupo: EventoPesaje[] = []
      while (indice < eventos.length) {
        const siguiente = eventos[indice]
        if (siguiente === undefined || siguiente.tipo !== 'pesaje' || siguiente.dia !== dia) {
          break
        }
        grupo.push(siguiente)
        indice += 1
      }
      procesarSesion(dia, grupo)
      continue
    }

    procesarEvento(evento)
    indice += 1
  }

  const resumen = resumir(comandos, {
    pesajesVerdad,
    pesajesSinAlta,
    omitidos: omitidos.length,
    fueraDeAlcance: fueraDeAlcance.length,
    comprasConPrecio,
    ventasConKilosYPrecio,
  })

  // La verdad del simulador conoce a la madre, pero no dice si alguien vio el
  // parto. Se declara el supuesto en vez de esconderlo: la captura lo anota
  // como observado porque quien registra el parto vio a la cría con su madre.
  const supuestosDelPlan = [...supuestos]
  if (resumen.porTipo.nacimiento > 0) {
    supuestosDelPlan.push(
      'la madre de un parto capturado se registra como observada; el emulador supone que quien anota el parto vio a la cría con su madre',
    )
  }

  return {
    escenario: { id: escenario.id, semilla: escenario.semilla, dias: escenario.dias },
    configuracion: config,
    supuestos: supuestosDelPlan,
    comandos,
    omitidos,
    fueraDeAlcance,
    resumen,
    traza: {
      toquesHumanos,
      identidad,
      hechos,
      pesos,
      huecos,
    },
  }
}

function categoriaDe(categoria: string): 'calf' | 'cow' | 'bull' | 'unknown' {
  switch (categoria) {
    case 'becerro':
      return 'calf'
    case 'vaca':
      return 'cow'
    case 'toro':
      return 'bull'
    default:
      return 'unknown'
  }
}

function nacimientoDe(
  evento: EventoParto,
  commandId: string,
  madreId: string,
  criaId: string,
  filiacionId: string,
  idMarca: (animalId: string, valor: string) => string,
): RegistrarNacimiento {
  const cria = evento.cria
  return {
    commandId,
    id: criaId,
    filiacionId,
    sexo: cria.sexo === 'macho' ? 'male' : 'female',
    ...(cria.arete !== null
      ? {
          marca: {
            marcaId: idMarca(cria.id, cria.arete),
            tipo: 'siniiga' as const,
            valor: cria.arete,
          },
        }
      : {}),
    fechaNacimiento: cria.fechaNacimiento,
    precisionFecha: cria.fechaNacimiento === null ? null : 'exact',
    madre: { certeza: 'observed', animalId: madreId, motivo: null },
    padre: { certeza: 'unknown', animalId: null, motivo: null, externo: null },
  }
}

function salidaDe(
  evento: EventoVenta | EventoMuerte,
  commandId: string,
  fecha: string,
): RegistrarSalida {
  const motivo = evento.tipo === 'venta' ? 'sale' : 'death'

  return {
    commandId,
    // La ficha nace en la versión 1 y este cliente no corrige la ficha, así
    // que la salida se registra contra esa versión.
    version: 1,
    motivo,
    fecha,
    ...(evento.tipo === 'muerte' && evento.causa !== null && evento.causa.trim() !== ''
      ? { causaDeMuerte: { texto: evento.causa } }
      : {}),
  }
}

/**
 * Un error de dedo: cambia dos dígitos vecinos del entero o mete un dígito.
 * El resultado sigue siendo un peso válido de tres decimales y distinto del
 * original.
 */
function conErrorDeDedo(kilos: string, azar: GeneradorAzar): string {
  const [enteros = '0', decimales = '000'] = kilos.split('.')
  const opciones: string[] = []
  for (let i = 0; i + 1 < enteros.length; i += 1) {
    if (enteros[i] !== enteros[i + 1]) {
      opciones.push(
        `${enteros.slice(0, i)}${enteros[i + 1]}${enteros[i]}${enteros.slice(i + 2)}`,
      )
    }
  }
  const cambiado = opciones.length > 0 ? azar.elegir(opciones) : `1${enteros}`
  return `${cambiado}.${decimales.padEnd(3, '0').slice(0, 3)}`
}

function resumir(
  comandos: readonly ComandoCaptura[],
  extra: {
    readonly pesajesVerdad: number
    readonly pesajesSinAlta: number
    readonly omitidos: number
    readonly fueraDeAlcance: number
    readonly comprasConPrecio: number
    readonly ventasConKilosYPrecio: number
  },
): ResumenDeCaptura {
  const porTipo: Record<TipoDeComando, number> = {
    alta: 0,
    marca: 0,
    nacimiento: 0,
    pesaje: 0,
    salida: 0,
  }
  const porCalidad: Record<'measured' | 'declared' | 'observed', number> = {
    measured: 0,
    declared: 0,
    observed: 0,
  }
  let sesiones = 0
  let filasPesadas = 0
  let huecos = 0

  for (const comando of comandos) {
    porTipo[comando.tipo] += 1
    if (comando.tipo !== 'pesaje') {
      continue
    }
    sesiones += 1
    for (const fila of comando.cuerpo.filas) {
      if (fila.resultado === 'hueco') {
        huecos += 1
        continue
      }
      filasPesadas += 1
      porCalidad[fila.calidad] += 1
    }
  }

  return {
    comandos: comandos.length,
    porTipo,
    sesiones,
    filasPesadas,
    huecos,
    porCalidad,
    pesajesVerdad: extra.pesajesVerdad,
    pesajesSinAlta: extra.pesajesSinAlta,
    omitidos: extra.omitidos,
    fueraDeAlcance: extra.fueraDeAlcance,
    datosSinDestino: {
      comprasConPrecio: extra.comprasConPrecio,
      ventasConKilosYPrecio: extra.ventasConKilosYPrecio,
    },
  }
}
