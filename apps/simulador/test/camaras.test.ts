import { describe, expect, it } from 'vitest'

import { Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three'

import type { CuadroDePantalla } from '@rancho/captura'

import { generarPantalla } from '../src/pantalla/generador'
import { emularSesion } from '../src/sesion/emulador'
import type { MundoDeJornada } from '../src/vista/jornada'
import {
  construirCamarasDeCampo,
  esquinasDelPlano,
  fraccionesDelPanel,
  imagenDelLodo,
} from '../src/vista/camaras-escena'
import {
  CAMARAS_DE_CAMPO,
  CUADROS_QUE_SE_GUARDAN,
  anotarCuadroEnLaVentana,
  calibrarLaCamaraDelCelular,
  especificacionDeCamara,
  estabilidadDeLaLectura,
  grisesDeRGBA,
  intervaloDeCuadroDeCamara,
  leerElCuadroDeLaCamara,
  ordenarEsquinasEnLaFoto,
  proyectarEnLaFoto,
  puntoEnElCuadrilatero,
  recortarCuadros,
  tocaCuadroDeCamara,
  tocaTomarCuadro,
  ventanaDeCuadrosVacia,
  type Matriz4,
} from '../src/vista/camaras'
import { dibujarArete } from '../src/vista/letras'
import { renderizarElPanel } from './camara-de-prueba'

/** La matriz de vista por proyección de una cámara, en el orden de `camaras.ts`. */
function vistaProyeccion(camara: PerspectiveCamera): Matriz4 {
  camara.updateMatrixWorld(true)
  return [
    ...new Matrix4().multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse).elements,
  ] as unknown as Matriz4
}

const ANCHO = 320
const ALTO = 135
const CENTRO = { x: 1, y: 1.35, z: 0 }
const ESQUINAS = esquinasDelPlano(CENTRO, 0.52, 0.52 * 0.42)
const FRACCION = fraccionesDelPanel(240, 101).digitos

/**
 * Una cámara como la del celular: a medio metro del panel, un poco de lado y del
 * lado de la cara que se lee. `porDetras` pone la cámara del otro lado del
 * panel, que es lo que daría una foto espejeada.
 */
function camaraDelCelular(porDetras = false): PerspectiveCamera {
  const camara = new PerspectiveCamera(30, ANCHO / ALTO, 0.05, 120)
  camara.position.set(CENTRO.x + 0.08, CENTRO.y + 0.03, CENTRO.z + (porDetras ? -0.5 : 0.5))
  camara.lookAt(new Vector3(CENTRO.x, CENTRO.y, CENTRO.z))
  return camara
}

/** La calibración del celular, con la cámara de frente al panel. */
function calibrar(camara = camaraDelCelular()) {
  return calibrarLaCamaraDelCelular({
    esquinasDelPanel: ESQUINAS,
    matrizVistaProyeccion: vistaProyeccion(camara),
    ancho: ANCHO,
    alto: ALTO,
    fraccionDeDigitos: FRACCION,
    estilo: 'led',
    unidad: 'kg',
  })
}

/**
 * La ruta completa, sin navegador: la foto del emulador de pantalla de R-57 se
 * dibuja en el panel, la cámara la ve, se pasa de RGBA a grises y entra al lector
 * de R-58 con la calibración proyectada. Es lo mismo que hace la vista.
 */
function leerPorLaCamara(texto: string, estilo: 'led' | 'lcd' = 'led', semilla = 5) {
  const calibracion = calibrarLaCamaraDelCelular({
    esquinasDelPanel: ESQUINAS,
    matrizVistaProyeccion: vistaProyeccion(camaraDelCelular()),
    ancho: ANCHO,
    alto: ALTO,
    fraccionDeDigitos: FRACCION,
    estilo,
    unidad: 'kg',
  })
  if (!calibracion.ok) {
    throw new Error(`la calibración del celular falló: ${calibracion.problemas.join(', ')}`)
  }
  const foto = generarPantalla({ texto, estilo, semilla, ancho: 240, alto: 101 })
  const rgba = renderizarElPanel(foto.imagen, ESQUINAS, vistaProyeccion(camaraDelCelular()), ANCHO, ALTO)
  const grises = grisesDeRGBA({ ancho: ANCHO, alto: ALTO, pixeles: rgba })
  return leerElCuadroDeLaCamara(grises, calibracion.calibracion, {
    ocurridoEn: '2026-05-01T16:00:00.000Z',
  })
}

