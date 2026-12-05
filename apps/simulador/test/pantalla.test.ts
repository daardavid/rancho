import { inflateSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import {
  ANCHO_POR_OMISION,
  ALTO_POR_OMISION,
  aplicarMatriz,
  celdasAlineadas,
  centroDePiezaEnLaFoto,
  codificarPgm,
  codificarPng,
  DIGITOS_DE_PANTALLA,
  disposicionDePantalla,
  ESTILOS_DE_PANTALLA,
  formasDeCelda,
  generarPantalla,
  homografiaDeCuadradoA,
  invertirMatriz,
  matrizDeCamara,
  normalizarFallas,
  normalizarTexto,
  PIEZAS_DE_CELDA,
  pixelDe,
  SEGMENTOS_POR_GLIFO,
  TextoDePantallaInvalidoError,
  type EstiloDePantalla,
  type FallasParciales,
  type ImagenEnGris,
  type PiezaDeCelda,
  type Punto,
} from '../src/pantalla/index'

/**
 * La pantalla emulada del indicador de 7 segmentos (R-57).
 *
 * Las pruebas miden tres cosas: que la misma semilla y el mismo texto den la
 * misma imagen byte por byte; que con fallas en cero cada segmento encendido se
 * distinga del fondo en los dos estilos; y que cada falla cambie la imagen y
 * respete su intensidad.
 *
 * Para lo segundo no se mira el dibujo a ojo: se muestrea el centro de cada
 * pieza en la foto y se compara con una esquina del panel, donde no hay
 * segmento. El contraste se mide en niveles de gris, que es lo que el lector de
 * R-58 tendrá que separar.
 */

const SEMILLA_FIJA = 20_261_205
const TEXTO_DE_PRUEBA = '352.4'

/** El último renglón lleno de la pantalla es el de la celda que se mide. */
const CELDA_MEDIDA = DIGITOS_DE_PANTALLA - 1

/** El nivel de gris promedio de un cuadrado de radio `radio` alrededor de un punto. */
function grisAlrededor(imagen: ImagenEnGris, centro: Punto, radio = 1): number {
  let suma = 0
  let cuenta = 0
  for (let dy = -radio; dy <= radio; dy += 1) {
    for (let dx = -radio; dx <= radio; dx += 1) {
      const x = Math.round(centro.x) + dx
      const y = Math.round(centro.y) + dy
      if (x < 0 || y < 0 || x >= imagen.ancho || y >= imagen.alto) {
        continue
      }
      suma += pixelDe(imagen, x, y)
      cuenta += 1
    }
  }
  return suma / Math.max(1, cuenta)
}

/** El centro de cada pieza de una celda, en la foto, con la pantalla de frente. */
function centrosDeCelda(
  celda: number,
  ancho: number,
  alto: number,
): Readonly<Record<PiezaDeCelda, Punto>> {
  const disposicion = disposicionDePantalla(ancho, alto)
  const rectangulo = disposicion.celdas[celda]
  if (rectangulo === undefined) {
    throw new Error(`No hay celda ${celda}.`)
  }
  const formas = formasDeCelda(rectangulo, disposicion.espesor)
  const identidad = matrizDeCamara(0, 0, SEMILLA_FIJA)

  const proyectar = (puntos: readonly Punto[]): Punto => {
    const x = puntos.reduce((suma, punto) => suma + punto.x, 0) / puntos.length
    const y = puntos.reduce((suma, punto) => suma + punto.y, 0) / puntos.length
    const destino = aplicarMatriz(identidad, { x: x / ancho, y: y / alto })
    return { x: destino.x * ancho, y: destino.y * alto }
  }

  const centros: Record<string, Punto> = {}
  for (const pieza of PIEZAS_DE_CELDA) {
    centros[pieza] = proyectar(pieza === 'punto' ? formas.punto : formas.segmentos[pieza])
  }
  return centros as Readonly<Record<PiezaDeCelda, Punto>>
}

/** El gris del panel en su esquina de arriba a la izquierda: ahí nunca hay segmento. */
function grisDelFondo(imagen: ImagenEnGris): number {
  const disposicion = disposicionDePantalla(imagen.ancho, imagen.alto)
  return grisAlrededor(imagen, { x: disposicion.panel.x + 2, y: disposicion.panel.y + 2 }, 1)
}

/** El contraste de una pieza contra el fondo: cuántos niveles de gris los separan. */
function contraste(imagen: ImagenEnGris, centro: Punto, fondo: number): number {
  return Math.abs(grisAlrededor(imagen, centro, 1) - fondo)
}

/** Cuántos píxeles cambian entre dos fotos del mismo tamaño. */
function pixelesDistintos(a: ImagenEnGris, b: ImagenEnGris): number {
  expect(a.pixeles.length).toBe(b.pixeles.length)
  let distintos = 0
  for (let indice = 0; indice < a.pixeles.length; indice += 1) {
    if (a.pixeles[indice] !== b.pixeles[indice]) {
      distintos += 1
    }
  }
  return distintos
}

/** La diferencia media de gris entre dos fotos, en niveles. */
function diferenciaMedia(a: ImagenEnGris, b: ImagenEnGris): number {
  let suma = 0
  for (let indice = 0; indice < a.pixeles.length; indice += 1) {
    suma += Math.abs((a.pixeles[indice] ?? 0) - (b.pixeles[indice] ?? 0))
  }
  return suma / a.pixeles.length
}

/** El gris más alto de la foto. */
function masClaro(imagen: ImagenEnGris): number {
  return imagen.pixeles.reduce((mas, valor) => Math.max(mas, valor), 0)
}

/** El gris medio de la foto. */
function grisMedio(imagen: ImagenEnGris): number {
  return imagen.pixeles.reduce((suma, valor) => suma + valor, 0) / imagen.pixeles.length
}

function generar(
  estilo: EstiloDePantalla,
  texto: string,
  fallas: FallasParciales = {},
): ImagenEnGris {
  return generarPantalla({ texto, estilo, semilla: SEMILLA_FIJA, fallas }).imagen
}

describe('la misma semilla y el mismo texto dan la misma imagen', () => {
  it('dos corridas con la misma semilla, el mismo texto y las mismas fallas son iguales byte por byte', () => {
    const fallas: FallasParciales = {
      ruido: 0.4,
      desenfoque: 0.5,
      reflejo: 0.3,
      pocaLuz: 0.2,
      giro: 0.5,
      perspectiva: 0.4,
      segmentoFundido: { digito: 1, pieza: 'b', intensidad: 0.7 },
      parpadeo: { anterior: '352.5', intensidad: 0.5 },
    }

    for (const estilo of ESTILOS_DE_PANTALLA) {
      const primera = generarPantalla({ texto: TEXTO_DE_PRUEBA, estilo, semilla: 7, fallas })
      const segunda = generarPantalla({ texto: TEXTO_DE_PRUEBA, estilo, semilla: 7, fallas })

      expect(segunda.imagen.ancho).toBe(primera.imagen.ancho)
      expect(segunda.imagen.alto).toBe(primera.imagen.alto)
      expect(
        Buffer.from(segunda.imagen.pixeles).equals(Buffer.from(primera.imagen.pixeles)),
      ).toBe(true)
      expect(segunda.verdad).toEqual(primera.verdad)
    }
  })

  it('la misma semilla también da el mismo PNG byte por byte', () => {
    const foto = generarPantalla({ texto: '481.2', estilo: 'lcd', semilla: 33 })
    const primera = codificarPng(foto.imagen)
    const segunda = codificarPng(foto.imagen)
    expect(Buffer.from(primera).equals(Buffer.from(segunda))).toBe(true)
  })

  it('otra semilla cambia el ruido y con él la imagen', () => {
    const conRuido = (semilla: number): ImagenEnGris =>
      generarPantalla({ texto: '481.2', estilo: 'led', semilla, fallas: { ruido: 0.8 } }).imagen

    expect(
      Buffer.from(conRuido(1).pixeles).equals(Buffer.from(conRuido(2).pixeles)),
    ).toBe(false)
  })

  it('otro texto cambia la imagen', () => {
    const primero = generar('led', '352.4')
    const segundo = generar('led', '352.5')
    expect(Buffer.from(primero.pixeles).equals(Buffer.from(segundo.pixeles))).toBe(false)
  })

  it('la verdad dice el texto y la región de la pantalla', () => {
    const foto = generarPantalla({ texto: '352.4', estilo: 'led', semilla: 5 })
    expect(foto.verdad.texto).toBe('352.4')
    expect(foto.verdad.estilo).toBe('led')
    expect(foto.verdad.digitos).toBe(6)
    expect(foto.verdad.region).toHaveLength(4)

    const xs = foto.verdad.region.map((punto) => punto.x)
    const ys = foto.verdad.region.map((punto) => punto.y)
    for (const valor of [...xs, ...ys]) {
      expect(valor).toBeGreaterThanOrEqual(0)
    }
    expect(Math.max(...xs)).toBeLessThan(foto.imagen.ancho)
    expect(Math.max(...ys)).toBeLessThan(foto.imagen.alto)
    /** La región encierra la zona de los dígitos: más de la mitad del ancho. */
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(foto.imagen.ancho * 0.5)
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(foto.imagen.alto * 0.1)
  })

  it('con giro y perspectiva la región sale de la misma cámara que los pixeles', () => {
    const fallas: FallasParciales = { giro: 0.8, perspectiva: 0.8 }
    const foto = generarPantalla({ texto: '352.4', estilo: 'led', semilla: 9, fallas })

    const camara = matrizDeCamara(0.8, 0.8, 9)
    const disposicion = disposicionDePantalla(foto.imagen.ancho, foto.imagen.alto)
    const esquinaPlana: Punto = {
      x: disposicion.digitos.x / foto.imagen.ancho,
      y: disposicion.digitos.y / foto.imagen.alto,
    }
    const esperada = aplicarMatriz(camara, esquinaPlana)
    expect(foto.verdad.region[0]?.x).toBeCloseTo(esperada.x * foto.imagen.ancho, 4)
    expect(foto.verdad.region[0]?.y).toBeCloseTo(esperada.y * foto.imagen.alto, 4)
  })
})

/** Las piezas encendidas de un texto, con la celda donde quedaron. */
function piezasEncendidas(texto: string): { celda: number; pieza: PiezaDeCelda }[] {
  const celdas = celdasAlineadas(texto)
  const piezas: { celda: number; pieza: PiezaDeCelda }[] = []
  celdas.forEach((celda, indice) => {
    for (const segmento of SEGMENTOS_POR_GLIFO[celda.glifo]) {
      piezas.push({ celda: indice, pieza: segmento })
    }
    if (celda.punto) {
      piezas.push({ celda: indice, pieza: 'punto' })
    }
  })
  return piezas
}

describe('con fallas en cero cada segmento encendido contrasta con el fondo', () => {
  it('cada pieza encendida contrasta con el fondo del panel en los dos estilos', () => {
    /**
     * `8.8` enciende todos los segmentos y un punto: se mide cada pieza
     * encendida en su celda, incluidos los dos `8` y el punto del primero.
     */
    for (const estilo of ESTILOS_DE_PANTALLA) {
      const foto = generarPantalla({ texto: '8.8', estilo, semilla: SEMILLA_FIJA })
      const fondo = grisDelFondo(foto.imagen)

      for (const { celda, pieza } of piezasEncendidas('8.8')) {
        const centros = centrosDeCelda(celda, foto.imagen.ancho, foto.imagen.alto)
        expect(contraste(foto.imagen, centros[pieza], fondo), `${estilo} celda ${celda} ${pieza}`)
          .toBeGreaterThan(60)
      }
    }
  })

  it('un segmento apagado se parece al panel y no al encendido', () => {
    for (const estilo of ESTILOS_DE_PANTALLA) {
      const foto = generarPantalla({ texto: '1', estilo, semilla: SEMILLA_FIJA })
      const fondo = grisDelFondo(foto.imagen)
      const centros = centrosDeCelda(CELDA_MEDIDA, foto.imagen.ancho, foto.imagen.alto)

      /** El `1` enciende `b` y `c`; `a`, `d`, `e`, `f` y `g` quedan apagados. */
      for (const pieza of ['a', 'd', 'e', 'f', 'g'] as const) {
        expect(contraste(foto.imagen, centros[pieza], fondo), `${estilo} ${pieza}`).toBeLessThan(45)
      }
      for (const pieza of ['b', 'c'] as const) {
        expect(
          contraste(foto.imagen, centros[pieza], fondo),
          `${estilo} ${pieza}`,
        ).toBeGreaterThan(60)
      }
    }
  })

  it('el contraste es en el sentido que toca: claro sobre oscuro en LED y oscuro sobre claro en LCD', () => {
    const led = generarPantalla({ texto: '8', estilo: 'led', semilla: SEMILLA_FIJA })
    const lcd = generarPantalla({ texto: '8', estilo: 'lcd', semilla: SEMILLA_FIJA })

    const segmentoDe = (imagen: ImagenEnGris): number =>
      grisAlrededor(imagen, centrosDeCelda(CELDA_MEDIDA, imagen.ancho, imagen.alto).a, 1)

    expect(segmentoDe(led.imagen)).toBeGreaterThan(grisDelFondo(led.imagen))
    expect(segmentoDe(lcd.imagen)).toBeLessThan(grisDelFondo(lcd.imagen))
  })

  it('el indicador de estable solo aparece si está encendido', () => {
    const apagado = generarPantalla({ texto: '352.4', estilo: 'led', indicadores: { estable: false } })
    const encendido = generarPantalla({
      texto: '352.4',
      estilo: 'led',
      indicadores: { estable: true },
    })
    expect(
      Buffer.from(apagado.imagen.pixeles).equals(Buffer.from(encendido.imagen.pixeles)),
    ).toBe(false)
    expect(apagado.verdad.indicadores.estable).toBe(false)
    expect(encendido.verdad.indicadores.estable).toBe(true)
  })
})

describe('cada falla cambia la imagen y respeta su intensidad', () => {
  const limpia = (estilo: EstiloDePantalla = 'led'): ImagenEnGris => generar(estilo, TEXTO_DE_PRUEBA)

  it('el ruido cambia la imagen y crece con su intensidad', () => {
    const base = limpia()
    const suave = generar('led', TEXTO_DE_PRUEBA, { ruido: 0.2 })
    const fuerte = generar('led', TEXTO_DE_PRUEBA, { ruido: 0.8 })

    expect(pixelesDistintos(base, suave)).toBeGreaterThan(0)
    expect(diferenciaMedia(base, fuerte)).toBeGreaterThan(diferenciaMedia(base, suave))
  })

  it('la poca luz oscurece la foto y obedece su intensidad', () => {
    const base = limpia('lcd')
    const poca = generar('lcd', TEXTO_DE_PRUEBA, { pocaLuz: 0.5 })
    const mucha = generar('lcd', TEXTO_DE_PRUEBA, { pocaLuz: 1 })

    expect(grisMedio(poca)).toBeLessThan(grisMedio(base))
    expect(grisMedio(mucha)).toBeLessThan(grisMedio(poca))
  })

  it('el reflejo aclara una parte de la pantalla y crece con su intensidad', () => {
    const base = limpia()
    const poco = generar('led', TEXTO_DE_PRUEBA, { reflejo: 0.3 })
    const mucho = generar('led', TEXTO_DE_PRUEBA, { reflejo: 1 })

    expect(masClaro(poco)).toBeGreaterThan(masClaro(base))
    expect(masClaro(mucho)).toBeGreaterThan(masClaro(poco))
    expect(diferenciaMedia(base, mucho)).toBeGreaterThan(diferenciaMedia(base, poco))
  })

  it('el desenfoque suaviza las orillas y respeta su intensidad', () => {
    const base = limpia()
    const poco = generar('led', TEXTO_DE_PRUEBA, { desenfoque: 0.2 })
    const mucho = generar('led', TEXTO_DE_PRUEBA, { desenfoque: 0.9 })

    /**
     * La orilla de un segmento pierde filo: el contraste en el centro del
     * segmento baja porque el gris se mezcla con el fondo del panel.
     */
    const centros = centrosDeCelda(CELDA_MEDIDA, base.ancho, base.alto)
    const enSuCentro = (imagen: ImagenEnGris): number =>
      contraste(imagen, centros.a, grisDelFondo(imagen))

    expect(enSuCentro(poco)).toBeLessThan(enSuCentro(base))
    expect(enSuCentro(mucho)).toBeLessThan(enSuCentro(poco))
    expect(masClaro(mucho)).toBeLessThanOrEqual(masClaro(base))
  })

  it('el giro y la perspectiva mueven la verdad de la región', () => {
    const deFrente = generarPantalla({ texto: TEXTO_DE_PRUEBA, estilo: 'led', semilla: 3 })
    const girada = generarPantalla({
      texto: TEXTO_DE_PRUEBA,
      estilo: 'led',
      semilla: 3,
      fallas: { giro: 1 },
    })
    const giroSuave = generarPantalla({
      texto: TEXTO_DE_PRUEBA,
      estilo: 'led',
      semilla: 3,
      fallas: { giro: 0.3 },
    })
    const enPerspectiva = generarPantalla({
      texto: TEXTO_DE_PRUEBA,
      estilo: 'led',
      semilla: 3,
      fallas: { perspectiva: 1 },
    })
    const perspectivaSuave = generarPantalla({
      texto: TEXTO_DE_PRUEBA,
      estilo: 'led',
      semilla: 3,
      fallas: { perspectiva: 0.3 },
    })

    expect(girada.verdad.region).not.toEqual(deFrente.verdad.region)
    expect(enPerspectiva.verdad.region).not.toEqual(deFrente.verdad.region)
    expect(
      Buffer.from(girada.imagen.pixeles).equals(Buffer.from(deFrente.imagen.pixeles)),
    ).toBe(false)
    /** La perspectiva también se ve en los pixeles, no solo en la verdad de la región. */
    expect(pixelesDistintos(deFrente.imagen, perspectivaSuave.imagen)).toBeGreaterThan(0)
    expect(pixelesDistintos(deFrente.imagen, enPerspectiva.imagen)).toBeGreaterThan(0)

    /** Más giro mueve más la esquina de arriba a la izquierda. */
    const desplazamiento = (region: readonly Punto[], otra: readonly Punto[]): number =>
      Math.hypot((region[0]?.x ?? 0) - (otra[0]?.x ?? 0), (region[0]?.y ?? 0) - (otra[0]?.y ?? 0))

    expect(desplazamiento(deFrente.verdad.region, girada.verdad.region)).toBeGreaterThan(
      desplazamiento(deFrente.verdad.region, giroSuave.verdad.region),
    )

    /** Y más perspectiva acorta y mueve más la región que una leve. */
    expect(desplazamiento(deFrente.verdad.region, enPerspectiva.verdad.region)).toBeGreaterThan(
      desplazamiento(deFrente.verdad.region, perspectivaSuave.verdad.region),
    )
    expect(diferenciaMedia(deFrente.imagen, enPerspectiva.imagen)).toBeGreaterThan(
      diferenciaMedia(deFrente.imagen, perspectivaSuave.imagen),
    )
  })

  it('un segmento fundido apaga su pieza y respeta su intensidad', () => {
    const base = generar('led', '8')
    const medio = generar('led', '8', {
      segmentoFundido: { digito: CELDA_MEDIDA, pieza: 'a', intensidad: 0.5 },
    })
    const fundido = generar('led', '8', {
      segmentoFundido: { digito: CELDA_MEDIDA, pieza: 'a', intensidad: 1 },
    })

    const centros = centrosDeCelda(CELDA_MEDIDA, base.ancho, base.alto)
    const fondo = grisDelFondo(fundido)

    expect(contraste(medio, centros.a, fondo)).toBeLessThan(contraste(base, centros.a, fondo))
    expect(contraste(fundido, centros.a, fondo)).toBeLessThan(contraste(medio, centros.a, fondo))

    /** Un segmento fundido del todo ya no se distingue del apagado. */
    expect(contraste(fundido, centros.a, fondo)).toBeLessThan(45)
    expect(diferenciaMedia(base, fundido)).toBeGreaterThan(0)
  })

  it('el parpadeo enciende a media luz los segmentos del número anterior', () => {
    /**
     * `3` enciende `a`, `b`, `c`, `d` y `g`; `2` enciende `a`, `b`, `d`, `e` y
     * `g`. El `e` lo enciende solo el número viejo: ahí se ve el parpadeo.
     * La celda izquierda del todo (`-` sobre `8`) no comparte segmentos con la
     * nueva y también sirve de testigo.
     */
    const base = generar('led', '3')
    const tenue = generar('led', '3', { parpadeo: { anterior: '2', intensidad: 0.6 } })
    const fuerte = generar('led', '3', { parpadeo: { anterior: '2', intensidad: 1 } })

    const centros = centrosDeCelda(CELDA_MEDIDA, base.ancho, base.alto)
    const fondo = grisDelFondo(fuerte)

    expect(contraste(tenue, centros.e, fondo)).toBeGreaterThan(
      contraste(base, centros.e, fondo) + 30,
    )
    expect(contraste(fuerte, centros.e, fondo)).toBeGreaterThan(contraste(tenue, centros.e, fondo))

    /** El `a`, que comparten los dos números, no cambia: sigue encendido. */
    expect(contraste(tenue, centros.a, fondo)).toBeGreaterThan(70)
  })

  it('una intensidad fuera de cero a uno se rechaza en vez de recortarse', () => {
    expect(() => generarPantalla({ texto: '1', fallas: { ruido: 1.2 } })).toThrow(RangeError)
    expect(() => generarPantalla({ texto: '1', fallas: { giro: -0.1 } })).toThrow(RangeError)
    expect(() =>
      generarPantalla({
        texto: '1',
        fallas: { segmentoFundido: { digito: 0, pieza: 'a', intensidad: 2 } },
      }),
    ).toThrow(RangeError)
    expect(() => generarPantalla({ texto: '1', semilla: -1 })).toThrow(RangeError)
  })

  it('un segmento fundido en una celda que no existe se rechaza en vez de ignorarse', () => {
    /** La pantalla tiene seis celdas: la 6 ya no es ninguna. */
    expect(() =>
      generarPantalla({
        texto: '8',
        fallas: { segmentoFundido: { digito: DIGITOS_DE_PANTALLA, pieza: 'a', intensidad: 1 } },
      }),
    ).toThrow(RangeError)
    expect(() =>
      generarPantalla({
        texto: '8',
        fallas: { segmentoFundido: { digito: -1, pieza: 'a', intensidad: 1 } },
      }),
    ).toThrow(RangeError)
    /** La última celda sí existe. */
    expect(() =>
      generarPantalla({
        texto: '8',
        fallas: { segmentoFundido: { digito: DIGITOS_DE_PANTALLA - 1, pieza: 'a', intensidad: 1 } },
      }),
    ).not.toThrow()
  })
})

describe('el texto de la pantalla', () => {
  it('acepta dígitos, menos y punto decimal', () => {
    for (const texto of ['0', '352.4', '-12.75', '999999', '0.001']) {
      expect(() => generarPantalla({ texto }), texto).not.toThrow()
    }
  })

  it('rechaza lo que un indicador de 6 posiciones no podría mostrar', () => {
    const invalidos = ['', '1234567', '1.2.3', 'A1', '--1', '.5', '-.5', '5.', '-', ' ']
    for (const texto of invalidos) {
      expect(() => generarPantalla({ texto }), texto).toThrow(TextoDePantallaInvalidoError)
    }
  })

  it('alinea el texto a la derecha y deja vacías las posiciones que sobran', () => {
    const celdas = celdasAlineadas('12.5')
    expect(celdas).toHaveLength(DIGITOS_DE_PANTALLA)
    expect(celdas.slice(0, 3).map((celda) => celda.glifo)).toEqual(['vacio', 'vacio', 'vacio'])
    /** El punto pertenece a la celda del `2`, no a una celda propia. */
    expect(celdas[4]?.glifo).toBe('2')
    expect(celdas[4]?.punto).toBe(true)
    expect(celdas[5]?.punto).toBe(false)
    expect(normalizarTexto('007.5')).toBe('007.5')
  })

  it('un texto inválido en el parpadeo también se rechaza', () => {
    expect(() =>
      generarPantalla({ texto: '1', fallas: { parpadeo: { anterior: 'xx', intensidad: 0.5 } } }),
    ).toThrow(TextoDePantallaInvalidoError)
  })

  it('la verdad no se inventa: dice exactamente el texto que se pidió, en los dos estilos', () => {
    for (const estilo of ESTILOS_DE_PANTALLA) {
      for (const texto of ['0', '352.4', '-12.75', '7.0']) {
        expect(generarPantalla({ texto, estilo, semilla: 4 }).verdad.texto).toBe(texto)
      }
    }
  })
})

describe('los segmentos de cada glifo', () => {
  it('cada dígito enciende los segmentos que le toca', () => {
    expect(SEGMENTOS_POR_GLIFO['0']).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(SEGMENTOS_POR_GLIFO['1']).toEqual(['b', 'c'])
    expect(SEGMENTOS_POR_GLIFO['7']).toEqual(['a', 'b', 'c'])
    expect(SEGMENTOS_POR_GLIFO['8']).toHaveLength(7)
    expect(SEGMENTOS_POR_GLIFO.menos).toEqual(['g'])
    expect(SEGMENTOS_POR_GLIFO.vacio).toHaveLength(0)
  })

  it('el `6` y el `9` se distinguen por el segmento de abajo a la izquierda', () => {
    expect(SEGMENTOS_POR_GLIFO['6']).toContain('e')
    expect(SEGMENTOS_POR_GLIFO['9']).not.toContain('e')
    expect(SEGMENTOS_POR_GLIFO['9']).toContain('b')
  })

  it('dos glifos distintos nunca dibujan la misma foto', () => {
    const vistos = new Map<string, string>()
    for (const texto of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '-8', '8.8']) {
      const foto = generarPantalla({ texto, estilo: 'led', semilla: 1 })
      const clave = Buffer.from(foto.imagen.pixeles).toString('base64')
      expect(vistos.get(clave), `«${texto}» dibuja lo mismo que «${vistos.get(clave) ?? ''}»`).toBe(
        undefined,
      )
      vistos.set(clave, texto)
    }
  })
})

