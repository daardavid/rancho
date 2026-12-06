import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { AnimationClip, NumberKeyframeTrack } from 'three'
import { describe, expect, it } from 'vitest'

import type { RecursoVista } from '../src/vista/carga'
import { construirEscenaJornada } from '../src/vista/escena-jornada'
import {
  ajustesDeCalidad,
  archivoDeCielo,
  archivoDeModeloDe,
  CALIDADES,
  elegirRecursosDeJornada,
  imagenDeTextura,
  leerCalidad,
  urlDeRecurso,
} from '../src/vista/materiales'
import { colorDeVaca, pelajeDeVaca, PELAJES } from '../src/vista/pelaje'
import { horaDelAvance, luzDelSol, INICIO_DEL_DIA_DE_TRABAJO } from '../src/vista/sol'
import { trazarJornada } from '../src/vista/jornada'
import { animacionDeCaminar, construirBancoDeVacas } from '../src/vista/vacas-animadas'

/**
 * Pruebas de lo que hace que la jornada se vea real (R-73).
 *
 * Lo importante no es que se vea bonito —eso lo dice la revisión a ojo de David,
 * anotada en la nota— sino que:
 *
 * 1. La lógica que elige materiales y modelos funciona **con y sin recursos** y
 *    nunca lanza ni rompe la vista.
 * 2. El color de cada vaca depende **solo de su id**: el mismo animal se ve del
 *    mismo color siempre, y un id distinto casi siempre da otro pelaje.
 *
 * Todo corre sin navegador, sin GPU y sin red.
 */

function recurso(datos: Partial<RecursoVista> = {}): RecursoVista {
  return {
    id: 'pasto-aerial-grass-rock',
    tipo: '3d',
    version: '1.0.0',
    licencia: 'CC0-1.0',
    archivos: [],
    ...datos,
  }
}

/** Los recursos completos, como los deja `npm run sim:recursos`. */
function recursosCompletos(): RecursoVista[] {
  return [
    recurso({
      id: 'pasto-aerial-grass-rock',
      archivos: ['aerial_grass_rock_diff_1k.jpg', 'aerial_grass_rock_nor_1k.jpg', 'LICENCIA.txt'],
    }),
    recurso({
      id: 'tierra-brown-mud',
      archivos: ['brown_mud_diff_1k.jpg', 'brown_mud_rough_1k.jpg'],
    }),
    recurso({
      id: 'madera-wood-planks',
      archivos: ['wood_planks_diff_1k.jpg'],
    }),
    recurso({
      id: 'metal-metal-plate',
      archivos: ['metal_plate_diff_1k.jpg'],
    }),
    recurso({
      id: 'cielo-venice-sunset',
      archivos: ['venice_sunset_1k.hdr', 'LICENCIA.txt'],
    }),
    recurso({
      id: 'farm-animals',
      archivos: ['LICENCIA.txt', 'Animals/Cow.fbx', 'Animals/Cow.obj', 'Animals/Chicken.fbx'],
    }),
  ]
}

describe('elegir materiales y modelos con recursos', () => {
  it('encuentra la textura, el cielo y la vaca de cada parte de la escena', () => {
    const elegidos = elegirRecursosDeJornada(recursosCompletos(), 'media')

    expect(elegidos.calidad).toBe('media')
    expect(elegidos.texturas.pasto).toBe(
      '/recursos/3d/pasto-aerial-grass-rock-1.0.0/aerial_grass_rock_diff_1k.jpg',
    )
    expect(elegidos.texturas.tierra).toContain('brown_mud_diff_1k.jpg')
    expect(elegidos.texturas.madera).toContain('wood_planks_diff_1k.jpg')
    expect(elegidos.texturas.metal).toContain('metal_plate_diff_1k.jpg')
    expect(elegidos.cielo).toContain('venice_sunset_1k.hdr')
    expect(elegidos.vaca).toContain('Cow.fbx')
    expect(elegidos.archivoDeVaca).toBe('Animals/Cow.fbx')
    /** Con todo descargado no se avisa de nada. */
    expect(elegidos.avisos).toEqual([])
  })

  it('la difusa gana sobre las normales y la rugosidad, y la 1k sobre la 4k', () => {
    const textura = recurso({
      archivos: [
        'grass_nor_gl_4k.jpg',
        'grass_diff_4k.jpg',
        'grass_rough_1k.jpg',
        'grass_diff_1k.jpg',
      ],
    })
    expect(imagenDeTextura(textura)).toBe('grass_diff_1k.jpg')
  })

  it('un recurso sin imágenes no da textura y no lanza', () => {
    expect(imagenDeTextura(recurso({ archivos: ['LICENCIA.txt'] }))).toBeNull()
    expect(archivoDeCielo(recurso({ archivos: ['LICENCIA.txt'] }))).toBeNull()
    expect(archivoDeModeloDe(recurso({ archivos: ['LICENCIA.txt'] }))).toBeNull()
  })

  it('las URL de recurso van bajo /recursos y escapan cada parte de la ruta', () => {
    const conEspacios = recurso({ id: 'pasto raro', version: '1.0.0', archivos: ['a b.jpg'] })
    expect(urlDeRecurso(conEspacios, 'a b.jpg')).toBe(
      `/recursos/3d/pasto%20raro-1.0.0/a%20b.jpg`,
    )
    expect(urlDeRecurso(conEspacios, 'Cow/cow.glb')).toBe(
      `/recursos/3d/pasto%20raro-1.0.0/Cow/cow.glb`,
    )
  })
})