describe('las tres cámaras de campo', () => {
  it('son el celular, la manga y el corral, cada una con su resolución y su ritmo', () => {
    expect(CAMARAS_DE_CAMPO.map((camara) => camara.nombre)).toEqual(['celular', 'manga', 'corral'])
    for (const camara of CAMARAS_DE_CAMPO) {
      expect(camara.ancho).toBeGreaterThan(0)
      expect(camara.alto).toBeGreaterThan(0)
      expect(camara.cuadrosPorSegundo).toBeGreaterThan(0)
      expect(intervaloDeCuadroDeCamara(camara)).toBeGreaterThan(0)
    }
  })

  it('cada una decide sus cuadros con su propio ritmo', () => {
    const celular = especificacionDeCamara('celular')
    const manga = especificacionDeCamara('manga')
    const cada = intervaloDeCuadroDeCamara(celular)
    expect(tocaTomarCuadro(null, 1000, cada)).toBe(true)
    expect(tocaTomarCuadro(1000, 1000 + cada / 2, cada)).toBe(false)
    expect(tocaTomarCuadro(1000, 1000 + cada, cada)).toBe(true)
    expect(tocaTomarCuadro(1000, Number.NaN, cada)).toBe(false)
    /** La manga dibuja más seguido que el celular. */
    expect(intervaloDeCuadroDeCamara(manga)).toBeLessThan(cada)
    expect(() => tocaTomarCuadro(null, 0, 0)).toThrow()
  })

  it('se arman sin WebGL y traen sus render targets', () => {
    const escena = new Scene()
    const mundo: MundoDeJornada = {
      corral: { x: -6, z: 0, ancho: 5, largo: 6 },
      callejon: { x: -2, z: 0, ancho: 4, largo: 1.2 },
      manga: { x: 3.7, z: 0, ancho: 7.4, largo: 1.5 },
      bascula: { x: 5.1, z: 0, ancho: 2.6, largo: 1.3 },
      indicador: { x: 5.1, z: 1.3 },
      salida: { x: 9, z: 0 },
      altoVaca: 1.45,
      lugaresDeEspera: 6,
    }
    const camaras = construirCamarasDeCampo(escena, { mundo })
    expect(camaras.celular.especificacion.nombre).toBe('celular')
    expect(camaras.manga.especificacion.nombre).toBe('manga')
    expect(camaras.corral.especificacion.nombre).toBe('corral')
    for (const camara of [camaras.celular, camaras.manga, camaras.corral]) {
      expect(camara.destino.width).toBe(camara.especificacion.ancho)
      expect(camara.destino.height).toBe(camara.especificacion.alto)
      expect(camara.matrizVistaProyeccion()).toHaveLength(16)
    }
    /** Solo el celular mira un panel: las otras dos no calibran nada. */
    expect(camaras.manga.esquinasDelPanel()).toBeNull()
    expect(camaras.corral.esquinasDelPanel()).toBeNull()
    expect(camaras.celular.esquinasDelPanel()).not.toBeNull()
    camaras.liberar()
  })

  it('la cámara del celular de la escena calibra su propio panel', () => {
    const escena = new Scene()
    const mundo: MundoDeJornada = {
      corral: { x: -6, z: 0, ancho: 5, largo: 6 },
      callejon: { x: -2, z: 0, ancho: 4, largo: 1.2 },
      manga: { x: 3.7, z: 0, ancho: 7.4, largo: 1.5 },
      bascula: { x: 5.1, z: 0, ancho: 2.6, largo: 1.3 },
      indicador: { x: 5.1, z: 1.3 },
      salida: { x: 9, z: 0 },
      altoVaca: 1.45,
      lugaresDeEspera: 6,
    }
    const camaras = construirCamarasDeCampo(escena, { mundo })
    const esquinas = camaras.celular.esquinasDelPanel()
    expect(esquinas).not.toBeNull()
    if (esquinas === null) {
      return
    }
    const resultado = calibrarLaCamaraDelCelular({
      esquinasDelPanel: esquinas,
      matrizVistaProyeccion: camaras.celular.matrizVistaProyeccion(),
      ancho: camaras.celular.especificacion.ancho,
      alto: camaras.celular.especificacion.alto,
      fraccionDeDigitos: FRACCION,
      estilo: 'led',
      unidad: 'kg',
    })
    expect(resultado.ok).toBe(true)
    camaras.liberar()
  })
})

