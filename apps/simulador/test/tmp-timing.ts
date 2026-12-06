import { leerPantalla } from '@rancho/captura'
import { generarPantalla } from '../src/pantalla/index'

for (const [ancho, alto] of [
  [900, 380],
  [600, 260],
  [480, 200],
  [400, 180],
  [320, 150],
] as const) {
  const inicio = performance.now()
  let ok = 0
  const n = 20
  for (let i = 0; i < n; i += 1) {
    const foto = generarPantalla({ texto: `${300 + i}.4`, semilla: 1, ancho, alto })
    const lectura = leerPantalla(
      foto.imagen,
      {
        esquinas: foto.verdad.region as never,
        digitos: 6,
        estilo: foto.verdad.estilo,
        unidad: 'kg',
      },
      { ocurridoEn: '2026-05-01T16:00:00.000Z' },
    )
    if (lectura.peso !== null) ok += 1
  }
  const ms = performance.now() - inicio
  console.log(`${ancho}x${alto}: ${(ms / n).toFixed(1)} ms/imagen, ok ${ok}/${n}`)
}
