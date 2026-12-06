import { describe, expect, it } from 'vitest'

import { crearLecturaDeIdentidad, type LecturaDeIdentidad } from '../src/identidad'
import { normalizarAKilos } from '../src/kilos'
import { crearLecturaDePeso } from '../src/lectura'
import {
  EMPAREJADOR_POR_OMISION,
  emparejarSesion,
  type FilaCandidata,
  type PesoEstable,
} from '../src/sesion/index'

/**
 * El emparejador de la sesión de pesaje (R-61).
 *
 * Los pesos y los aretes se arman a mano: lo que se prueba es la regla del
 * emparejamiento, no el lector ni el detector. La sesión emulada de punta a
 * punta está en `apps/simulador`.
 */

const BASE = Date.parse('2026-05-01T16:00:00.000Z')

function ms(segundos: number): number {
  return BASE + segundos * 1000
}

function instante(segundos: number): string {
  return new Date(ms(segundos)).toISOString()
}

/** Un peso estable con su subida, sus kilos y una confianza. */
function peso(subidaEn: number, kilos: string, confianza = 1): PesoEstable {
  const normalizado = normalizarAKilos(kilos, 'kg')
  if (!normalizado.ok) {
    throw new Error(normalizado.detalle)
  }

  return {
    subioEn: instante(subidaEn),
    seFijoEn: instante(subidaEn + 3),
    kilos: normalizado.kilos,
    confianza,
    cuadros: 8,
    lectura: crearLecturaDePeso({
      kilos: normalizado.kilos,
      unidadOriginal: 'kg',
      magnitudOriginal: kilos,
      ocurridoEn: instante(subidaEn + 3),
      estable: true,
      tipoDePeso: null,
      referenciaInstrumento: 'pantalla',
      origen: 'pantalla',
    }),
  }
}

/** Un arete dicho en voz alta, dicho en el segundo dado. */
function voz(segundos: number, arete: string, confianza = 0.9): LecturaDeIdentidad {
  return crearLecturaDeIdentidad({
    arete,
    fuente: 'voz',
    ocurridoEn: instante(segundos),
    confianza,
    textoOriginal: `arete ${arete}`,
  })
}

/** Una lectura del bastón RFID, leída en el segundo dado. */
function rfid(segundos: number, arete: string, confianza = 0.9): LecturaDeIdentidad {
  return crearLecturaDeIdentidad({
    arete,
    fuente: 'rfid',
    ocurridoEn: instante(segundos),
    confianza,
    textoOriginal: `484 ${arete}`,
  })
}

function tiposDeDuda(fila: FilaCandidata | undefined): readonly string[] {
  return (fila?.dudas ?? []).map((duda) => duda.tipo)
}

/** Los aretes dichos son el número de la posición: el animal 1 dice «1» … */
function areteDe(indice: number): string {
  return String(indice + 1)
}

/**
 * Una sesión limpia: `total` animales, cada uno sube cada `paso` segundos, dice
 * su arete encima de la subida y la báscula regresa a cero entre uno y otro.
 */
function sesionLimpia(total: number, paso = 10): {
  readonly pesos: readonly PesoEstable[]
  readonly identidades: readonly LecturaDeIdentidad[]
} {
  const pesos: PesoEstable[] = []
  const identidades: LecturaDeIdentidad[] = []

  for (let indice = 0; indice < total; indice += 1) {
    const subida = indice * paso
    const kilos = `${(180 + (indice % 40) * 5).toFixed(1)}`
    pesos.push(peso(subida, kilos))
    identidades.push(voz(subida + 0.5, areteDe(indice)))
  }

  return { pesos, identidades }
}