describe('la calibración sale de proyectar las esquinas del indicador', () => {
  it('da las esquinas de la zona de los dígitos dentro del cuadro', () => {
    const resultado = calibrar()
    expect(resultado.ok).toBe(true)
    if (!resultado.ok) {
      return
    }
    expect(resultado.calibracion.digitos).toBe(6)
    expect(resultado.calibracion.estilo).toBe('led')
    for (const esquina of resultado.esquinas) {
      expect(esquina.x).toBeGreaterThanOrEqual(0)
      expect(esquina.x).toBeLessThanOrEqual(ANCHO)
      expect(esquina.y).toBeGreaterThanOrEqual(0)
      expect(esquina.y).toBeLessThanOrEqual(ALTO)
    }
    /** La zona de los dígitos queda adentro del panel que se proyectó. */
    const [arribaIzquierda, , abajoDerecha] = ordenarEsquinasEnLaFoto([
      { x: 0, y: 0 },
      { x: ANCHO, y: 0 },
      { x: ANCHO, y: ALTO },
      { x: 0, y: ALTO },
    ])
    expect(arribaIzquierda.x).toBeLessThan(resultado.esquinas[0].x)
    expect(abajoDerecha.y).toBeGreaterThan(resultado.esquinas[2].y)
  })

  it('no calibra si el indicador se sale del cuadro', () => {
    /** Un soporte demasiado cerca: la pantalla ya no cabe en el cuadro. */
    const camaraPegada = new PerspectiveCamera(30, ANCHO / ALTO, 0.01, 120)
    camaraPegada.position.set(CENTRO.x, CENTRO.y, CENTRO.z + 0.1)
    camaraPegada.lookAt(new Vector3(CENTRO.x, CENTRO.y, CENTRO.z))
    const resultado = calibrar(camaraPegada)
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.problemas).toContain('indicador-fuera-del-cuadro')
    }
  })

  it('no calibra una cámara que mira el indicador por detrás', () => {
    const resultado = calibrar(camaraDelCelular(true))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.problemas).toContain('indicador-espejeado')
    }
  })
})

describe('la cámara del celular contra el lector de R-58', () => {
  it('lee una imagen del emulador de R-57 pasada por la misma ruta que usa la vista', () => {
    expect(leerPorLaCamara('352.4').texto).toBe('352.4')
    expect(leerPorLaCamara('1207.25', 'led', 9).texto).toBe('1207.25')
    expect(leerPorLaCamara('86.5', 'lcd', 3).texto).toBe('86.5')
    /** Generar fotos y leerlas cuesta; con la suite completa corriendo no cabe en 5 s. */
  }, 120_000)

  it('entrega el peso con la calidad de pantalla, sin marcarlo estable', () => {
    const lectura = leerPorLaCamara('410.2', 'led', 11)
    expect(lectura.segura).toBe(true)
    expect(lectura.peso).not.toBeNull()
    /** La estabilidad la decide el detector de sesión, no el lector. */
    expect(lectura.peso?.estable).toBe(false)
    expect(lectura.peso?.origen).toBe('pantalla')
    expect(lectura.peso?.kilos).toBe('410.200')
  }, 120_000)

  it('no adivina cuando el cuadro no se puede leer', () => {
    const calibracion = calibrar()
    expect(calibracion.ok).toBe(true)
    if (!calibracion.ok) {
      return
    }
    /** Un cuadro todo oscuro: la pantalla está tapada. */
    const oscuro = new Uint8Array(ANCHO * ALTO * 4)
    for (let indice = 3; indice < oscuro.length; indice += 4) {
      oscuro[indice] = 255
    }
    const lectura = leerElCuadroDeLaCamara(
      grisesDeRGBA({ ancho: ANCHO, alto: ALTO, pixeles: oscuro }),
      calibracion.calibracion,
      { ocurridoEn: '2026-05-01T16:00:00.000Z' },
    )
    expect(lectura.segura).toBe(false)
    expect(lectura.peso).toBeNull()
    expect(lectura.problemas.length).toBeGreaterThan(0)
  }, 120_000)
})

/**
 * Un cuadro RGBA a mano: cada píxel son cuatro bytes que da quien llama.
 * La fila cero es la de arriba del cuadro, como un `ImageData` de canvas.
 */
function cuadroArmado(ancho: number, alto: number, pixeles: readonly number[]) {
  return { ancho, alto, pixeles: Uint8Array.from(pixeles), origenDeFilas: 'arriba' as const }
}