describe('elegir materiales y modelos sin recursos', () => {
  it('sin recursos devuelve todo en null y avisa qué falta, sin lanzar', () => {
    for (const calidad of CALIDADES) {
      const elegidos = elegirRecursosDeJornada([], calidad)
      expect(elegidos.texturas.pasto).toBeNull()
      expect(elegidos.texturas.tierra).toBeNull()
      expect(elegidos.texturas.madera).toBeNull()
      expect(elegidos.texturas.metal).toBeNull()
      expect(elegidos.cielo).toBeNull()
      expect(elegidos.vaca).toBeNull()
      /** Al menos el aviso de que se ve con figuras simples. */
      expect(elegidos.avisos.length).toBeGreaterThan(0)
      expect(elegidos.avisos.join(' ')).toContain('sim:recursos')
    }
  })

  it('con solo unos recursos avisa exactamente lo que falta', () => {
    const soloPasto = [recurso({ archivos: ['aerial_grass_rock_diff_1k.jpg'] })]
    const elegidos = elegirRecursosDeJornada(soloPasto, 'media')
    expect(elegidos.texturas.pasto).not.toBeNull()
    expect(elegidos.texturas.madera).toBeNull()
    const aviso = elegidos.avisos.join(' ')
    expect(aviso).toContain('la madera de los corrales')
    expect(aviso).toMatch(/el metal de la manga|la tierra y el lodo del corral/)
  })

  it('en calidad baja no se queja del cielo HDRI: no se usa', () => {
    const conPasto = [
      recurso({ id: 'pasto', archivos: ['pasto.png'] }),
      recurso({ id: 'tierra', archivos: ['tierra.png'] }),
      recurso({ id: 'madera', archivos: ['madera.png'] }),
      recurso({ id: 'metal', archivos: ['metal.png'] }),
      recurso({ id: 'farm-animals', archivos: ['Cow.fbx'] }),
    ]
    const baja = elegirRecursosDeJornada(conPasto, 'baja')
    expect(baja.avisos.join(' ')).not.toContain('cielo HDRI')
    const media = elegirRecursosDeJornada(conPasto, 'media')
    expect(media.avisos.join(' ')).toContain('cielo HDRI')
  })

  it('una calidad que no se entiende cae en la de omisión', () => {
    expect(leerCalidad('alta')).toBe('alta')
    expect(leerCalidad(' ALTA ')).toBe('alta')
    expect(leerCalidad('ultra')).toBe('media')
    expect(leerCalidad(null)).toBe('media')
    expect(leerCalidad(undefined)).toBe('media')
  })
})