describe('las fotos también se guardan como archivo', () => {
  it('el PGM lleva la cabecera P5 y los pixeles tal cual', () => {
    const foto = generarPantalla({ texto: '352.4', estilo: 'lcd', semilla: 2 })
    const pgm = codificarPgm(foto.imagen)
    expect(new TextDecoder().decode(pgm.subarray(0, 3))).toBe('P5\n')
    expect(pgm.length).toBeGreaterThan(foto.imagen.pixeles.length)
    expect(
      Buffer.from(pgm.subarray(pgm.length - foto.imagen.pixeles.length)).equals(
        Buffer.from(foto.imagen.pixeles),
      ),
    ).toBe(true)
  })

  it('el PNG tiene firma, IHDR, IDAT e IEND, y su IDAT se descomprime a los pixeles', () => {
    const foto = generarPantalla({ texto: '352.4', estilo: 'led', semilla: 2 })
    const png = codificarPng(foto.imagen)

    expect(Array.from(png.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])

    const bloques: { tipo: string; datos: Uint8Array }[] = []
    let posicion = 8
    while (posicion < png.length) {
      const vista = new DataView(png.buffer, png.byteOffset + posicion)
      const longitud = vista.getUint32(0, false)
      const tipo = new TextDecoder().decode(png.subarray(posicion + 4, posicion + 8))
      bloques.push({ tipo, datos: png.subarray(posicion + 8, posicion + 8 + longitud) })
      posicion += 12 + longitud
    }

    expect(bloques.map((bloque) => bloque.tipo)).toEqual(['IHDR', 'IDAT', 'IEND'])

    const ihdr = bloques[0]?.datos
    if (ihdr === undefined) {
      throw new Error('Falta el IHDR.')
    }
    const vistaDeCabecera = new DataView(ihdr.buffer, ihdr.byteOffset)
    expect(vistaDeCabecera.getUint32(0, false)).toBe(foto.imagen.ancho)
    expect(vistaDeCabecera.getUint32(4, false)).toBe(foto.imagen.alto)
    expect(ihdr[8]).toBe(8)
    expect(ihdr[9]).toBe(0)

    const idat = bloques[1]?.datos
    if (idat === undefined) {
      throw new Error('Falta el IDAT.')
    }
    const crudo = new Uint8Array(inflateSync(idat))
    expect(crudo.length).toBe((foto.imagen.ancho + 1) * foto.imagen.alto)
    /** Cada renglón empieza con el filtro 0 y sigue con los pixeles de la foto. */
    expect(
      Buffer.from(crudo.subarray(1, 1 + foto.imagen.ancho)).equals(
        Buffer.from(foto.imagen.pixeles.subarray(0, foto.imagen.ancho)),
      ),
    ).toBe(true)
  })

  it('sin tamaño usa el de siempre, y un tamaño muy chico se rechaza', () => {
    const foto = generarPantalla({ texto: '1' })
    expect(foto.imagen.ancho).toBe(ANCHO_POR_OMISION)
    expect(foto.imagen.alto).toBe(ALTO_POR_OMISION)
    expect(() => generarPantalla({ texto: '1', ancho: 8 })).toThrow(RangeError)
  })
})

