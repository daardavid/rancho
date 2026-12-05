import { describe, expect, it } from 'vitest'

import {
  comandoDePeticion,
  crearInterprete,
  interpretarDeUnaVez,
} from '../src/interprete'
import { crearLecturaDePeso, lecturaDePesoSchema } from '../src/lectura'
import {
  OPCIONES,
  PERFIL_DE_PRUEBA,
  PERFIL_DE_PRUEBA_CON_NETO,
  PERFIL_SIN_SEPARADOR,
  bytes,
} from './perfiles-de-prueba'

describe('intérprete: tramas armadas a mano', () => {
  it('lee un peso estable', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('ST,351.5,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toHaveLength(1)
    expect(resultado.descartes).toEqual([])
    expect(resultado.lecturas[0]).toEqual({
      kilos: '351.500',
      unidadOriginal: 'kg',
      magnitudOriginal: '351.5',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      estable: true,
      tipoDePeso: null,
      referenciaInstrumento: 'puerto-de-prueba',
      calidad: 'measured',
      origen: 'conexion-de-datos',
    })
  })

  it('no entrega una lectura inestable como peso', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('US,340.2,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes).toHaveLength(1)
    expect(resultado.descartes[0]).toMatchObject({
      motivo: 'inestable',
      mensaje: 'US,340.2,kg',
      lecturaInestable: { kilos: '340.200', unidadOriginal: 'kg', magnitudOriginal: '340.2' },
    })
  })

  it('con la bandera de estable ausente no entrega peso', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('XX,351.5,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes[0]?.motivo).toBe('no-coincide')
  })

  it('lee un peso negativo como descarte y no como peso', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('ST,-12.5,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes[0]).toMatchObject({ motivo: 'peso-invalido' })
    expect(resultado.descartes[0]?.detalle).toContain('mayor que cero')
  })

  it('convierte una lectura en libras a kilos', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('ST,100,lb\r\n'), OPCIONES)

    expect(resultado.lecturas).toHaveLength(1)
    expect(resultado.lecturas[0]).toMatchObject({
      kilos: '45.359',
      unidadOriginal: 'lb',
      magnitudOriginal: '100',
    })
  })

  it('con basura en medio lee el peso y cuenta el descarte', () => {
    const resultado = interpretarDeUnaVez(
      PERFIL_DE_PRUEBA,
      bytes('ST,351.5,kg\r\n\x00\x01basura\x7f\r\nST,352,kg\r\n'),
      OPCIONES,
    )

    expect(resultado.lecturas.map((lectura) => lectura.kilos)).toEqual(['351.500', '352.000'])
    expect(resultado.descartes).toHaveLength(1)
    expect(resultado.descartes[0]).toMatchObject({ motivo: 'no-coincide' })
  })

  it('una trama cortada a la mitad no produce peso', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('ST,351.5,kg\r\nST,35'), OPCIONES)

    expect(resultado.lecturas.map((lectura) => lectura.kilos)).toEqual(['351.500'])
    expect(resultado.descartes).toHaveLength(1)
    expect(resultado.descartes[0]).toMatchObject({ motivo: 'incompleto', mensaje: 'ST,35' })
  })

  it('no entrega una trama cortada ni con calidad baja', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('ST,351.5,kg'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes[0]?.motivo).toBe('incompleto')
  })

  it('arma los mensajes que llegan en pedazos', () => {
    const interprete = crearInterprete(PERFIL_DE_PRUEBA, OPCIONES)

    const primero = interprete.empujar(bytes('ST,35'))
    const segundo = interprete.empujar(bytes('1.5,kg\r\nST,352'))
    const tercero = interprete.empujar(bytes('.0,kg\r\n'))

    expect(primero.lecturas).toEqual([])
    expect(primero.descartes).toEqual([])
    expect(segundo.lecturas.map((lectura) => lectura.kilos)).toEqual(['351.500'])
    expect(tercero.lecturas.map((lectura) => lectura.kilos)).toEqual(['352.000'])
  })

  it('descarta un mensaje sin peso', () => {
    const perfil = {
      ...PERFIL_DE_PRUEBA,
      formato: {
        ...PERFIL_DE_PRUEBA.formato,
        peso: { patron: '^(?<estable>ST|US)(?<peso>\\d*),(?<unidad>kg|lb)$' },
      },
    }
    // El grupo del peso siempre existe en esta expresión; el mensaje que trae
    // el peso vacío no es un número.
    const resultado = interpretarDeUnaVez(perfil, bytes('ST,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes[0]?.motivo).toBe('peso-invalido')
  })

  it('descarta una unidad que el perfil no reconoce', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('ST,351.5,tn\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes[0]?.motivo).toBe('no-coincide')
  })

  it('descarta un mensaje vacío', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('\r\nST,10,kg\r\n'), OPCIONES)

    expect(resultado.descartes[0]?.motivo).toBe('mensaje-vacio')
    expect(resultado.lecturas.map((lectura) => lectura.kilos)).toEqual(['10.000'])
  })

  it('descarta lo acumulado cuando pasa de tamaño', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA, bytes('x'.repeat(5000)), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes.map((descarte) => descarte.motivo)).toEqual(['demasiado-largo'])
  })

  it('lee neto o bruto cuando el indicador lo dice, y deja desconocido lo que no', () => {
    const resultado = interpretarDeUnaVez(
      PERFIL_DE_PRUEBA_CON_NETO,
      bytes('PESO;351.5;kg;S;N\r\nPESO;351.5;kg;S;B\r\n'),
      OPCIONES,
    )

    expect(resultado.lecturas.map((lectura) => lectura.tipoDePeso)).toEqual(['neto', 'bruto'])

    /**
     * Una bandera que el perfil no reconoce no se adivina: si el patrón la
     * admite pero el perfil no sabe qué significa, el peso queda sin tipo.
     */
    const conBanderasAbiertas = {
      ...PERFIL_DE_PRUEBA_CON_NETO,
      formato: {
        ...PERFIL_DE_PRUEBA_CON_NETO.formato,
        peso: {
          patron: '^PESO;(?<peso>[+-]?\\d+(?:\\.\\d+)?);(?<unidad>kg|lb);(?<estable>S|M);(?<neto>.)$',
        },
      },
    }
    const conDesconocida = interpretarDeUnaVez(
      conBanderasAbiertas,
      bytes('PESO;351.5;kg;S;X\r\n'),
      OPCIONES,
    )
    expect(conDesconocida.lecturas.map((lectura) => lectura.tipoDePeso)).toEqual([null])

    /** Y con el perfil cerrado, una bandera rara no produce peso. */
    const cerrada = interpretarDeUnaVez(
      PERFIL_DE_PRUEBA_CON_NETO,
      bytes('PESO;351.5;kg;S;X\r\n'),
      OPCIONES,
    )
    expect(cerrada.lecturas).toEqual([])
    expect(cerrada.descartes[0]?.motivo).toBe('no-coincide')
  })

  it('en el perfil con neto, una trama en movimiento no sale como peso', () => {
    const resultado = interpretarDeUnaVez(PERFIL_DE_PRUEBA_CON_NETO, bytes('PESO;351.5;kg;M;N\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes[0]?.motivo).toBe('inestable')
  })

  it('con estabilidad «siempre» la lectura del perfil cuenta como estable', () => {
    const resultado = interpretarDeUnaVez(PERFIL_SIN_SEPARADOR, bytes('351.5kg'), OPCIONES)

    expect(resultado.lecturas).toHaveLength(1)
    expect(resultado.lecturas[0]).toMatchObject({ kilos: '351.500', estable: true })
  })

  it('si el mensaje no trae la bandera de estable que el perfil pide, no hay peso', () => {
    /**
     * Falta la bandera: nadie puede afirmar que el animal ya se dejó de mover.
     * Se lee como inestable y no se convierte en un peso medido.
     */
    const perfil = {
      ...PERFIL_DE_PRUEBA,
      formato: {
        ...PERFIL_DE_PRUEBA.formato,
        peso: { patron: '^(?<peso>[+-]?\\d+(?:\\.\\d+)?),(?<unidad>kg|lb)$' },
        estable: { tipo: 'grupo' as const, grupo: 'estable', valoresEstables: ['S'] },
      },
    }
    const resultado = interpretarDeUnaVez(perfil, bytes('351.5,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes.map((descarte) => descarte.motivo)).toEqual(['inestable'])
  })

  it('sin separador, espera a que el patrón cierre', () => {
    const interprete = crearInterprete(PERFIL_SIN_SEPARADOR, OPCIONES)

    expect(interprete.empujar(bytes('351')).lecturas).toEqual([])
    expect(interprete.empujar(bytes('.5kg')).lecturas.map((lectura) => lectura.kilos)).toEqual([
      '351.500',
    ])
  })

  it('un perfil que manda el peso siempre establecido no lee bytes que no son de ese perfil', () => {
    const resultado = interpretarDeUnaVez(PERFIL_SIN_SEPARADOR, bytes('ST,351.5,kg\r\n'), OPCIONES)

    expect(resultado.lecturas).toEqual([])
    expect(resultado.descartes.at(-1)?.motivo).toBe('incompleto')
  })
})

describe('la regla de calidad no se puede saltar', () => {
  it('una lectura estable por conexión de datos es measured', () => {
    const lectura = crearLecturaDePeso({
      kilos: '351.500',
      unidadOriginal: 'kg',
      magnitudOriginal: '351.5',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      estable: true,
      tipoDePeso: null,
      referenciaInstrumento: 'puerto-1',
      origen: 'conexion-de-datos',
    })

    expect(lectura.calidad).toBe('measured')
  })

  it('una lectura inestable es observed y nunca measured', () => {
    const lectura = crearLecturaDePeso({
      kilos: '351.500',
      unidadOriginal: 'kg',
      magnitudOriginal: '351.5',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      estable: false,
      tipoDePeso: null,
      referenciaInstrumento: 'puerto-1',
      origen: 'conexion-de-datos',
    })

    expect(lectura.calidad).toBe('observed')
  })

  it('una lectura por pantalla es observed aunque el indicador marque estable', () => {
    const lectura = crearLecturaDePeso({
      kilos: '351.500',
      unidadOriginal: 'kg',
      magnitudOriginal: '351.5',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      estable: true,
      tipoDePeso: null,
      referenciaInstrumento: 'camara-1',
      origen: 'pantalla',
    })

    expect(lectura.calidad).toBe('observed')
  })

  it('el esquema rechaza un measured que no venga de un cable estable', () => {
    const base = {
      kilos: '351.500',
      unidadOriginal: 'kg',
      magnitudOriginal: '351.5',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      tipoDePeso: null,
      referenciaInstrumento: 'camara-1',
    }

    const inestable = lecturaDePesoSchema.safeParse({
      ...base,
      estable: false,
      calidad: 'measured',
      origen: 'conexion-de-datos',
    })
    expect(inestable.success).toBe(false)

    const porPantalla = lecturaDePesoSchema.safeParse({
      ...base,
      estable: true,
      calidad: 'measured',
      origen: 'pantalla',
    })
    expect(porPantalla.success).toBe(false)

    /** Y al revés: un cable estable no puede declararse observed. */
    const estableDeclaradoObservado = lecturaDePesoSchema.safeParse({
      ...base,
      estable: true,
      calidad: 'observed',
      origen: 'conexion-de-datos',
    })
    expect(estableDeclaradoObservado.success).toBe(false)
  })

  it('el esquema no acepta un peso de una conexión estable como declared', () => {
    const resultado = lecturaDePesoSchema.safeParse({
      kilos: '351.500',
      unidadOriginal: 'kg',
      magnitudOriginal: '351.5',
      ocurridoEn: '2026-05-01T16:00:00.000Z',
      estable: true,
      tipoDePeso: null,
      referenciaInstrumento: 'puerto-1',
      calidad: 'declared',
      origen: 'conexion-de-datos',
    })

    expect(resultado.success).toBe(false)
  })
})

describe('comando de petición', () => {
  it('no hay comando cuando el aparato no se pregunta', () => {
    expect(comandoDePeticion(PERFIL_DE_PRUEBA)).toBeNull()
  })

  it('el comando del perfil sale en bytes', () => {
    const perfil = {
      ...PERFIL_DE_PRUEBA,
      formato: {
        ...PERFIL_DE_PRUEBA.formato,
        peticion: { tipo: 'comando' as const, comando: 'P\\r', esperaMs: 1000 },
      },
    }

    expect([...(comandoDePeticion(perfil) ?? [])]).toEqual([0x50, 0x0d])
  })
})
