import { describe, expect, it } from 'vitest'

import {
  gruposDelPatron,
  parsearPerfil,
  textoAConBytes,
  textoDeFinDeLinea,
  validarPerfil,
} from '../src/perfil'
import { PERFIL_DE_PRUEBA } from './perfiles-de-prueba'

/** Un perfil completo y válido, del que cada prueba rompe una pieza. */
function perfilValido(): Record<string, unknown> {
  return {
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
  }
}

function conCambio(cambio: (perfil: Record<string, unknown>) => void): Record<string, unknown> {
  const perfil = perfilValido()
  cambio(perfil)
  return perfil
}

function formatoDe(perfil: Record<string, unknown>): Record<string, unknown> {
  return perfil['formato'] as Record<string, unknown>
}

function conexionDe(perfil: Record<string, unknown>): Record<string, unknown> {
  return perfil['conexion'] as Record<string, unknown>
}

/** El primer problema, como `campo: mensaje`, para comparar en una línea. */
function primerProblema(valor: unknown): string {
  const resultado = validarPerfil(valor)
  expect(resultado.ok).toBe(false)
  if (resultado.ok) {
    return ''
  }
  const problema = resultado.problemas[0]
  return problema === undefined ? '' : `${problema.campo}: ${problema.mensaje}`
}

describe('validar un perfil de báscula', () => {
  it('acepta un perfil completo', () => {
    const resultado = validarPerfil(perfilValido())
    expect(resultado.ok).toBe(true)
  })

  it('rechaza un perfil que no es un objeto', () => {
    expect(primerProblema(null)).toContain('(raíz)')
    expect(primerProblema([])).toContain('(raíz)')
  })

  it('dice qué campo falla en la conexión', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          conexionDe(perfil)['baudRate'] = 12.5
        }),
      ),
    ).toBe('conexion.baudRate: baudRate debe ser un número entero')

    expect(
      primerProblema(
        conCambio((perfil) => {
          conexionDe(perfil)['baudRate'] = 0
        }),
      ),
    ).toBe('conexion.baudRate: baudRate debe ser 300 o más')

    expect(
      primerProblema(
        conCambio((perfil) => {
          conexionDe(perfil)['dataBits'] = 9
        }),
      ),
    ).toBe('conexion.dataBits: dataBits debe ser 7 u 8')

    expect(
      primerProblema(
        conCambio((perfil) => {
          conexionDe(perfil)['paridad'] = 'marcada'
        }),
      ),
    ).toBe('conexion.paridad: paridad debe ser none, even u odd')

    expect(
      primerProblema(
        conCambio((perfil) => {
          conexionDe(perfil)['tipo'] = 'bluetooth-triste'
        }),
      ),
    ).toContain('conexion.tipo')
  })

  it('rechaza un campo que no existe y lo nombra', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          ;(perfil['conexion'] as Record<string, unknown>)['flujo'] = 'continuo'
        }),
      ),
    ).toBe('conexion: campo que no existe en un perfil: flujo')
  })

  it('dice qué campo del formato falla', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['peso'] = { patron: '' }
        }),
      ),
    ).toBe('formato.peso.patron: formato.peso.patron no puede estar vacío')

    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['estable'] = { tipo: 'grupo', grupo: 'estable', valoresEstables: [] }
        }),
      ),
    ).toBe('formato.estable.valoresEstables: formato.estable.valoresEstables no puede estar vacío')

    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['netoBruto'] = { tipo: 'grupo', grupo: 'neto', valoresNeto: ['N'] }
        }),
      ),
    ).toBe('formato.netoBruto.valoresBruto: Invalid input: expected array, received undefined')
  })

  it('rechaza una expresión regular que no compila', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['peso'] = { patron: '^(?<peso>\\d+$' }
        }),
      ),
    ).toBe(
      'formato.peso.patron: el patrón no es una expresión regular válida: Invalid regular expression: /^(?<peso>\\d+$/u: Unterminated group',
    )
  })

  it('exige el grupo «peso» y lo dice', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['peso'] = { patron: '^(?<estable>ST|US),(?<unidad>kg|lb)$' }
        }),
      ),
    ).toContain('formato.peso.patron: el patrón tiene que traer un grupo con nombre «peso»')
  })

  it('dice qué campo apunta a un grupo que el patrón no trae', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['estable'] = {
            tipo: 'grupo',
            grupo: 'congelado',
            valoresEstables: ['SI'],
          }
        }),
      ),
    ).toBe('formato.estable.grupo: el grupo «congelado» no existe en formato.peso.patron')

    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['netoBruto'] = {
            tipo: 'grupo',
            grupo: 'tara',
            valoresNeto: ['N'],
            valoresBruto: ['B'],
          }
        }),
      ),
    ).toBe('formato.netoBruto.grupo: el grupo «tara» no existe en formato.peso.patron')
  })

  it('rechaza un separador de fin de línea en una conexión sin fin de línea', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          conexionDe(perfil)['finDeLinea'] = 'ninguno'
        }),
      ),
    ).toBe(
      'conexion.finDeLinea: con separadorDeMensajes de fin de línea, la conexión necesita un finDeLinea distinto de «ninguno»',
    )
  })

  it('rechaza un separador que no es un byte', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['separadorDeMensajes'] = { tipo: 'caracter', caracter: 'FIN' }
        }),
      ),
    ).toBe('formato.separadorDeMensajes.caracter: el separador tiene que ser exactamente un byte')
  })

  it('rechaza un comando con un escape que no existe', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['peticion'] = { tipo: 'comando', comando: 'P\\q', esperaMs: 1000 }
        }),
      ),
    ).toBe('formato.peticion.comando: El escape «\\q» no se reconoce')
  })

  it('rechaza una unidad repetida y un valor neto repetido en bruto', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['unidad'] = {
            tipo: 'grupo',
            grupo: 'unidad',
            valores: [
              { texto: 'kg', unidad: 'kg' },
              { texto: 'KG', unidad: 'lb' },
              { texto: 'KG', unidad: 'kg' },
            ],
          }
        }),
      ),
    ).toBe('formato.unidad.valores[2].texto: el texto «KG» está repetido')

    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['peso'] = { patron: '^(?<peso>\\d+)->(?<neto>N|B)$' }
          formatoDe(perfil)['unidad'] = { tipo: 'fija', unidad: 'kg' }
          formatoDe(perfil)['estable'] = { tipo: 'grupo', grupo: 'neto', valoresEstables: ['N'] }
          formatoDe(perfil)['netoBruto'] = {
            tipo: 'grupo',
            grupo: 'neto',
            valoresNeto: ['N'],
            valoresBruto: ['N', 'B'],
          }
        }),
      ),
    ).toBe('formato.netoBruto.valoresBruto[0]: «N» ya está listado como neto')
  })

  it('no acepta «estable: siempre» en un flujo que no se pregunta', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          formatoDe(perfil)['estable'] = { tipo: 'siempre' }
        }),
      ),
    ).toBe(
      'formato.estable.tipo: estable «siempre» exige que el aparato se pregunte (formato.peticion de tipo comando); un flujo sin bandera no puede declararse estable',
    )
  })

  it('acepta «estable: siempre» cuando el aparato se pregunta', () => {
    const resultado = validarPerfil(
      conCambio((perfil) => {
        formatoDe(perfil)['estable'] = { tipo: 'siempre' }
        formatoDe(perfil)['peticion'] = { tipo: 'comando', comando: 'P\\r', esperaMs: 1000 }
      }),
    )
    expect(resultado.ok).toBe(true)
  })

  it('rechaza un id que no es un nombre de estilo', () => {
    expect(
      primerProblema(
        conCambio((perfil) => {
          perfil['id'] = 'Flujo Continuo'
        }),
      ),
    ).toBe(
      'id: id debe ser minúsculas, números y guiones, por ejemplo flujo-continuo',
    )
  })

  it('describe varios problemas a la vez cuando son de campos distintos', () => {
    const resultado = validarPerfil(
      conCambio((perfil) => {
        perfil['nombre'] = ''
        conexionDe(perfil)['stopBits'] = 3
      }),
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      const campos = resultado.problemas.map((problema) => problema.campo)
      expect(campos).toContain('nombre')
      expect(campos).toContain('conexion.stopBits')
    }
  })
})

