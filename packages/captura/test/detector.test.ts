import { describe, expect, it } from 'vitest'

import { detectarPerfil, PUNTAJE_MINIMO } from '../src/detector'
import { parsearPerfil } from '../src/perfil'
import { PERFIL_DE_PRUEBA, PERFIL_DE_PRUEBA_CON_NETO } from './perfiles-de-prueba'

/**
 * El detector de perfil (R-55).
 *
 * Lo que se afirma aquí: el detector pone primero el perfil que de verdad
 * explica los bytes, cuando el perfil no fija el final de línea lo prueba con
 * los comunes, y unos bytes que no son de nadie no se asignan a ningún perfil
 * con puntaje alto.
 */

const PERFILES = [PERFIL_DE_PRUEBA, PERFIL_DE_PRUEBA_CON_NETO] as const

function bytesDe(texto: string): Uint8Array {
  return new TextEncoder().encode(texto)
}

/** Un generador determinista: la prueba no usa `Math.random()`. */
function bytesAlAzar(cantidad: number, semilla = 12345): Uint8Array {
  const salida = new Uint8Array(cantidad)
  let estado = semilla >>> 0

  for (let indice = 0; indice < cantidad; indice += 1) {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0
    salida[indice] = estado >>> 24
  }

  return salida
}

describe('el detector ordena los perfiles por lo que explican', () => {
  it('pone primero el perfil de flujo cuando la captura es de flujo', () => {
    const captura = bytesDe(
      'ST,351.500,kg\r\nST,351.500,kg\r\nST,351.500,kg\r\nUS,349.900,kg\r\nST,351.500,kg\r\n',
    )

    const resultado = detectarPerfil(captura, PERFILES)

    expect(resultado.candidatos).toHaveLength(2)
    expect(resultado.candidatos[0]?.id).toBe('prueba-flujo')
    expect(resultado.propuesta?.id).toBe('prueba-flujo')
    expect(resultado.propuesta?.puntaje ?? 0).toBeGreaterThanOrEqual(PUNTAJE_MINIMO)
    expect(resultado.sugerirCamara).toBe(false)
  })

  it('pone primero el perfil de paquete cuando la captura es de paquete', () => {
    const captura = bytesDe(
      'PESO;351.500;kg;S;N\r\nPESO;361.000;kg;S;B\r\nPESO;351.500;kg;S;N\r\n',
    )

    const resultado = detectarPerfil(captura, [...PERFILES].reverse())

    expect(resultado.candidatos[0]?.id).toBe('prueba-paquete')
    expect(resultado.propuesta?.id).toBe('prueba-paquete')
  })

  it('el orden no depende del orden en que se le pasan los perfiles', () => {
    const captura = bytesDe('PESO;351.500;kg;S;N\r\nPESO;351.500;kg;S;N\r\n')

    const uno = detectarPerfil(captura, PERFILES)
    const otro = detectarPerfil(captura, [...PERFILES].reverse())

    expect(uno.candidatos.map((candidato) => candidato.id)).toEqual(
      otro.candidatos.map((candidato) => candidato.id),
    )
  })

  it('dice en el motivo cuántos mensajes traen un peso y cuál se repite', () => {
    const captura = bytesDe('ST,351.500,kg\r\nST,351.500,kg\r\nST,351.500,kg\r\n')

    const resultado = detectarPerfil(captura, PERFILES)
    const propuesta = resultado.propuesta

    expect(propuesta).not.toBeNull()
    const todo = propuesta?.motivos.join(' ') ?? ''
    expect(todo).toMatch(/3 de 3 mensajes/)
    expect(todo).toMatch(/351\.500 kg salió 3 veces/)
  })

  it('cuenta lo inestable como formato, pero no como peso anotable', () => {
    const captura = bytesDe('US,351.500,kg\r\nUS,351.500,kg\r\nUS,351.500,kg\r\n')

    const resultado = detectarPerfil(captura, PERFILES)
    const flujo = resultado.candidatos.find((candidato) => candidato.id === 'prueba-flujo')

    expect(flujo?.sondeo.mensajesConPeso).toBe(3)
    expect(flujo?.sondeo.estables).toBe(0)
    expect(flujo?.sondeo.inestables).toBe(3)
    expect(flujo?.motivos.join(' ')).toMatch(/Ninguno de esos pesos llegó estable/)
  })
})