describe('RGBA a grises pesa cada canal como lo ve el ojo', () => {
  it('usa los pesos de luminancia 0.2126, 0.7152 y 0.0722', () => {
    /** Tres píxeles puros: rojo, verde y azul. El resultado se calcula a mano. */
    const grises = grisesDeRGBA(
      cuadroArmado(3, 1, [
        255, 0, 0, 255,
        0, 255, 0, 255,
        0, 0, 255, 255,
      ]),
    )
    /** 0.2126 · 255 = 54.213 → 54; 0.7152 · 255 = 182.376 → 182; 0.0722 · 255 = 18.411 → 18. */
    expect([...grises.pixeles]).toEqual([54, 182, 18])
    expect(grises.ancho).toBe(3)
    expect(grises.alto).toBe(1)
  })

  it('ignora el canal alfa: la cámara ve luz, no transparencia', () => {
    const conAlfa = grisesDeRGBA(
      cuadroArmado(2, 1, [
        200, 100, 50, 255,
        200, 100, 50, 0,
      ]),
    )
    /** El mismo color con dos alfas distintas da el mismo gris. */
    expect([...conAlfa.pixeles]).toEqual([118, 118])
    /** 0.2126 · 200 + 0.7152 · 100 + 0.0722 · 50 = 42.52 + 71.52 + 3.61 = 117.65 → 118. */
    expect(conAlfa.pixeles[0]).toBe(118)
  })

  it('voltea las filas cuando vienen de abajo, como las da WebGL', () => {
    /**
     * Dos filas de un pixel de ancho: la fila 0 del arreglo es la de abajo del
     * cuadro. Sin voltear, la imagen en grises saldría de cabeza y la
     * calibración —que va en píxeles de arriba abajo— caería al revés.
     */
    const pixeles = [
      10, 10, 10, 255,
      220, 220, 220, 255,
    ]
    const deAbajo = grisesDeRGBA({ ancho: 1, alto: 2, pixeles: Uint8Array.from(pixeles) })
    expect([...deAbajo.pixeles]).toEqual([220, 10])
    /** Con `origenDeFilas: 'arriba'` la fila 0 ya es la de arriba y no se toca. */
    const deArriba = grisesDeRGBA({
      ancho: 1,
      alto: 2,
      pixeles: Uint8Array.from(pixeles),
      origenDeFilas: 'arriba',
    })
    expect([...deArriba.pixeles]).toEqual([10, 220])
  })

  it('no acepta un arreglo que no sea RGBA de ese tamaño', () => {
    /** 2 × 2 píxeles son 16 bytes; con 15 sobra o falta uno. */
    expect(() => grisesDeRGBA({ ancho: 2, alto: 2, pixeles: new Uint8Array(15) })).toThrow(
      /necesita 16 bytes RGBA y trae 15/,
    )
    expect(() => grisesDeRGBA({ ancho: 0, alto: 2, pixeles: new Uint8Array(0) })).toThrow()
  })
})