describe('la cámara', () => {
  it('sin giro ni perspectiva es la identidad', () => {
    const identidad = matrizDeCamara(0, 0, 1)
    for (const punto of [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ] as const) {
      const destino = aplicarMatriz(identidad, punto)
      expect(destino.x).toBeCloseTo(punto.x, 6)
      expect(destino.y).toBeCloseTo(punto.y, 6)
    }
  })

  it('la inversa deshace lo que la cámara hace', () => {
    const camara = matrizDeCamara(0.6, 0.5, 4)
    const inversa = invertirMatriz(camara)
    const punto = { x: 0.3, y: 0.7 }
    const vuelta = aplicarMatriz(inversa, aplicarMatriz(camara, punto))
    expect(vuelta.x).toBeCloseTo(punto.x, 6)
    expect(vuelta.y).toBeCloseTo(punto.y, 6)
  })

  it('la homografía lleva las cuatro esquinas del cuadrado a las del cuadrilátero', () => {
    const destino = [
      { x: 0.05, y: 0.02 },
      { x: 0.97, y: 0.08 },
      { x: 0.9, y: 0.96 },
      { x: 0.02, y: 0.9 },
    ] as const
    const matriz = homografiaDeCuadradoA(destino)
    const origen = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as const

    origen.forEach((punto, indice) => {
      const resultado = aplicarMatriz(matriz, punto)
      expect(resultado.x).toBeCloseTo(destino[indice]?.x ?? 0, 6)
      expect(resultado.y).toBeCloseTo(destino[indice]?.y ?? 0, 6)
    })
  })

  it('un punto fuera de la foto no se puede leer', () => {
    const foto = generarPantalla({ texto: '1', ancho: 100, alto: 100 })
    expect(() => pixelDe(foto.imagen, -1, 0)).toThrow(RangeError)
    expect(() => pixelDe(foto.imagen, 0, 100)).toThrow(RangeError)
  })

  it('el centro de una pieza cae dentro de la pieza', () => {
    const disposicion = disposicionDePantalla(400, 200)
    const sinFallas = normalizarFallas({})
    const centro = centroDePiezaEnLaFoto(disposicion, 3, 'a', sinFallas, 1)
    const rectangulo = disposicion.celdas[3]

    if (rectangulo === undefined) {
      throw new Error('No hay celda 3.')
    }
    const xs = formasDeCelda(rectangulo, disposicion.espesor).segmentos.a.map((punto) => punto.x)
    expect(centro.x).toBeGreaterThan(Math.min(...xs))
    expect(centro.x).toBeLessThan(Math.max(...xs))
  })
})