describe('el detector prueba los finales de línea comunes cuando el perfil no los fija', () => {
  const sinFinalFijo = parsearPerfil({
    id: 'prueba-sin-final',
    nombre: 'Sin final fijo',
    descripcion: 'Perfil de prueba que no fija el final de línea.',
    conexion: { tipo: 'bluetooth', finDeLinea: 'ninguno' },
    formato: {
      separadorDeMensajes: { tipo: 'ninguno' },
      peso: { patron: '^(?<peso>\\d+(?:\\.\\d+)?)kg$' },
      unidad: { tipo: 'fija', unidad: 'kg' },
      estable: { tipo: 'siempre' },
      netoBruto: { tipo: 'no-lo-dice' },
      peticion: { tipo: 'comando', comando: 'P\\r', esperaMs: 500 },
    },
  })

  for (const final of ['\n', '\r', '\r\n'] as const) {
    it(`lee la captura con final «${final}»`, () => {
      const captura = bytesDe(`351.5kg${final}351.5kg${final}351.5kg${final}`)

      const resultado = detectarPerfil(captura, [sinFinalFijo])

      expect(resultado.propuesta?.id).toBe('prueba-sin-final')
      expect(resultado.propuesta?.sondeo.mensajesConPeso).toBe(3)
    })
  }

  it('reporta el ajuste de fin de línea cuando cambia del declarado', () => {
    const perfil = parsearPerfil({
      id: 'prueba-crlf',
      nombre: 'Declara CR LF',
      descripcion: 'Perfil de prueba que declara CR LF y recibe LF.',
      conexion: { tipo: 'bluetooth', finDeLinea: 'crlf' },
      formato: {
        separadorDeMensajes: { tipo: 'fin-de-linea' },
        peso: { patron: '^(?<peso>\\d+(?:\\.\\d+)?)kg$' },
        unidad: { tipo: 'fija', unidad: 'kg' },
        estable: { tipo: 'siempre' },
        netoBruto: { tipo: 'no-lo-dice' },
        peticion: { tipo: 'comando', comando: 'P\\r', esperaMs: 500 },
      },
    })

    const resultado = detectarPerfil(bytesDe('351.5kg\n351.5kg\n351.5kg\n'), [perfil])

    expect(resultado.propuesta?.id).toBe('prueba-crlf')
    expect(resultado.propuesta?.finDeLineaDeLaPrueba).toBe('lf')
    expect(resultado.propuesta?.ajusteDeFinDeLinea).toBe('crlf')
    expect(resultado.propuesta?.motivos.join(' ')).toMatch(/fin de línea «lf»/)
  })
})

describe('el detector no inventa un perfil para bytes que no lo son', () => {
  it('unos bytes al azar no se asignan a ningún perfil con puntaje alto', () => {
    const captura = bytesAlAzar(4000)

    const resultado = detectarPerfil(captura, PERFILES)

    expect(resultado.propuesta).toBeNull()
    expect(resultado.sugerirCamara).toBe(true)
    expect(resultado.motivoSinPropuesta).toMatch(/Ningún perfil/)

    for (const candidato of resultado.candidatos) {
      expect(candidato.puntaje).toBeLessThan(PUNTAJE_MINIMO)
    }
  })

  it('basura con números tampoco se asigna: el patrón no casa con la trama', () => {
    const captura = bytesDe(
      '%&/()=?¿*+-.0123456789\r\n%&/()=?¿*+-.0123456789\r\n%&/()=?¿*+-.0123456789\r\n',
    )

    const resultado = detectarPerfil(captura, PERFILES)

    expect(resultado.propuesta).toBeNull()
    expect(resultado.candidatos.every((candidato) => candidato.sondeo.mensajesConPeso === 0)).toBe(
      true,
    )
  })

  it('una sola trama suelta no alcanza para proponer un perfil', () => {
    const resultado = detectarPerfil(bytesDe('ST,351.500,kg\r\n'), PERFILES)

    expect(resultado.propuesta).toBeNull()
    expect(resultado.motivoSinPropuesta).toMatch(/hacen falta al menos/)
  })

  it('una captura sin bytes no se asigna a nada', () => {
    const resultado = detectarPerfil(new Uint8Array(), PERFILES)

    expect(resultado.propuesta).toBeNull()
    expect(resultado.sugerirCamara).toBe(true)
  })

  it('no tolera una lista de perfiles vacía en silencio', () => {
    expect(() => detectarPerfil(bytesDe('ST,1.000,kg\r\n'), [])).toThrow(/No hay perfiles/)
  })
})