describe('la calidad del dibujo', () => {
  it('de baja a alta crece lo que cuesta, y baja apaga las sombras', () => {
    const baja = ajustesDeCalidad('baja')
    const media = ajustesDeCalidad('media')
    const alta = ajustesDeCalidad('alta')

    expect(baja.sombras).toBe(false)
    expect(baja.antialias).toBe(false)
    expect(baja.vacasAnimadas).toBe(0)
    expect(media.sombras).toBe(true)
    /** Para la laptop de David: media es la que tiene que ir a 30 cuadros. */
    expect(media.mapaDeSombras).toBeLessThanOrEqual(1024)
    expect(media.pixelRatioMaximo).toBeLessThanOrEqual(1.5)
    expect(media.vacasAnimadas).toBeGreaterThan(0)

    expect(alta.mapaDeSombras).toBeGreaterThan(media.mapaDeSombras)
    expect(alta.pixelRatioMaximo).toBeGreaterThanOrEqual(media.pixelRatioMaximo)
    expect(alta.vacasAnimadas).toBeGreaterThan(media.vacasAnimadas)
    expect(alta.repeticionPasto).toBeGreaterThan(media.repeticionPasto)
  })
})

describe('el color de cada vaca depende solo de su id', () => {
  it('el mismo id da siempre el mismo pelaje', () => {
    for (const id of ['animal-000001', 'animal-000042', 'a', 'otro-rancho/7']) {
      expect(colorDeVaca(id)).toBe(colorDeVaca(id))
      expect(pelajeDeVaca(id)).toEqual(pelajeDeVaca(id))
    }
  })

  it('el pelaje sale de la tabla, no de un número suelto', () => {
    for (const id of ['animal-000001', 'animal-000002', 'animal-000003']) {
      expect(PELAJES.map((pelaje) => pelaje.color)).toContain(colorDeVaca(id))
    }
  })

  it('no depende del orden ni de otras vacas: da igual pedirlo solo o en medio del hato', () => {
    const ids = Array.from({ length: 40 }, (_, i) => `animal-${String(i).padStart(6, '0')}`)
    const enOrden = ids.map((id) => colorDeVaca(id))
    /** Se piden al revés y de a uno: el resultado no cambia. */
    const alReves = [...ids].reverse().map((id) => colorDeVaca(id)).reverse()
    expect(alReves).toEqual(enOrden)
    for (const id of ids) {
      expect(colorDeVaca(id)).toBe(enOrden[ids.indexOf(id)])
    }
  })

  it('el hato no es de un solo color', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `animal-${String(i).padStart(6, '0')}`)
    const colores = new Set(ids.map((id) => colorDeVaca(id)))
    expect(colores.size).toBeGreaterThan(1)
  })

  it('no usa Math.random: dos corridas del mismo código dan lo mismo', () => {
    const original = Math.random
    Math.random = () => {
      throw new Error('la vista no puede usar Math.random')
    }
    try {
      expect(colorDeVaca('animal-000009')).toBe(colorDeVaca('animal-000009'))
    } finally {
      Math.random = original
    }
  })
})

describe('el sol de la jornada', () => {
  it('arranca temprano, sube a mediodía y se mete al final', () => {
    const inicio = horaDelAvance(0)
    const medio = horaDelAvance(0.5)
    const fin = horaDelAvance(1)
    expect(inicio).toBe(INICIO_DEL_DIA_DE_TRABAJO)
    expect(medio).toBeGreaterThan(inicio)
    expect(fin).toBeGreaterThan(medio)

    const luzInicio = luzDelSol(inicio)
    const luzMedio = luzDelSol(medio)
    const luzFin = luzDelSol(fin)
    expect(luzMedio.elevacion).toBeGreaterThan(luzInicio.elevacion)
    expect(luzFin.elevacion).toBeLessThan(luzMedio.elevacion)
    expect(luzMedio.esNoche).toBe(false)
    expect(luzFin.esNoche).toBe(false)
  })

  it('el sol sale por un lado y se mete por el otro: la sombra cambia de lado', () => {
    const manana = luzDelSol(7)
    const tarde = luzDelSol(17)
    expect(Math.sign(manana.direccion.x)).not.toBe(Math.sign(tarde.direccion.x))
    /** De día la luz viene de arriba: nunca da desde abajo del piso. */
    expect(manana.direccion.y).toBeGreaterThan(0)
    expect(tarde.direccion.y).toBeGreaterThan(0)
  })

  it('la dirección es un vector unitario y la hora se escribe como reloj', () => {
    for (const hora of [6.5, 9, 12, 15.25, 18]) {
      const luz = luzDelSol(hora)
      const largo = Math.hypot(luz.direccion.x, luz.direccion.y, luz.direccion.z)
      expect(largo).toBeCloseTo(1, 6)
      expect(luz.enPalabras).toMatch(/^\d{2}:\d{2}$/)
    }
    expect(luzDelSol(6.5).enPalabras).toBe('06:30')
    expect(luzDelSol(13.25).enPalabras).toBe('13:15')
  })

  it('de noche no pega el sol y la escena queda con luz de cielo', () => {
    const noche = luzDelSol(22)
    expect(noche.esNoche).toBe(true)
    expect(noche.intensidad).toBe(0)
    expect(noche.ambiente).toBeGreaterThan(0)
  })

  it('una hora imposible no rompe: se recorta al día', () => {
    expect(Number.isFinite(luzDelSol(Number.NaN).hora)).toBe(true)
    expect(luzDelSol(-5).hora).toBeGreaterThanOrEqual(0)
    expect(luzDelSol(99).hora).toBeLessThan(24)
  })
})

