import { defineConfig, devices } from '@playwright/test'

/**
 * La corrida real del emulador de captura manual y de la línea base (R-49,
 * R-50).
 *
 * Va aparte de las pruebas de pantalla porque no usa el navegador: el
 * simulador habla por HTTP con el mismo proceso construido que levanta
 * `e2e/preparar.ts`, sobre la base desechable. Así `npm run test:e2e` sigue
 * midiendo la app y `npm run sim:e2e` mide la línea base de captura sin que un
 * hato sintético de 21 cabezas se meta en las pruebas de la interfaz.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /(captura-simulador|linea-base-simulador)\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  timeout: 120_000,
  expect: { timeout: 10_000 },
  globalSetup: './e2e/preparar.ts',
  globalTeardown: './e2e/terminar.ts',
  use: {
    baseURL: 'http://127.0.0.1:4310',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'simulador',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
