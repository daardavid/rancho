import { describe, expect, it } from 'vitest'

import type { Evento } from '../src/motor/tipos'
import { validarEscenario, type Escenario } from '../src/escenario/esquema'
import { construirCorrida, type Corrida } from '../src/vista/corrida'
import { construirJornada, vacasEnBascula, type Jornada } from '../src/vista/jornada'
import { construirTrazaDelCable } from '../src/vista/panel-del-cable'
import {
  ESTILOS_EN_EL_PANEL,
  ejemploDelEstilo,
  motivoDelDescarteEnPalabras,
  nombreDelEstilo,
  pintarPanelDelCable,
} from '../src/vista/panel-del-cable-texto'

/**
 * Lo que el panel del cable dice en pantalla (R-70).
 *
 * `panel-del-cable.ts` decide los bytes y las lecturas; aquí se prueba lo que
 * David lee: los renglones de la consola, la tabla de lecturas, los descartes en
 * lenguaje del rancho y la comparación entre el cable y la cámara. Todo es texto,
 * así que no hace falta navegador.
 */

const KILOS = ['340.000', '347.137', '354.274']

function corridaDePrueba(): Corrida {
  const eventos: Evento[] = []
  for (let i = 0; i < KILOS.length; i += 1) {
    eventos.push({
      tipo: 'alta',
      dia: '2026-04-01',
      motivo: 'inicial',
      animal: {
        id: `animal-${String(i + 1).padStart(6, '0')}`,
        arete: String(3000 + i),
        chip: false,
        sexo: 'hembra',
        categoria: 'vaca',
        fechaNacimiento: '2021-03-01',
        kilos: '300.000',
        potrero: 'P1',
        madreId: null,
        raza: 'cruzas',
      },
    })
  }
  for (let i = 0; i < KILOS.length; i += 1) {
    eventos.push({
      tipo: 'pesaje',
      dia: '2026-04-03',
      animalId: `animal-${String(i + 1).padStart(6, '0')}`,
      arete: String(3000 + i),
      kilos: KILOS[i] ?? '0.000',
      calidad: 'measured',
      potrero: 'P1',
    })
  }
  return construirCorrida(escenarioDePrueba(), eventos)
}

function escenarioDePrueba(): Escenario {
  return validarEscenario({
    id: 'panel-texto-prueba',
    descripcion: 'Rancho sintético de prueba para el texto del panel.',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 3,
    hectareas: 120,
    potreros: 4,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 10,
    semilla: 9,
    fechaInicio: '2026-04-01',
  })
}

function jornadaDePrueba(): Jornada {
  return construirJornada(corridaDePrueba(), 2)
}

describe('el panel del cable escribe en lenguaje del rancho', () => {
  it('cada estilo del selector tiene su nombre y su trama de ejemplo', () => {
    expect(ESTILOS_EN_EL_PANEL.map((entrada) => entrada.estilo)).toEqual([
      'flujo-continuo',
      'pregunta-respuesta',
      'paquete-con-estable',
    ])
    for (const entrada of ESTILOS_EN_EL_PANEL) {
      expect(entrada.nombre.length).toBeGreaterThan(0)
      expect(nombreDelEstilo(entrada.estilo)).toBe(entrada.nombre)
    }

    /** El ejemplo sale de la misma función que arma las tramas de verdad. */
    expect(ejemploDelEstilo('flujo-continuo')).toBe('Q,352.5,kg')
    expect(ejemploDelEstilo('pregunta-respuesta')).toBe('=352.5kg')
    expect(ejemploDelEstilo('paquete-con-estable')).toBe('#W;N;352.5;kg;Q')
  })

  it('el motivo de un descarte se dice en palabras, sin códigos', () => {
    expect(motivoDelDescarteEnPalabras('inestable')).toBe('el animal todavía se movía')
    expect(motivoDelDescarteEnPalabras('mensaje-vacio')).toBe('llegó un mensaje vacío')
    /** Un motivo que no se conoce se dice tal cual; no se inventa una frase. */
    expect(motivoDelDescarteEnPalabras('otro-motivo')).toBe('otro-motivo')
  })
})