describe('el plan de conexión dice qué probar en el puerto', () => {
  const captura = bytesDe('ST,351.500,kg\r\nST,351.500,kg\r\nST,351.500,kg\r\n')

  it('pone primero la velocidad del archivo y no la da por confirmada', () => {
    const resultado = detectarPerfil(captura, PERFILES, { velocidadDeLaCaptura: 4800 })

    expect(resultado.planDeConexion?.velocidades[0]).toBe(4800)
    expect(resultado.planDeConexion?.velocidadConfirmada).toBe(false)
    expect(resultado.planDeConexion?.finDeLinea).toBe('crlf')
  })

  it('sin velocidad en el archivo usa la del perfil y luego las comunes', () => {
    const resultado = detectarPerfil(captura, PERFILES)

    /** `PERFIL_DE_PRUEBA` declara 9600. */
    expect(resultado.planDeConexion?.velocidades[0]).toBe(9600)
    expect(resultado.planDeConexion?.velocidades).toContain(1200)
    expect(resultado.planDeConexion?.velocidades).toContain(115200)
  })

  it('no hay plan cuando no hay propuesta', () => {
    const resultado = detectarPerfil(bytesDe('%&/()=?¿*+-.\r\n'), PERFILES)

    expect(resultado.propuesta).toBeNull()
    expect(resultado.planDeConexion).toBeNull()
  })

  it('si el perfil no fija velocidad, el plan arranca con las comunes', () => {
    /** Bluetooth no declara baudios: la velocidad queda por probar. */
    const sinVelocidad = parsearPerfil({
      id: 'prueba-bluetooth',
      nombre: 'Bluetooth',
      descripcion: 'Perfil de prueba por bluetooth, sin velocidad.',
      conexion: { tipo: 'bluetooth', finDeLinea: 'lf' },
      formato: {
        separadorDeMensajes: { tipo: 'fin-de-linea' },
        peso: { patron: '^(?<peso>\\d+(?:\\.\\d+)?)kg$' },
        unidad: { tipo: 'fija', unidad: 'kg' },
        estable: { tipo: 'siempre' },
        netoBruto: { tipo: 'no-lo-dice' },
        peticion: { tipo: 'comando', comando: 'P\\r', esperaMs: 500 },
      },
    })

    const resultado = detectarPerfil(bytesDe('351.5kg\n351.5kg\n351.5kg\n'), [sinVelocidad])
    const plan = resultado.planDeConexion

    expect(plan?.velocidadDelPerfil).toBeNull()
    expect(plan?.velocidadDelArchivo).toBeNull()
    expect(plan?.velocidades[0]).toBe(1200)
    expect(plan?.velocidades).toHaveLength(8)
  })

  it('no repite la velocidad del archivo en la lista', () => {
    const resultado = detectarPerfil(captura, PERFILES, { velocidadDeLaCaptura: 9600 })
    const velocidades = resultado.planDeConexion?.velocidades ?? []

    expect(velocidades.filter((velocidad) => velocidad === 9600)).toHaveLength(1)
  })
})

describe('el peso conocido ayuda a decidir', () => {
  const captura = bytesDe('ST,351.500,kg\r\nST,351.500,kg\r\n')

  it('un peso conocido que coincide sube el puntaje', () => {
    const sinPeso = detectarPerfil(captura, PERFILES)
    const conPeso = detectarPerfil(captura, PERFILES, { pesoConocidoKilos: '351.5' })

    expect(conPeso.pesoConocidoKilos).toBe('351.500')
    expect((conPeso.propuesta?.puntaje ?? 0) >= (sinPeso.propuesta?.puntaje ?? 0)).toBe(true)
    expect(conPeso.propuesta?.motivos.join(' ')).toMatch(/queda a 0\.000 kg del conocido/)
  })

  it('un peso conocido muy distinto lo dice y no premia', () => {
    const resultado = detectarPerfil(captura, PERFILES, { pesoConocidoKilos: '120' })

    expect(resultado.propuesta?.motivos.join(' ')).toMatch(/no se acerca al conocido/)
  })

  it('acepta una diferencia de medio kilo', () => {
    const resultado = detectarPerfil(captura, PERFILES, { pesoConocidoKilos: '352' })

    /** 351.5 contra 352: 500 g, justo en el borde. */
    expect(resultado.toleranciaKilos).toBe('0.704')
    expect(resultado.propuesta?.distanciaAlPesoConocido).toBe('0.500')
  })

  it('en un peso chico la tolerancia es medio kilo, no una fracción', () => {
    const pequena = bytesDe('ST,40.000,kg\r\nST,40.000,kg\r\n')
    const resultado = detectarPerfil(pequena, PERFILES, { pesoConocidoKilos: '40' })

    expect(resultado.toleranciaKilos).toBe('0.500')
  })

  it('rechaza un peso conocido que no es un peso', () => {
    expect(() => detectarPerfil(captura, PERFILES, { pesoConocidoKilos: 'trescientos' })).toThrow(
      /peso conocido no sirve/,
    )
  })
})