describe('emparejador de la sesión de pesaje', () => {
  it('empareja una sesión limpia de 100 animales sin una sola duda', () => {
    const { pesos, identidades } = sesionLimpia(100)

    const resultado = emparejarSesion({ pesos, identidades })

    expect(resultado.filas).toHaveLength(100)
    expect(resultado.esperadosSinPeso).toEqual([])

    resultado.filas.forEach((fila, indice) => {
      expect(fila.dudas, `fila ${indice + 1}`).toEqual([])
      expect(fila.arete, `fila ${indice + 1}`).toBe(areteDe(indice))
      expect(fila.peso?.kilos).toBe(pesos[indice]?.kilos)
      expect(fila.identidades).toHaveLength(1)
      expect(fila.identidades[0]?.fuente).toBe('voz')
    })
  })

  it('las filas conservan los kilos y el origen observed de la pantalla', () => {
    const resultado = emparejarSesion({ pesos: [peso(0, '352.4')], identidades: [voz(0.5, '042')] })

    const fila = resultado.filas[0]
    expect(fila?.peso?.kilos).toBe('352.400')
    expect(fila?.peso?.lectura.calidad).toBe('observed')
    expect(fila?.peso?.lectura.origen).toBe('pantalla')
  })

  it('un peso sin arete se queda sin arete y con la duda, no con uno inventado', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300'), peso(10, '310')],
      identidades: [voz(0.5, '42')],
    })

    expect(resultado.filas).toHaveLength(2)

    const conArete = resultado.filas[0]
    expect(conArete?.arete).toBe('42')
    expect(tiposDeDuda(conArete)).toEqual([])

    const sinArete = resultado.filas[1]
    expect(sinArete?.arete).toBeNull()
    expect(sinArete?.peso?.kilos).toBe('310.000')
    expect(tiposDeDuda(sinArete)).toContain('sin-identidad')
  })

  it('un arete al que no le tocó peso sale como fila con identidad-sin-peso', () => {    const resultado = emparejarSesion({
      pesos: [peso(0, '300'), peso(10, '310')],
      identidades: [voz(0.5, '42'), voz(10.5, '43'), voz(60, '99')],
    })

    const suelta = resultado.filas.find((fila) => fila.arete === '99')
    expect(suelta).toBeDefined()
    expect(suelta?.peso).toBeNull()
    expect(tiposDeDuda(suelta)).toEqual(['identidad-sin-peso'])
  })

  it('un arete dicho tarde no le roba el peso al animal siguiente', () => {
    /**
     * El animal 1 dice su arete tan tarde que cae en la ventana del animal 2.
     * El emparejador no puede adivinar cuál era: o deja el peso del animal 1 sin
     * arete, o el peso del animal 2 queda marcado. Lo que no puede pasar es que
     * el animal 2 reciba el arete del 1 sin ninguna duda.
     */
    const pesos = [peso(0, '300'), peso(10, '310')]
    const identidades = [voz(12, '42'), voz(10.4, '43')]

    const resultado = emparejarSesion({ pesos, identidades })

    const segunda = resultado.filas.find((fila) => fila.peso?.kilos === '310.000')
    expect(segunda).toBeDefined()
    expect(segunda?.arete).toBe('43')
    expect(tiposDeDuda(segunda)).toContain('baja-confianza')
  })

  it('el arete repetido se marca aunque el peso quede con el arete correcto', () => {
    const pesos = [peso(0, '300'), peso(10, '310')]
    const identidades = [voz(0.4, '42'), voz(1.1, '42'), voz(10.4, '43')]

    const resultado = emparejarSesion({ pesos, identidades })

    const primera = resultado.filas[0]
    expect(primera?.arete).toBe('42')
    expect(tiposDeDuda(primera)).toContain('arete-repetido')

    const segunda = resultado.filas[1]
    expect(segunda?.arete).toBe('43')
    expect(segunda?.dudas).toEqual([])
  })

  it('un corrimiento sostenido de aretes se ve en la lista de esperados', () => {
    /**
     * Cinco animales y el arete de cada uno dicho cuando el siguiente ya subió,
     * sin que el primero se diga nunca. Es el peor caso: el arete se corre un
     * animal hacia atrás.
     *
     * Desde la hora sola, el final de este corrimiento es **indistinguible** de
     * una manga normal después de un arete omitido: los aretes quedan igual de
     * espaciados y cada uno llega medio segundo después de una subida. El
     * emparejador marca donde empieza el corrimiento (el peso que hereda un
     * arete que pudo ser del anterior), y el resto lo delata la lista de
     * esperados del dueño: sobra un arete sin peso y falta el del último
     * animal. R-64 lo mide contra la verdad para saber cuánto pesa esta
     * limitación, que es de la hora y no del código.
     */
    const pesos = [0, 10, 20, 30, 40].map((subida, indice) =>
      peso(subida, `${300 + indice * 10}`),
    )
    const identidades = [11, 21, 31, 41].map((segundos, indice) => voz(segundos, areteDe(indice)))

    const resultado = emparejarSesion({
      pesos,
      identidades,
      esperados: ['1', '2', '3', '4', '5'],
    })

    const primera = resultado.filas.find((fila) => fila.peso?.kilos === '300.000')
    expect(primera?.arete).toBeNull()
    expect(tiposDeDuda(primera)).toContain('sin-identidad')

    /** Donde empieza el corrimiento sí se marca: no pasa en silencio. */
    const segunda = resultado.filas.find((fila) => fila.peso?.kilos === '310.000')
    expect(segunda?.arete).toBe('1')
    expect(tiposDeDuda(segunda)).toContain('baja-confianza')

    /** Los cuatro aretes dichos quedaron pegados a un peso, uno corrido. */
    expect(resultado.filas.filter((fila) => fila.arete !== null)).toHaveLength(4)

    /** El arete que faltó aparece como hueco en la lista de esperados. */
    expect(resultado.esperadosSinPeso).toHaveLength(1)
    expect(resultado.esperadosSinPeso[0]).toMatchObject({ arete: '5', motivo: 'sin-lectura' })
  })

  it('un arete omitido no inunda de dudas al resto de la sesión', () => {
    /**
     * Un solo animal sin arete entre cien no puede marcar los noventa y nueve
     * que siguen: la manga sigue normal y los aretes quedan en su animal. Solo
     * el vecino inmediato del hueco se revisa, que es donde hay una duda real.
     */
    const { pesos, identidades } = sesionLimpia(100)
    const sinUno = identidades.filter((lectura) => lectura.arete !== '50')

    const resultado = emparejarSesion({ pesos, identidades: sinUno })

    expect(resultado.filas).toHaveLength(100)
    const conDudas = resultado.filas.filter((fila) => fila.dudas.length > 0)
    expect(conDudas).toHaveLength(2)

    const hueco = resultado.filas[49]
    expect(hueco?.peso?.kilos).toBe(pesos[49]?.kilos)
    expect(hueco?.arete).toBeNull()
    expect(tiposDeDuda(hueco)).toContain('sin-identidad')

    const vecino = resultado.filas[50]
    expect(vecino?.arete).toBe('51')
    expect(tiposDeDuda(vecino)).toContain('baja-confianza')
  })

  it('el aviso de vecino sin arete se puede apagar', () => {
    const pesos = [peso(0, '300'), peso(10, '310')]
    const identidades = [voz(10.4, '43')]

    const conAviso = emparejarSesion({ pesos, identidades })
    const segunda = conAviso.filas.find((fila) => fila.peso?.kilos === '310.000')
    expect(tiposDeDuda(segunda)).toContain('baja-confianza')

    const sinAviso = emparejarSesion({ pesos, identidades }, { avisarDeVecinoSinArete: false })
    const segundaSinAviso = sinAviso.filas.find((fila) => fila.peso?.kilos === '310.000')
    expect(segundaSinAviso?.dudas).toEqual([])
  })

  it('el mismo arete en dos pesos distintos se marca en las dos filas', () => {    const resultado = emparejarSesion({
      pesos: [peso(0, '300'), peso(10, '310')],
      identidades: [voz(0.4, '42'), voz(10.4, '42')],
    })

    expect(resultado.filas).toHaveLength(2)
    for (const fila of resultado.filas) {
      expect(fila.arete).toBe('42')
      expect(tiposDeDuda(fila)).toContain('arete-repetido')
    }
  })

  it('un arete dicho muchos segundos antes de su peso se marca: pudo ser del anterior', () => {
    /**
     * El arete del animal 2 se dice 2 s antes de su subida. Con el adelanto
     * esperado en 1 s, esa fila se marca: el arete cae antes de que el animal
     * estuviera arriba y pudo ser el del anterior.
     */
    const pesos = [peso(0, '300'), peso(10, '310')]
    const resultado = emparejarSesion(
      { pesos, identidades: [voz(0.5, '42'), voz(8.6, '43')] },
      { adelantoEsperadoMs: 1000 },
    )

    const segunda = resultado.filas.find((fila) => fila.peso?.kilos === '310.000')
    expect(segunda?.arete).toBe('43')
    expect(tiposDeDuda(segunda)).toContain('baja-confianza')
    expect(
      segunda?.dudas.some((duda) => duda.detalle.includes('antes de que este animal subiera')),
    ).toBe(true)

    /** Con el adelanto esperado apagado, el arete temprano pasa como normal. */
    const sinAviso = emparejarSesion({ pesos, identidades: [voz(0.5, '42'), voz(8.6, '43')] })
    const sinAvisoFila = sinAviso.filas.find((fila) => fila.peso?.kilos === '310.000')
    expect(sinAvisoFila?.dudas).toEqual([])
  })

  it('un arete que no es de los esperados del día se marca', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42')],
      esperados: ['41', '43'],
    })

    expect(tiposDeDuda(resultado.filas[0])).toContain('baja-confianza')
    expect(
      resultado.filas[0]?.dudas.some((duda) => duda.detalle.includes('no es de los que el dueño')),
    ).toBe(true)

    /** El arete de la verdad no se marca: está en la lista del día. */
    const suyo = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42')],
      esperados: ['42'],
    })
    expect(suyo.filas[0]?.dudas).toEqual([])
  })

  it('sin lista de esperados el arete no se marca por no estar en ella', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42')],
    })
    expect(resultado.filas[0]?.dudas).toEqual([])
  })

  it('los parámetros nuevos se documentan por omisión y se pueden apagar', () => {
    expect(EMPAREJADOR_POR_OMISION).toMatchObject({
      adelantoEsperadoMs: 1500,
      avisarDeAreteNoEsperado: true,
    })

    const pesos = [peso(0, '300')]
    const apagado = emparejarSesion(
      { pesos, identidades: [voz(0.5, '42')], esperados: ['99'] },
      { avisarDeAreteNoEsperado: false },
    )
    expect(apagado.filas[0]?.dudas).toEqual([])
  })

  it('un becerro de 180 kg que sale con 320 se marca fuera de curva aunque el arete sea claro', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '320')],
      identidades: [voz(0.5, '42')],
      historia: [
        {
          arete: '42',
          ultimoPesoKilos: '180',
          ultimoPesoEn: '2026-04-20',
          gananciaDiariaKilos: '0.800',
        },
      ],
    })

    const fila = resultado.filas[0]
    expect(fila?.arete).toBe('42')
    expect(tiposDeDuda(fila)).toContain('fuera-de-curva')

    const duda = fila?.dudas.find((candidata) => candidata.tipo === 'fuera-de-curva')
    expect(duda?.detalle).toContain('188.800')
    expect(duda?.detalle).toContain('320.000')
  })

  it('un peso dentro de la curva no se marca', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '189')],
      identidades: [voz(0.5, '42')],
      historia: [
        {
          arete: '42',
          ultimoPesoKilos: '180',
          ultimoPesoEn: '2026-04-20',
          gananciaDiariaKilos: '0.800',
        },
      ],
    })

    expect(tiposDeDuda(resultado.filas[0])).not.toContain('fuera-de-curva')
  })

  it('sin historia de un arete la curva no se revisa: no se supone', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '320')],
      identidades: [voz(0.5, '42')],
      historia: [
        { arete: '42', ultimoPesoKilos: null, ultimoPesoEn: null, gananciaDiariaKilos: null },
      ],
    })

    expect(resultado.filas[0]?.dudas).toEqual([])
  })

  it('un peso de la pantalla poco confiable se marca baja-confianza', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300', 0.5)],
      identidades: [voz(0.5, '42')],
    })

    expect(tiposDeDuda(resultado.filas[0])).toContain('baja-confianza')
  })

  it('un arete dicho con poca confianza se marca baja-confianza', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42', 0.4)],
    })

    expect(resultado.filas[0]?.arete).toBe('42')
    expect(tiposDeDuda(resultado.filas[0])).toContain('baja-confianza')
  })

  it('un arete dicho después del retraso esperado se marca baja-confianza', () => {
    /**
     * Dentro de `ventanaDeVozMs` (5 s) pero más tarde que `retrasoEsperadoMs`
     * (2 s): el arete se pega al peso más cercano y se marca, porque también
     * pudo ser el del animal anterior dicho tarde.
     */
    const dentro = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(1.5, '42')],
    })
    expect(dentro.filas[0]?.arete).toBe('42')
    expect(tiposDeDuda(dentro.filas[0])).toEqual([])

    const tarde = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(3.5, '42')],
    })
    expect(tarde.filas[0]?.arete).toBe('42')
    expect(tiposDeDuda(tarde.filas[0])).toContain('baja-confianza')

    /** El retraso es configurable: con 4 s, el arete de 3.5 s ya es normal. */
    const amplio = emparejarSesion(
      { pesos: [peso(0, '300')], identidades: [voz(3.5, '42')] },
      { retrasoEsperadoMs: 4000 },
    )
    expect(tiposDeDuda(amplio.filas[0])).toEqual([])
  })

  it('RFID se pega al siguiente peso estable, aunque el bastón lea antes', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300'), peso(10, '310')],
      identidades: [rfid(-2, '999'), rfid(8.5, '998')],
    })

    expect(resultado.filas[0]?.arete).toBe('999')
    expect(resultado.filas[1]?.arete).toBe('998')
    expect(resultado.filas[0]?.dudas).toEqual([])
    expect(resultado.filas[1]?.dudas).toEqual([])
  })

  it('la voz y el bastón que no coinciden quedan marcados', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42'), rfid(-1, '999')],
    })

    expect(resultado.filas[0]?.arete).toBe('42')
    expect(tiposDeDuda(resultado.filas[0])).toContain('baja-confianza')
    expect(resultado.filas[0]?.dudas[0]?.detalle).toContain('La voz dijo 42')
  })

  it('un arete del bastón con poca confianza se marca baja-confianza', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [rfid(-1, '999', 0.4)],
    })

    expect(resultado.filas[0]?.arete).toBe('999')
    expect(tiposDeDuda(resultado.filas[0])).toContain('baja-confianza')
  })

  it('dos lecturas del bastón del mismo arete antes del mismo peso se marcan repetidas', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [rfid(-2, '999'), rfid(-1, '999')],
    })

    expect(resultado.filas[0]?.arete).toBe('999')
    expect(tiposDeDuda(resultado.filas[0])).toContain('arete-repetido')
    expect(resultado.filas[0]?.identidades).toHaveLength(1)
  })

  it('la voz y el bastón con el mismo arete no dejan duda de repetición', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42'), rfid(-1, '42')],
    })

    expect(resultado.filas[0]?.arete).toBe('42')
    expect(tiposDeDuda(resultado.filas[0])).toEqual([])
  })

  it('dos lecturas del bastón con distinto arete marcan el peso y sueltan la segunda', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [rfid(-2, '999'), rfid(-1, '998')],
      esperados: ['998'],
    })

    const fila = resultado.filas.find((candidata) => candidata.peso !== null)
    expect(fila?.arete).toBe('999')
    expect(tiposDeDuda(fila)).toContain('baja-confianza')
    const duda = fila?.dudas.find((candidata) => candidata.tipo === 'baja-confianza')
    expect(duda?.detalle).not.toContain('La voz dijo')
    expect(duda?.detalle).toContain('El bastón leyó')

    /** El segundo arete sí se leyó: sale suelto y no como hueco sin lectura. */
    const suelta = resultado.filas.find((candidata) => candidata.peso === null)
    expect(suelta?.arete).toBe('998')
    expect(tiposDeDuda(suelta)).toEqual(['identidad-sin-peso'])

    expect(resultado.esperadosSinPeso).toHaveLength(1)
    expect(resultado.esperadosSinPeso[0]).toMatchObject({
      arete: '998',
      motivo: 'lectura-sin-peso',
    })
  })

  it('un arete esperado que no pasó es un hueco, no una baja ni un peso', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42')],
      esperados: ['42', '77'],
    })

    expect(resultado.filas).toHaveLength(1)
    expect(resultado.esperadosSinPeso).toHaveLength(1)
    expect(resultado.esperadosSinPeso[0]).toMatchObject({ arete: '77', motivo: 'sin-lectura' })
    expect(resultado.esperadosSinPeso[0]?.detalle).toContain('no es una baja')
  })

  it('un esperado que se oyó pero no tuvo peso se marca lectura-sin-peso', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42'), voz(120, '77')],
      esperados: ['42', '77'],
    })

    expect(resultado.esperadosSinPeso).toHaveLength(1)
    expect(resultado.esperadosSinPeso[0]).toMatchObject({
      arete: '77',
      motivo: 'lectura-sin-peso',
    })
  })

  it('los esperados repetidos se listan una sola vez', () => {
    const resultado = emparejarSesion({
      pesos: [peso(0, '300')],
      identidades: [voz(0.5, '42')],
      esperados: ['77', '77'],
    })

    expect(resultado.esperadosSinPeso).toHaveLength(1)
  })

  it('respeta el orden de los pesos aunque lleguen desordenados', () => {
    const resultado = emparejarSesion({
      pesos: [peso(10, '310'), peso(0, '300')],
      identidades: [voz(10.5, '43'), voz(0.5, '42')],
    })

    expect(resultado.filas.map((fila) => fila.arete)).toEqual(['42', '43'])
    expect(resultado.filas.map((fila) => fila.peso?.kilos)).toEqual(['300.000', '310.000'])
  })

  it('ningún arete equivocado aparece antes de la primera duda de la sesión', () => {
    /**
     * Barrido de sesiones pequeñas (6 animales) con todas las combinaciones de
     * fallas por animal: bien, arete omitido, arete dicho tarde y arete repetido.
     *
     * La garantía comprobable es que **el primer arete equivocado de la sesión
     * nunca llega sin una duda**: la fila que lo lleva, o una anterior, ya está
     * marcada. Lo que la hora sola **no** puede: un corrimiento sostenido donde
     * todos los aretes se dicen un animal tarde es idéntico, segundo por
     * segundo, a una manga normal después de un arete omitido. Ahí el
     * emparejador marca donde empieza el corrimiento y el resto se mide contra
     * la verdad en R-64 (queda anotado en la nota).
     */
    const total = 6
    const casos: (readonly ('bien' | 'omitido' | 'tarde' | 'repetido')[])[] = []

    const construir = (prefijo: readonly ('bien' | 'omitido' | 'tarde' | 'repetido')[]): void => {
      if (prefijo.length === total) {
        casos.push(prefijo)
        return
      }
      for (const opcion of ['bien', 'omitido', 'tarde', 'repetido'] as const) {
        construir([...prefijo, opcion])
      }
    }
    construir([])

    const pesos = Array.from({ length: total }, (_, indice) => peso(indice * 10, `${300 + indice}`))

    for (const caso of casos) {
      const identidades: LecturaDeIdentidad[] = []

      caso.forEach((falla, indice) => {
        const subida = indice * 10
        const arete = areteDe(indice)
        if (falla === 'omitido') {
          return
        }
        if (falla === 'tarde') {
          /** Se dice cuando el siguiente ya subió. */
          identidades.push(voz(subida + 10.5, arete))
          return
        }
        identidades.push(voz(subida + 0.5, arete))
        if (falla === 'repetido') {
          identidades.push(voz(subida + 1.1, arete))
        }
      })

      const resultado = emparejarSesion({ pesos, identidades })

      let huboDudaAntes = false
      resultado.filas.forEach((fila, posicion) => {
        const conDuda = fila.dudas.length > 0
        if (conDuda) {
          huboDudaAntes = true
        }

        if (fila.peso === null || fila.arete === null) {
          return
        }

        const indiceDelPeso = pesos.findIndex((candidato) => candidato === fila.peso)
        const esperado = areteDe(indiceDelPeso)
        if (fila.arete !== esperado) {
          expect(
            conDuda || huboDudaAntes,
            `caso ${caso.join(',')} / fila ${posicion} con arete ${fila.arete}`,
          ).toBe(true)
        }
      })
    }
  })

  it('con aretes omitidos, dichos tarde o repetidos ningún peso queda con arete equivocado sin su duda', () => {    const pesos = [peso(0, '300'), peso(10, '310'), peso(20, '320'), peso(30, '330')]
    const identidades = [
      voz(10.5, '42'),
      voz(20.5, '43'),
      voz(21, '43'),
      voz(40, '44'),
      voz(0.5, '41'),
    ]

    const resultado = emparejarSesion({ pesos, identidades })

    /**
     * Ninguna fila recibe un arete que no se dijera cerca de su subida sin
     * llevar al menos una duda. La comparación es contra lo que se dijo: cada
     * fila con arete tiene que enseñar alguna duda si ese arete no es suyo.
     */
    for (const fila of resultado.filas) {
      if (fila.arete === null || fila.peso === null) {
        continue
      }
      const subidaMs = Date.parse(fila.peso.subioEn)
      const suyas = identidades.filter(
        (lectura) =>
          lectura.arete === fila.arete &&
          Math.abs(Date.parse(lectura.ocurridoEn) - subidaMs) <= 1500,
      )
      if (suyas.length === 0) {
        expect(fila.dudas.length, `fila ${fila.arete}`).toBeGreaterThan(0)
      }
    }
  })

  it('los parámetros se pueden configurar y se validan', () => {
    const pesos = [peso(0, '300'), peso(10, '310')]
    const identidades = [voz(6, '42'), voz(10.5, '43')]

    /** Con una ventana de 7 s el arete del animal 1 todavía cae en la suya. */
    const amplio = emparejarSesion({ pesos, identidades }, { ventanaDeVozMs: 7000 })
    expect(amplio.filas[0]?.arete).toBe('42')

    /** Con una ventana de 3 s ya no alcanza y queda suelto. */
    const corto = emparejarSesion({ pesos, identidades }, { ventanaDeVozMs: 3000 })
    expect(corto.filas[0]?.arete).toBeNull()
    expect(corto.filas.some((fila) => fila.arete === '42' && fila.peso === null)).toBe(true)

    expect(() => emparejarSesion({ pesos: [], identidades: [] }, { ventanaDeVozMs: 0 })).toThrow(
      RangeError,
    )
    expect(() =>
      emparejarSesion({ pesos: [], identidades: [] }, { confianzaMinimaDeIdentidad: 2 }),
    ).toThrow(RangeError)
    expect(() =>
      emparejarSesion({ pesos: [], identidades: [] }, { toleranciaDeCurvaProporcion: -0.1 }),
    ).toThrow(RangeError)
  })

  it('una historia mal formada es un error, no una curva supuesta', () => {
    expect(() =>
      emparejarSesion({
        pesos: [],
        identidades: [],
        historia: [
          {
            arete: '42',
            ultimoPesoKilos: 'no es un peso',
            ultimoPesoEn: '2026-04-20',
            gananciaDiariaKilos: '0.8',
          },
        ],
      }),
    ).toThrow(RangeError)

    expect(() =>
      emparejarSesion({
        pesos: [],
        identidades: [],
        historia: [
          {
            arete: '42',
            ultimoPesoKilos: '180',
            ultimoPesoEn: '2026-02-31',
            gananciaDiariaKilos: '0.8',
          },
        ],
      }),
    ).toThrow(RangeError)

    expect(() =>
      emparejarSesion({ pesos: [], identidades: [], esperados: [''] }),
    ).toThrow(RangeError)

    expect(() =>
      emparejarSesion({ pesos: [], identidades: [], esperados: [] }, {}),
    ).not.toThrow()
  })

  it('los valores por omisión son los documentados', () => {
    expect(EMPAREJADOR_POR_OMISION).toMatchObject({
      ventanaDeVozMs: 5000,
      adelantoDeVozMs: 1500,
      ventanaRfidMs: 15000,
      confianzaMinimaDeIdentidad: 0.6,
    })
  })

  it('es determinista: mismas entradas y opciones dan las mismas filas', () => {
    const { pesos, identidades } = sesionLimpia(10)
    const primero = emparejarSesion({ pesos, identidades })
    const segundo = emparejarSesion({ pesos, identidades })
    expect(segundo).toEqual(primero)
  })

  it('una sesión vacía no inventa filas ni huecos', () => {
    const resultado = emparejarSesion({ pesos: [], identidades: [] })
    expect(resultado.filas).toEqual([])
    expect(resultado.esperadosSinPeso).toEqual([])
  })

  it('un peso negativo en la historia se rechaza: no hay animal con peso bajo cero', () => {
    expect(() =>
      emparejarSesion({
        pesos: [],
        identidades: [],
        historia: [
          {
            arete: '42',
            ultimoPesoKilos: '-5',
            ultimoPesoEn: '2026-04-20',
            gananciaDiariaKilos: '0.8',
          },
        ],
      }),
    ).toThrow(RangeError)
  })
})