describe('antes de la primera trama el panel lo dice', () => {
  it('sin tramas no hay renglones y hay un aviso', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')
    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.inicioMs,
      vaca: null,
      camara: null,
    })

    expect(pintado.lineas).toHaveLength(0)
    expect(pintado.lecturas).toHaveLength(0)
    expect(pintado.aviso).not.toBeNull()
    expect(pintado.aviso).toContain('todavía no llega a la primera trama')
  })

  it('un día sin pesajes lo dice en vez de mostrar una consola vacía', () => {
    const corrida = corridaDePrueba()
    /** Un día sin pesajes en la verdad: la jornada queda vacía. */
    const jornada = construirJornada(corrida, 4)
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')

    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.finMs,
      vaca: null,
      camara: null,
    })
    expect(pintado.lineas).toHaveLength(0)
    expect(pintado.aviso).toContain('no hay bytes que mostrar')
  })
})

describe('el panel muestra el cable desplazándose con el reloj', () => {
  it('al final del día están todas las lecturas, con su arete y su calidad', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'paquete-con-estable')
    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.finMs,
      vaca: null,
      camara: null,
    })

    /** Solo las últimas caben en la tabla, y son las últimas de verdad. */
    expect(pintado.lecturas.length).toBeGreaterThan(0)
    expect(pintado.lecturas.length).toBeLessThanOrEqual(10)
    for (const lectura of pintado.lecturas) {
      expect(lectura.calidad).toBe('medido')
      expect(lectura.kilos).toMatch(/^\d+\.\d{3}$/)
      expect(lectura.arete).toMatch(/^30\d\d$/)
      expect(lectura.tipoDePeso).toBe('neto')
    }

    /** Los kilos que se ven son los de la verdad, en orden. */
    expect(pintado.lecturas.map((lectura) => lectura.kilos)).toEqual(KILOS)
  })

  it('la consola guarda los bytes en texto y en hexadecimal, con su reloj', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')
    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.finMs,
      vaca: null,
      camara: null,
    })

    expect(pintado.lineas.length).toBeGreaterThan(0)
    for (const linea of pintado.lineas) {
      expect(linea.reloj).toMatch(/^\d{2}:\d{2}\.\d$/)
      expect(linea.texto).toContain('\\r\\n')
      expect(linea.hex).toMatch(/^[0-9A-F]{2}( [0-9A-F]{2})*$/)
      /** El hexadecimal es el de los mismos bytes que el texto. */
      const original = traza.lineas.find((candidata) => candidata.indice === linea.indice)
      expect(original).toBeDefined()
      expect(linea.hex.split(' ')).toHaveLength(original?.bytes.length ?? -1)
      expect(linea.texto).toBe(original?.texto)
    }
  })

  it('el progreso cuenta lo que ya pasó contra lo que trae el día', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')

    const alPrincipio = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.inicioMs + 500,
      vaca: null,
      camara: null,
    })
    const alFinal = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.finMs,
      vaca: null,
      camara: null,
    })

    expect(alPrincipio.progreso).toContain('tramas')
    expect(alFinal.progreso).not.toBe(alPrincipio.progreso)
    /** Al final ya pasó todo lo del día. */
    const total = traza.lineas.length
    expect(alFinal.progreso).toContain(`de ${total.toLocaleString('es-MX')} tramas`)
  })
})

