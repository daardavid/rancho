import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vite'

import { pluginDatosVista } from './src/vista/servidor.ts'

/**
 * Vista 3D del rancho simulado (R-51).
 *
 * `npm run dev:sim` levanta esta vista. No es la app del rancho y no se
 * despliega: lee las corridas que `npm run sim` dejó en `.datos/simulador/` y
 * los recursos de `RANCHO_RECURSOS`, y todo lo demás es sintético.
 */

const DIRECTORIO_VISTA = fileURLToPath(new URL('./vista', import.meta.url))
const DIRECTORIO_WORKSPACE = fileURLToPath(new URL('./', import.meta.url))

export default defineConfig({
  root: DIRECTORIO_VISTA,
  base: './',
  plugins: [pluginDatosVista()],
  server: {
    port: 5199,
    strictPort: false,
    // La vista importa el motor y los esquemas de `src/`, que viven un nivel
    // arriba de la raíz de Vite.
    fs: {
      allow: [DIRECTORIO_WORKSPACE],
    },
  },
  build: {
    outDir: resolve(DIRECTORIO_WORKSPACE, 'dist-vista'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
})