describe('la proyección de un punto a la foto', () => {
  /**
   * Una matriz armada a mano: la identidad de 4×4 en orden de columnas.
   *
   * Con la identidad, un punto `(x, y, z, 1)` cae en coordenadas normalizadas
   * `(x, y)` y la profundidad es `1`, así que el resultado es solo el paso de
   * NDC a píxeles. Se puede calcular a mano en cada caso.
   */
  const IDENTIDAD: Matriz4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

  it('lleva el centro de la foto a la mitad del cuadro', () => {
    /** NDC (0, 0) es el centro; en 200 × 100 píxeles, (100, 50). */
    expect(proyectarEnLaFoto(IDENTIDAD, { x: 0, y: 0, z: 0 }, 200, 100)).toEqual({ x: 100, y: 50 })
  })

  it('cuenta la y desde arriba, como la imagen en grises', () => {
    /** NDC (0, 1) es el borde de arriba: y = 0 en píxeles. */
    expect(proyectarEnLaFoto(IDENTIDAD, { x: 0, y: 1, z: 0 }, 200, 100)).toEqual({ x: 100, y: 0 })
    /** NDC (0, −1) es el de abajo: y = alto. */
    expect(proyectarEnLaFoto(IDENTIDAD, { x: 0, y: -1, z: 0 }, 200, 100)).toEqual({
      x: 100,
      y: 100,
    })
    /** La esquina de arriba a la izquierda es (0, 0) y la de abajo a la derecha, (ancho, alto). */
    expect(proyectarEnLaFoto(IDENTIDAD, { x: -1, y: 1, z: 0 }, 200, 100)).toEqual({ x: 0, y: 0 })
    expect(proyectarEnLaFoto(IDENTIDAD, { x: 1, y: -1, z: 0 }, 200, 100)).toEqual({
      x: 200,
      y: 100,
    })
  })

  it('divide entre w: dos puntos al mismo lado no caen en el mismo píxel', () => {
    /**
     * Una matriz de perspectiva simple: `w` sale de la cuarta columna, así que
     * un punto con `z` grande pesa menos. Es la cuenta que hace la GPU, hecha a
     * mano: NDC = x / w, y luego a píxeles.
     */
    const perspectiva: Matriz4 = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 1,
      0, 0, 0, 0,
    ]
    /** w = z = 2 y x = 1 → NDC x = 0.5 → píxel 0.75 · 200 = 150. */
    expect(proyectarEnLaFoto(perspectiva, { x: 1, y: 0, z: 2 }, 200, 100)).toEqual({ x: 150, y: 50 })
    /** w = z = 4 con la misma x → NDC x = 0.25 → píxel 0.625 · 200 = 125. */
    expect(proyectarEnLaFoto(perspectiva, { x: 1, y: 0, z: 4 }, 200, 100)).toEqual({ x: 125, y: 50 })
  })

  it('devuelve null para un punto detrás de la cámara', () => {
    const perspectiva: Matriz4 = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 1,
      0, 0, 0, 0,
    ]
    /** w = 0: el punto está en el plano de la lente. */
    expect(proyectarEnLaFoto(perspectiva, { x: 1, y: 0, z: 0 }, 200, 100)).toBeNull()
    /** w < 0: está detrás. */
    expect(proyectarEnLaFoto(perspectiva, { x: 1, y: 0, z: -3 }, 200, 100)).toBeNull()
  })

  it('no acepta una matriz que no sea 4×4', () => {
    expect(() => proyectarEnLaFoto([1, 0, 0], { x: 0, y: 0, z: 0 }, 200, 100)).toThrow(
      /tiene que ser 4×4/,
    )
  })

  it('el punto de un cuadrilátero plano cae donde dice la mezcla', () => {
    /**
     * Un cuadrado de 2 × 2 metros con su esquina de arriba a la izquierda en
     * (5, 4) y el plano en z = −1. Las esquinas van en el orden de la textura:
     * arriba-izquierda, arriba-derecha, abajo-derecha y abajo-izquierda.
     */
    const esquinas = [
      { x: 5, y: 4, z: -1 },
      { x: 7, y: 4, z: -1 },
      { x: 7, y: 2, z: -1 },
      { x: 5, y: 2, z: -1 },
    ] as const
    /** La esquina de la textura, sin mezcla. */
    expect(puntoEnElCuadrilatero(esquinas, 0, 0)).toEqual({ x: 5, y: 4, z: -1 })
    expect(puntoEnElCuadrilatero(esquinas, 1, 1)).toEqual({ x: 7, y: 2, z: -1 })
    /** El centro del plano. */
    expect(puntoEnElCuadrilatero(esquinas, 0.5, 0.5)).toEqual({ x: 6, y: 3, z: -1 })
    /** A media altura, pegado a la izquierda; y al revés. */
    expect(puntoEnElCuadrilatero(esquinas, 0, 0.5)).toEqual({ x: 5, y: 3, z: -1 })
    expect(puntoEnElCuadrilatero(esquinas, 0.5, 0)).toEqual({ x: 6, y: 4, z: -1 })
  })

  it('calibra un panel de frente con una matriz a mano y da píxeles exactos', () => {
    /**
     * Un panel de 1 × 1 metro centrado en el origen y una matriz de la identidad
     * escalada: es la cuenta que se hace a mano, sin cámara de Three.js. La zona
     * de los dígitos ocupa la mitad derecha y la mitad de arriba del panel.
     */
    const esquinas = [
      { x: -0.5, y: 0.5, z: 0 },
      { x: 0.5, y: 0.5, z: 0 },
      { x: 0.5, y: -0.5, z: 0 },
      { x: -0.5, y: -0.5, z: 0 },
    ] as const
    const resultado = calibrarLaCamaraDelCelular({
      esquinasDelPanel: esquinas,
      matrizVistaProyeccion: IDENTIDAD,
      ancho: 400,
      alto: 200,
      fraccionDeDigitos: { x: 0.5, y: 0, ancho: 0.5, alto: 0.5 },
      estilo: 'led',
      unidad: 'kg',
    })
    expect(resultado.ok).toBe(true)
    if (!resultado.ok) {
      return
    }
    /**
     * La zona de los dígitos va de (0, 0.5) a (0.5, 0) en el panel, así que en
     * NDC cae de x = 0 (píxel 200) a x = 0.5 (píxel 300) y de y = 0.5 (píxel 50)
     * a y = 0 (píxel 100).
     */
    expect(resultado.esquinas[0]).toEqual({ x: 200, y: 50 })
    expect(resultado.esquinas[1]).toEqual({ x: 300, y: 50 })
    expect(resultado.esquinas[2]).toEqual({ x: 300, y: 100 })
    expect(resultado.esquinas[3]).toEqual({ x: 200, y: 100 })
  })

  it('no calibra cuando una esquina del panel queda detrás de la cámara', () => {
    const esquinas = [
      { x: -0.5, y: 0.5, z: -1 },
      { x: 0.5, y: 0.5, z: -1 },
      { x: 0.5, y: -0.5, z: 1 },
      { x: -0.5, y: -0.5, z: 1 },
    ] as const
    const resultado = calibrarLaCamaraDelCelular({
      esquinasDelPanel: esquinas,
      matrizVistaProyeccion: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
      ancho: 400,
      alto: 200,
      fraccionDeDigitos: { x: 0.25, y: 0.25, ancho: 0.5, alto: 0.5 },
      estilo: 'led',
    })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.problemas).toContain('esquina-detras-de-la-camara')
    }
  })
})