describe('el cable contra la cámara, en el mismo panel', () => {
  it('los dos pesos se muestran cada uno con su calidad, y la nota dice si coinciden', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')

    /** Un instante en que el primer animal ya está sobre la plataforma. */
    const vaca = jornada.vacas[0]
    if (vaca?.subeEn == null || vaca.seAsientaEn == null) {
      throw new Error('La primera vaca tiene que subir y asentarse.')
    }
    const hastaMs = vaca.seAsientaEn + 1000
    expect(vacasEnBascula(jornada, hastaMs).map((otra) => otra.id)).toContain(vaca.id)

    const conLaMismaLectura = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs,
      vaca,
      camara: { texto: vaca.kilos, kilos: vaca.kilos },
    })

    expect(conLaMismaLectura.comparacion.cable?.calidad).toBe('measured')
    expect(conLaMismaLectura.comparacion.camara?.calidad).toBe('observed')
    expect(conLaMismaLectura.comparacion.nota).toContain('coinciden')
    expect(conLaMismaLectura.comparacion.verdadKilos).toBe(vaca.kilos)

    /** Una cámara que leyó otro número no se hace pasar por el del cable. */
    const conOtraLectura = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs,
      vaca,
      camara: { texto: '999.9', kilos: '999.900' },
    })
    expect(conOtraLectura.comparacion.nota).toContain('no coinciden')
    expect(conOtraLectura.comparacion.camara?.kilos).toBe('999.900')
    expect(conOtraLectura.comparacion.cable?.kilos).toBe(vaca.kilos)
  })

  it('si uno de los dos todavía no da peso, la nota dice cuál falta', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')
    const vaca = jornada.vacas[0]
    if (vaca?.subeEn == null) {
      throw new Error('La primera vaca tiene que subir a la plataforma.')
    }

    /** Justo cuando sube: el cable todavía no lo da por estable. */
    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: vaca.subeEn,
      vaca,
      camara: null,
    })

    expect(pintado.comparacion.cable).toBeNull()
    expect(pintado.comparacion.camara).toBeNull()
    expect(pintado.comparacion.nota.length).toBeGreaterThan(0)
  })

  it('entre dos lecturas del mismo animal se compara la que ya ocurrió, no ninguna', () => {
    /**
     * La falla «dos animales» da dos lecturas del mismo animal en instantes
     * distintos: primero su propio peso y luego la suma con el que se le subió.
     * En un instante intermedio la comparación tiene que enseñar la primera, la
     * que ya pasó, y no quedarse sin nada porque la última todavía no ocurrió.
     */
    const jornada = construirJornada(corridaDePrueba(), 2, { fallas: { dosAnimales: 1 } })
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')

    const sumado = jornada.vacas.find((vaca) => vaca.consumidoPor !== null)
    const anfitrion = jornada.vacas.find((vaca) => vaca.id === sumado?.consumidoPor)
    if (anfitrion === undefined) {
      throw new Error('La falla tiene que dejar un animal que se llevó la báscula.')
    }

    const lecturas = traza.lecturas.filter((lectura) => lectura.animalId === anfitrion.id)
    expect(lecturas).toHaveLength(2)
    const primera = lecturas[0]
    const segunda = lecturas[1]
    if (primera === undefined || segunda === undefined) {
      throw new Error('El animal tiene que tener dos lecturas.')
    }
    /** Son dos instantes distintos y dos pesos distintos. */
    expect(segunda.ocurridoEnMs).toBeGreaterThan(primera.ocurridoEnMs)
    expect(segunda.lectura.kilos).not.toBe(primera.lectura.kilos)

    const entreLasDos = primera.ocurridoEnMs + 1
    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: entreLasDos,
      vaca: anfitrion,
      camara: null,
    })

    expect(pintado.comparacion.cable?.kilos).toBe(primera.lectura.kilos)
    expect(pintado.comparacion.cable?.calidad).toBe('measured')

    /** Un instante antes de la primera tampoco se adelanta el peso. */
    const antesDeLaPrimera = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: primera.ocurridoEnMs - 1,
      vaca: anfitrion,
      camara: null,
    })
    expect(antesDeLaPrimera.comparacion.cable).toBeNull()
  })

  it('sin animal en la báscula la comparación no inventa un peso', () => {
    const jornada = jornadaDePrueba()
    const traza = construirTrazaDelCable(jornada, 'flujo-continuo')
    const pintado = pintarPanelDelCable({
      jornada,
      traza,
      hastaMs: jornada.inicioMs,
      vaca: null,
      camara: { texto: '340.0', kilos: '340.000' },
    })

    /** Sin animal no hay a quién comparar: ni el número de la cámara se usa. */
    expect(pintado.comparacion.animalId).toBeNull()
    expect(pintado.comparacion.cable).toBeNull()
    expect(pintado.comparacion.camara).toBeNull()
    expect(pintado.comparacion.nota).toContain('No hay animal en la báscula')
  })
})