describe('parsearPerfil', () => {
  it('devuelve el perfil cuando es válido', () => {
    const perfil = parsearPerfil(perfilValido())
    expect(perfil.id).toBe('prueba-flujo')
  })

  it('lanza con todos los campos que fallan', () => {
    expect(() =>
      parsearPerfil(
        conCambio((perfil) => {
          conexionDe(perfil)['dataBits'] = 5
        }),
      ),
    ).toThrow(/conexion\.dataBits: dataBits debe ser 7 u 8/)
  })

  it('entrega el mismo perfil de prueba ya cargado', () => {
    expect(PERFIL_DE_PRUEBA.id).toBe('prueba-flujo')
  })
})

describe('gruposDelPatron', () => {
  it('nombra los grupos con nombre, en orden', () => {
    expect(gruposDelPatron('^(?<peso>\\d+)-(?<unidad>kg|lb)$')).toEqual(['peso', 'unidad'])
    expect(gruposDelPatron('^(\\d+)$')).toEqual([])
  })

  it('no confunde un paréntesis de grupo sin nombre con un grupo con nombre', () => {
    expect(gruposDelPatron('^((?<peso>\\d+))$')).toEqual(['peso'])
  })
})

describe('bytes de un perfil', () => {
  it('lee escapes de comando', () => {
    expect([...textoAConBytes('P\\r')]).toEqual([0x50, 0x0d])
    expect([...textoAConBytes('\\x03')]).toEqual([0x03])
    expect([...textoAConBytes('\\\\')]).toEqual([0x5c])
    expect([...textoAConBytes('KG')]).toEqual([0x4b, 0x47])
  })

  it('rechaza escapes que no existen y letras que no caben en un byte', () => {
    expect(() => textoAConBytes('P\\q')).toThrow(/no se reconoce/)
    expect(() => textoAConBytes('\\xzz')).toThrow(/no es un byte/)
    expect(() => textoAConBytes('€')).toThrow(/no cabe en un byte/)
  })

  it('da el texto del fin de línea', () => {
    expect(textoDeFinDeLinea('lf')).toBe('\n')
    expect(textoDeFinDeLinea('cr')).toBe('\r')
    expect(textoDeFinDeLinea('crlf')).toBe('\r\n')
    expect(textoDeFinDeLinea('ninguno')).toBe('')
  })
})
