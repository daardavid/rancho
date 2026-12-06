import { leerRuta, type RutaDeLaVista } from '../src/vista/jornada.ts'

/**
 * Arranque de la vista del simulador (R-68).
 *
 * La vista tiene dos modos con dos pantallas distintas, como pide INC-014: el
 * calendario de R-51 y la jornada de pesaje a ras de suelo. Este archivo es el
 * único que decide cuál de las dos se monta, a partir de la ruta.
 *
 * - `#/jornada?...` abre la jornada.
 * - Cualquier otra ruta abre el calendario, que sigue igual que en R-51.
 *
 * Cada pantalla vive en su propio módulo y solo se carga la que se va a ver:
 * montar las dos crearía dos contextos de WebGL y dos ciclos de dibujo.
 */

let modoMontado: RutaDeLaVista['modo'] | null = null

async function montar(): Promise<void> {
  const ruta = leerRuta(window.location.hash)
  if (modoMontado === ruta.modo) {
    return
  }
  modoMontado = ruta.modo

  if (ruta.modo === 'jornada') {
    const calendario = document.querySelector<HTMLElement>('#calendario')
    if (calendario !== null) {
      calendario.hidden = true
    }
    /** Cada pantalla se carga sola: montar las dos crearía dos contextos WebGL. */
    const { iniciarJornada } = await import('./jornada-mando.ts')
    await iniciarJornada(ruta)
    return
  }

  const jornada = document.querySelector<HTMLElement>('#pantalla-jornada')
  if (jornada !== null) {
    jornada.hidden = true
  }
  await import('./main.ts')
}

/**
 * Cambiar de modo cambia el hash, no la página. Como cada pantalla se monta una
 * sola vez al arrancar, un cambio de modo recarga la vista: es más simple y más
 * seguro que desmontar la escena de Three.js a mano.
 */
window.addEventListener('hashchange', () => {
  const ruta = leerRuta(window.location.hash)
  if (modoMontado !== null && ruta.modo !== modoMontado) {
    window.location.reload()
  }
})

void montar()
