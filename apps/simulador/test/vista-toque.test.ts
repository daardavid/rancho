import { PerspectiveCamera, Raycaster, Vector2 } from 'three'
import { describe, expect, it } from 'vitest'

import { validarEscenario } from '../src/escenario/esquema'
import { construirEscena } from '../src/vista/escena3d'
import type { VacaDibujada } from '../src/vista/escena-plan'
import { construirMundo } from '../src/vista/mundo'
import { esToque, type PuntoDeToque } from '../src/vista/toque'

/**
 * Pruebas del toque de la vista 3D (R-65).
 *
 * Un toque elige la vaca bajo el cursor; un arrastre gira la cámara y no elige
 * nada. El raycaster se prueba contra la malla instanciada de verdad, porque
 * una esfera de corte vieja hacía que el toque no encontrara a las vacas que se
 * habían movido de potrero.
 */

function punto(x: number, y: number, tiempo: number): PuntoDeToque {
  return { x, y, tiempo }
}

describe('toque contra arrastre', () => {
  it('un clic sin arrastre elige la vaca', () => {
    expect(esToque(punto(100, 100, 1_000), punto(100, 100, 1_180))).toBe(true)
  })

  it('un pequeño temblor del dedo sigue siendo un toque', () => {
    expect(esToque(punto(100, 100, 1_000), punto(104, 103, 1_250))).toBe(true)
  })

  it('un arrastre no elige: la cámara gira', () => {
    expect(esToque(punto(100, 100, 1_000), punto(140, 100, 1_200))).toBe(false)
  })

  it('una presión larga no elige', () => {
    expect(esToque(punto(100, 100, 1_000), punto(100, 100, 2_000))).toBe(false)
  })

  it('un tiempo al revés no se toma como toque', () => {
    expect(esToque(punto(100, 100, 1_000), punto(100, 100, 900))).toBe(false)
  })

  it('respeta un umbral propio', () => {
    const umbral = { distanciaMaximaPx: 2, duracionMaximaMs: 100 }
    expect(esToque(punto(0, 0, 0), punto(3, 0, 50), umbral)).toBe(false)
    expect(esToque(punto(0, 0, 0), punto(1, 0, 50), umbral)).toBe(true)
  })
})

function vaca(x: number, z: number, id = 'animal-000001'): VacaDibujada {
  return {
    id,
    indice: 0,
    potrero: 'P1',
    x,
    z,
    giro: 0,
    talla: 0.5,
    enManga: false,
    kilos: '200.000',
    opacidad: 1,
  }
}

function escenaDePrueba() {
  const escenario = validarEscenario({
    id: 'toque-prueba',
    tipoRancho: 'engorda-pastoreo',
    cabezas: 4,
    hectareas: 120,
    potreros: 4,
    conectividad: 'sin-internet',
    equipos: [],
    dias: 30,
    semilla: 5,
    fechaInicio: '2026-03-01',
  })
  return construirEscena(construirMundo(escenario))
}

function animalBajoElCursor(
  escena: ReturnType<typeof escenaDePrueba>,
  x: number,
  z: number,
): string | null {
  escena.escena.updateMatrixWorld(true)
  const camara = new PerspectiveCamera(48, 1, 0.5, 5_000)
  camara.position.set(x, 60, z + 20)
  /**
   * El rayo va al centro del cuerpo, no a las pezuñas: la vaca de respaldo es
   * un barril a la altura del lomo y un rayo que pasa por el piso la roza.
   */
  camara.lookAt(x, escena.mundo.tamanoVaca * 0.9, z)
  camara.updateMatrixWorld(true)
  const raycaster = new Raycaster()
  raycaster.setFromCamera(new Vector2(0, 0), camara)
  /** El hato tiene una malla por familia y región: se lanza contra todas. */
  const impactos = raycaster.intersectObjects([...escena.mallasVacas], false)
  const impacto = impactos[0]
  if (impacto === undefined || impacto.instanceId === undefined) {
    return null
  }
  return escena.animalEnImpacto(impacto.object, impacto.instanceId)
}

function vacaSeleccionadaPorGesto(
  escena: ReturnType<typeof escenaDePrueba>,
  x: number,
  z: number,
  inicio: PuntoDeToque,
  fin: PuntoDeToque,
): string | null {
  // Este es el camino de la vista: al soltar, si el gesto fue un toque, se
  // lanza el rayo y se elige la vaca bajo el cursor.
  return esToque(inicio, fin) ? animalBajoElCursor(escena, x, z) : null
}

describe('el gesto elige la vaca bajo el cursor', () => {
  it('un clic sin arrastre selecciona la vaca y un arrastre no', () => {
    const escena = escenaDePrueba()
    escena.actualizarVacas([vaca(0, 0)])

    expect(
      vacaSeleccionadaPorGesto(
        escena,
        0,
        0,
        punto(100, 100, 1_000),
        punto(100, 100, 1_150),
      ),
    ).toBe('animal-000001')

    expect(
      vacaSeleccionadaPorGesto(
        escena,
        0,
        0,
        punto(100, 100, 1_000),
        punto(180, 100, 1_150),
      ),
    ).toBeNull()
  })
})

describe('raycaster contra la malla instanciada', () => {
  it('encuentra la vaca en su posición del cuadro', () => {
    const escena = escenaDePrueba()
    escena.actualizarVacas([vaca(0, 0)])
    expect(animalBajoElCursor(escena, 0, 0)).toBe('animal-000001')
  })

  it('sigue encontrando la vaca después de que cambió de potrero', () => {
    const escena = escenaDePrueba()
    escena.actualizarVacas([vaca(0, 0)])
    expect(animalBajoElCursor(escena, 0, 0)).toBe('animal-000001')

    escena.actualizarVacas([vaca(40, 20)])
    expect(animalBajoElCursor(escena, 0, 0)).toBeNull()
    expect(animalBajoElCursor(escena, 40, 20)).toBe('animal-000001')
  })
})