describe('las vacas con modelo y animación', () => {
  /** Un modelo de vaca mínimo: un cuerpo con huesos no, pero con malla. */
  function modeloDePrueba(): { escena: Group; animaciones: AnimationClip[] } {
    const escena = new Group()
    escena.name = 'Cow'
    const cuerpo = new Mesh(new BoxGeometry(1, 1.2, 2), new MeshStandardMaterial())
    cuerpo.name = 'Cow'
    escena.add(cuerpo)
    const pista = new NumberKeyframeTrack('.position[y]', [0, 1], [0, 0.1])
    return { escena, animaciones: [new AnimationClip('Armature|Walk', 1, [pista])] }
  }

  it('elige la animación «Walk» y no «WalkSlow»', () => {
    const lento = new AnimationClip('Armature|WalkSlow', 2)
    const normal = new AnimationClip('Armature|Walk', 3)
    const correr = new AnimationClip('Armature|Run', 1)
    expect(animacionDeCaminar([lento, normal, correr])).toBe(normal)
    expect(animacionDeCaminar([lento, correr])).toBe(lento)
    expect(animacionDeCaminar([correr])).toBeNull()
    expect(animacionDeCaminar([])).toBeNull()
  })

  it('sin modelo, o con capacidad cero, no hay banco: la escena usa figuras simples', () => {
    expect(construirBancoDeVacas(null, 4)).toBeNull()
    expect(construirBancoDeVacas(modeloDePrueba(), 0)).toBeNull()
    expect(construirBancoDeVacas(modeloDePrueba(), -2)).toBeNull()
  })

  it('cada vaca del cuadro ocupa un hueco y la misma vaca se queda en el suyo', () => {
    const banco = construirBancoDeVacas(modeloDePrueba(), 2)
    expect(banco).not.toBeNull()
    if (banco === null) {
      return
    }
    const vaca = (id: string, x: number, caminando: boolean) => ({
      id,
      x,
      z: 0,
      giro: 0,
      opacidad: 1,
      enBascula: false,
      caminando,
      zancada: 0.5,
    })

    const primero = banco.actualizar([vaca('a', 0, true), vaca('b', 1, true)], 1.45)
    expect([...primero].sort()).toEqual(['a', 'b'])
    expect(banco.dibujadas).toBe(2)

    /** Al siguiente cuadro la vaca «a» sigue en su mismo hueco, no se cambia. */
    const huecoDeA = banco.grupo.children.find((hijo) => {
      const posicion = hijo.position.x
      return posicion === 0
    })
    banco.actualizar([vaca('a', 0.3, true), vaca('b', 1.4, true)], 1.45)
    const huecoDeADespues = banco.grupo.children.find((hijo) => hijo.position.x === 0.3)
    expect(huecoDeADespues).toBe(huecoDeA)
    banco.liberar()
  })

  it('con más vacas que huecos, las demás se quedan para la figura fusionada', () => {
    const banco = construirBancoDeVacas(modeloDePrueba(), 1)
    expect(banco).not.toBeNull()
    if (banco === null) {
      return
    }
    const vacas = ['a', 'b', 'c'].map((id, i) => ({
      id,
      x: i,
      z: 0,
      giro: 0,
      opacidad: 1,
      enBascula: false,
      caminando: false,
      zancada: 0,
    }))
    const ids = banco.actualizar(vacas, 1.45)
    expect(ids.size).toBe(1)
    expect(banco.dibujadas).toBe(1)
    banco.liberar()
  })

  it('una vaca que ya salió (opacidad 0) no ocupa un hueco ni se dibuja', () => {
    const banco = construirBancoDeVacas(modeloDePrueba(), 2)
    expect(banco).not.toBeNull()
    if (banco === null) {
      return
    }
    const ids = banco.actualizar(
      [
        { id: 'a', x: 0, z: 0, giro: 0, opacidad: 0, enBascula: false, caminando: false, zancada: 0 },
        { id: 'b', x: 1, z: 0, giro: 0, opacidad: 1, enBascula: false, caminando: false, zancada: 0 },
      ],
      1.45,
    )
    expect([...ids]).toEqual(['b'])
    expect(banco.dibujadas).toBe(1)
    banco.liberar()
  })

  it('la escena con banco no dibuja dos veces a la misma vaca', () => {
    const mundo = trazarJornada(4)
    const banco = construirBancoDeVacas(modeloDePrueba(), 2)
    const escena = construirEscenaJornada(mundo, { bancoDeVacas: banco, maximoVacas: 8 })
    escena.actualizarVacas([
      { id: 'a', x: 0, z: 0, giro: 0, opacidad: 1, enBascula: false, caminando: true, zancada: 0.2 },
      { id: 'b', x: 1, z: 0, giro: 0, opacidad: 1, enBascula: false, caminando: true, zancada: 0.7 },
      { id: 'c', x: 2, z: 0, giro: 0, opacidad: 1, enBascula: false, caminando: false, zancada: 0 },
    ])
    /** Las dos que llevan modelo animado no se instancian otra vez. */
    expect(escena.mallaVacas.count).toBe(1)
    expect(escena.bancoDeVacas).toBe(banco)
    banco?.liberar()
  })
})