describe('la ventana de cuadros va en el reloj de la jornada', () => {
  it('con la jornada en pausa no entran cuadros nuevos', () => {
    /**
     * Pausada, el reloj de la jornada no avanza. Si la cámara siguiera tomando
     * cuadros con la hora de la pared, la ventana se llenaría de muestras
     * congeladas y el detector de R-59 creería quieto un número que oscilaba.
     */
    const intervalo = 250
    expect(tocaCuadroDeCamara(12_000, 12_000, intervalo)).toBe(false)
    /** Aunque el intervalo sea diminuto: el instante es el mismo. */
    expect(tocaCuadroDeCamara(12_000, 12_000, 1)).toBe(false)
    /** Y hacia atrás tampoco, que es lo que pasa cuando el reloj se reinicia. */
    expect(tocaCuadroDeCamara(12_000, 11_000, intervalo)).toBe(false)
  })

  it('el intervalo se mide en tiempo de la jornada, no en tiempo real', () => {
    /**
     * A x20, 250 ms de jornada pasan en 12.5 ms de pared. Como el ritmo se mide
     * con el mismo reloj que la ventana del detector, la ventana de estabilidad
     * cubre la misma jornada a x1 que a x20.
     */
    expect(tocaCuadroDeCamara(12_000, 12_100, 250)).toBe(false)
    expect(tocaCuadroDeCamara(12_000, 12_250, 250)).toBe(true)
    expect(tocaCuadroDeCamara(12_000, 12_249, 250)).toBe(false)
  })

  it('el primer cuadro de una cámara siempre toca', () => {
    expect(tocaCuadroDeCamara(null, 0, 250)).toBe(true)
    /** Un instante que no es un número no es un cuadro. */
    expect(tocaCuadroDeCamara(null, Number.NaN, 250)).toBe(false)
    expect(() => tocaCuadroDeCamara(null, 0, 0)).toThrow(/intervalo entre cuadros/)
  })

  it('un cuadro de un instante ya visto no se anota', () => {
    const cuadro = (texto: string): CuadroDePantalla => ({
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      texto,
      confianza: 0.9,
      lectura: null,
    })
    const vacia = ventanaDeCuadrosVacia()
    expect(vacia.cuadros).toHaveLength(0)
    expect(vacia.instanteMs).toBeNull()

    const una = anotarCuadroEnLaVentana(vacia, cuadro('0.0'), 1000)
    expect(una.cuadros).toHaveLength(1)
    expect(una.instanteMs).toBe(1000)

    /** El mismo instante, aunque traiga otro texto: no es una lectura nueva. */
    expect(anotarCuadroEnLaVentana(una, cuadro('352.4'), 1000)).toBe(una)
    /** Y hacia atrás tampoco: esa ventana ya se tiró al saltar. */
    expect(anotarCuadroEnLaVentana(una, cuadro('352.4'), 900)).toBe(una)

    const dos = anotarCuadroEnLaVentana(una, cuadro('352.4'), 1250)
    expect(dos.cuadros.map((guardado) => guardado.texto)).toEqual(['0.0', '352.4'])
    expect(dos.instanteMs).toBe(1250)
  })

  it('solo guarda la ventana reciente', () => {
    const cuadro: CuadroDePantalla = {
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      texto: '100.0',
      confianza: 0.9,
      lectura: null,
    }
    let ventana = ventanaDeCuadrosVacia()
    for (let paso = 0; paso < 60; paso += 1) {
      ventana = anotarCuadroEnLaVentana(ventana, cuadro, paso * 250)
    }
    expect(ventana.cuadros).toHaveLength(CUADROS_QUE_SE_GUARDAN)
    expect(ventana.instanteMs).toBe(59 * 250)
  })
})

