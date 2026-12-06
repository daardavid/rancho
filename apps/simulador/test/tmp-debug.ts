import { cuadroDeResultado, detectarPesosEstables, leerPantalla } from '@rancho/captura'
import { emularSesion, type CuadroEmulado, type PesajeDeLaVerdad } from '../src/sesion/index'

function leerCuadro(cuadro: CuadroEmulado) {
  if (cuadro.dudoso) {
    return { ocurridoEn: cuadro.ocurridoEn, texto: '', lectura: null, confianza: 0 }
  }
  const lectura = leerPantalla(
    cuadro.imagen,
    {
      esquinas: cuadro.verdad.region as never,
      digitos: 6,
      estilo: cuadro.verdad.estilo,
      unidad: 'kg',
    },
    { ocurridoEn: cuadro.ocurridoEn },
  )
  return cuadroDeResultado(lectura, cuadro.ocurridoEn)
}

const pesajes: readonly PesajeDeLaVerdad[] = Array.from({ length: 24 }, (_, indice) => {
  const entero = 180 + ((indice * 37) % 420)
  const decimales = String((indice * 131) % 1000).padStart(3, '0')
  return { animalId: `a${indice}`, arete: String(1000 + indice), kilos: `${entero}.${decimales}` }
})

const sesion = emularSesion(pesajes, {
  semilla: 7,
  intervaloDeCuadroMs: 500,
  ancho: 400,
  alto: 180,
  fallas: { lodo: 0.2, dosAnimales: 0.2, noRegresaACero: 0.2, sinAsentar: 0.2 },
})

console.log('fallas', sesion.fallas)
console.log(
  'guion',
  sesion.guion.map((g) => ({ i: g.animalId, k: g.kilos, m: g.kilosMostrados, f: g.fallas, c: g.consumidoPor })),
)

const cuadros = sesion.cuadros.map(leerCuadro)
const resultado = detectarPesosEstables(cuadros)
console.log('pesos', resultado.pesos.map((p) => p.kilos))
console.log('casos', resultado.casos)