describe('la escena se arma con y sin recursos', () => {
  const mundo = trazarJornada(6)

  it('sin texturas ni modelo arma el corral, la manga, la báscula y el indicador', () => {
    const escena = construirEscenaJornada(mundo)
    for (const nombre of [
      'terreno',
      'piso-corral',
      'piso-manga',
      'piso-bascula',
      'cercas',
      'salida',
      'panel-indicador',
      'carcasa-indicador',
      'luz-sol',
    ]) {
      expect(escena.escena.getObjectByName(nombre)).toBeDefined()
    }
    expect(escena.bancoDeVacas).toBeNull()
  })

  it('con un aviso de recurso faltante la escena se arma igual y lo reporta', () => {
    const escena = construirEscenaJornada(mundo, {
      avisosDeRecursos: ['Falta el modelo de vaca.'],
    })
    expect(escena.avisosDeRecursos).toEqual(['Falta el modelo de vaca.'])
    expect(escena.escena.getObjectByName('panel-indicador')).toBeDefined()
  })

  it('el sol de la escena se mueve con la hora que le dicen', () => {
    const escena = construirEscenaJornada(mundo)
    const sol = escena.escena.getObjectByName('luz-sol') as unknown as {
      position: { x: number; y: number; z: number }
      intensity: number
    }
    escena.actualizarSol(luzDelSol(7))
    const xManana = sol.position.x
    escena.actualizarSol(luzDelSol(17))
    const xTarde = sol.position.x
    expect(Math.sign(xManana)).not.toBe(Math.sign(xTarde))
    expect(sol.intensity).toBeGreaterThan(0)
  })

  it('las vacas de una jornada sin recursos se pintan de su pelaje', () => {
    const escena = construirEscenaJornada(mundo, { maximoVacas: 4 })
    escena.actualizarVacas([
      { id: 'animal-000001', x: 0, z: 0, giro: 0, opacidad: 1, enBascula: false, caminando: false, zancada: 0 },
      { id: 'animal-000002', x: 1, z: 0, giro: 0, opacidad: 1, enBascula: false, caminando: true, zancada: 0.4 },
    ])
    expect(escena.mallaVacas.count).toBe(2)
    const colores = escena.mallaVacas.instanceColor
    expect(colores).not.toBeNull()
    if (colores === null) {
      return
    }
    const primero = colores.array[0]
    const segundo = colores.array[3]
    expect(primero).toBeDefined()
    expect(segundo).toBeDefined()
  })
})