describe('las esquinas de la foto', () => {
  it('se acomodan por su lugar aunque el soporte esté torcido', () => {
    const esquinas = ordenarEsquinasEnLaFoto([
      { x: 60, y: 60 },
      { x: 200, y: 90 },
      { x: 170, y: 210 },
      { x: 30, y: 180 },
    ])
    expect(esquinas[0]).toEqual({ x: 60, y: 60 })
    expect(esquinas[1]).toEqual({ x: 200, y: 90 })
    expect(esquinas[2]).toEqual({ x: 170, y: 210 })
    expect(esquinas[3]).toEqual({ x: 30, y: 180 })
  })
})

describe('la estabilidad según el detector de R-59', () => {
  function cuadro(segundos: number, texto: string, kilos: string | null): CuadroDePantalla {
    return {
      ocurridoEn: new Date(Date.parse('2026-05-01T16:00:00.000Z') + segundos * 1000).toISOString(),
      texto,
      confianza: 0.95,
      lectura:
        kilos === null
          ? null
          : {
              kilos,
              unidadOriginal: 'kg',
              magnitudOriginal: texto,
              ocurridoEn: '2026-05-01T16:00:00.000Z',
              estable: false,
              tipoDePeso: null,
              referenciaInstrumento: 'camara-celular',
              origen: 'pantalla',
              calidad: 'observed',
            },
    }
  }

  it('marca el número como estable cuando el detector ya lo fijó', () => {
    const cuadros = [
      cuadro(0, '0.0', null),
      cuadro(0.5, '352.4', '352.400'),
      cuadro(1, '352.4', '352.400'),
      cuadro(1.5, '352.4', '352.400'),
      cuadro(2, '352.4', '352.400'),
      cuadro(2.5, '352.4', '352.400'),
    ]
    const lectura = estabilidadDeLaLectura(cuadros, { texto: '352.4', segura: true })
    expect(lectura.estable).toBe(true)
    expect(lectura.peso?.kilos).toBe('352.400')
  })

  it('no la marca estable cuando el número todavía oscila o no se pudo leer', () => {
    const oscilando = [
      cuadro(0, '352.4', '352.400'),
      cuadro(0.5, '360.1', '360.100'),
      cuadro(1, '352.4', '352.400'),
    ]
    expect(estabilidadDeLaLectura(oscilando, { texto: '352.4', segura: true }).estable).toBe(false)
    expect(estabilidadDeLaLectura(oscilando, { texto: '', segura: false }).estable).toBe(false)
  })

  it('guarda solo la ventana reciente de cuadros', () => {
    const cuadros = Array.from({ length: 100 }, (_, indice) =>
      cuadro(indice * 0.5, '100.0', '100.000'),
    )
    expect(recortarCuadros(cuadros, 48)).toHaveLength(48)
    expect(recortarCuadros(cuadros, 48)[0]).toBe(cuadros[52])
    expect(recortarCuadros(cuadros.slice(0, 3), 48)).toHaveLength(3)
  })
})

describe('la placa del arete de la manga', () => {
  it('dibuja el arete de la verdad con sus letras', () => {
    const dibujo = dibujarArete('SINIIGA-prueba-000000042')
    expect(dibujo.imagen.ancho).toBeGreaterThan(0)
    expect(dibujo.faltantes).toEqual([])
    const suma = dibujo.imagen.pixeles.reduce((total, valor) => total + valor, 0)
    expect(suma).toBeGreaterThan(0)
  })

  it('dice «SIN ARETE» en vez de inventar un número', () => {
    const dibujo = dibujarArete('')
    expect(dibujo.imagen.ancho).toBeGreaterThan(0)
    expect(dibujo.faltantes).toEqual([])
  })

  it('parte un arete largo para que se lea completo', () => {
    const largo = dibujarArete('SINIIGA-jornada-prueba-000000001')
    const corto = dibujarArete('SINIIGA-prueba-042')
    expect(largo.imagen.alto).toBeGreaterThan(corto.imagen.alto)
  })
})

describe('una sesión emulada completa por la cámara del celular', () => {
  /**
   * La prueba que amarra las dos tareas: la línea de tiempo de la sesión de R-59
   * dice qué muestra el indicador en cada instante, la cámara del celular lo ve y
   * el lector de R-58 lo lee. Es la ruta de un día de campo, sin navegador.
   */
  it('el lector recupera el peso estable que la sesión dice y el detector lo confirma', () => {
    const pesajes = [{ animalId: 'animal-1', arete: 'SINIIGA-prueba-000000042', kilos: '412.500' }]
    /**
     * Una sesión corta y de cuadros espaciados: lo que se prueba es que la ruta
     * completa —panel, cámara, RGBA, grises, lector, detector— recupere el peso,
     * no la densidad de cuadros, que ya se prueba en la sesión.
     */
    const sesion = emularSesion(pesajes, {
      semilla: 21,
      inicio: '2026-05-01T16:00:00.000Z',
      estilo: 'led',
      ancho: 240,
      alto: 101,
      intervaloDeCuadroMs: 1000,
      esperaInicialMs: 500,
      esperaEntreAnimalesMs: 500,
      subidaMs: 600,
      oscilacionMs: 600,
      estableMs: 2400,
      bajadaMs: 600,
    })

    const calibracion = calibrar()
    expect(calibracion.ok).toBe(true)
    if (!calibracion.ok) {
      return
    }

    const matriz = vistaProyeccion(camaraDelCelular())
    const leidos: CuadroDePantalla[] = []
    for (const cuadro of sesion.cuadros) {
      const rgba = renderizarElPanel(cuadro.imagen, ESQUINAS, matriz, ANCHO, ALTO)
      const grises = grisesDeRGBA({ ancho: ANCHO, alto: ALTO, pixeles: rgba })
      const lectura = leerElCuadroDeLaCamara(grises, calibracion.calibracion, {
        ocurridoEn: cuadro.ocurridoEn,
      })
      leidos.push(lectura.cuadro)
    }

    const estabilidad = estabilidadDeLaLectura(leidos, { texto: '412.5', segura: true })
    expect(estabilidad.estable).toBe(true)
    expect(estabilidad.peso?.kilos).toBe('412.500')
    /** El peso estable coincide con el de la verdad: el lector no inventó nada. */
    expect(estabilidad.peso?.lectura.origen).toBe('pantalla')
    expect(estabilidad.peso?.lectura.estable).toBe(true)
  }, 180_000)

  it('cuando el lodo tapa la pantalla el lector no entrega peso', () => {
    const pesajes = [{ animalId: 'animal-1', arete: 'SINIIGA-prueba-000000042', kilos: '380.000' }]
    const sesion = emularSesion(pesajes, {
      semilla: 33,
      inicio: '2026-05-01T16:00:00.000Z',
      estilo: 'led',
      ancho: 240,
      alto: 101,
      intervaloDeCuadroMs: 1000,
      esperaInicialMs: 500,
      esperaEntreAnimalesMs: 500,
      subidaMs: 600,
      oscilacionMs: 600,
      estableMs: 2400,
      bajadaMs: 600,
      fallas: { lodo: 1 },
    })

    const calibracion = calibrar()
    expect(calibracion.ok).toBe(true)
    if (!calibracion.ok) {
      return
    }

    const matriz = vistaProyeccion(camaraDelCelular())
    const tapados = sesion.cuadros.filter((cuadro) => cuadro.dudoso)
    expect(tapados.length).toBeGreaterThan(0)

    let algunoInseguro = false
    for (const cuadro of tapados) {
      /** El lodo cubre la pantalla: la cámara ve barro, no un número. */
      const tapada = imagenDelLodo(cuadro.imagen)
      const rgba = renderizarElPanel(tapada, ESQUINAS, matriz, ANCHO, ALTO)
      const grises = grisesDeRGBA({ ancho: ANCHO, alto: ALTO, pixeles: rgba })
      const lectura = leerElCuadroDeLaCamara(grises, calibracion.calibracion, {
        ocurridoEn: cuadro.ocurridoEn,
      })
      if (!lectura.segura) {
        algunoInseguro = true
      }
      /** Un cuadro tapado nunca trae peso: la cámara no lee lo que el lodo tapa. */
      expect(lectura.peso).toBeNull()
    }
    expect(algunoInseguro).toBe(true)
  }, 180_000)
})
