import { expect, test } from '@playwright/test'

import { ejecutarPlanContraRancho } from '../apps/simulador/src/captura/ejecutar'
import { planearCapturaManual } from '../apps/simulador/src/captura/manual'
import { cargarEscenario } from '../apps/simulador/src/escenario/cargador'
import { simular } from '../apps/simulador/src/motor/motor'
import {
  CONTRASENA_DE_PRUEBA,
  PUERTO_DE_LA_APP,
  USUARIO_DE_PRUEBA,
} from './aplicacion'

/**
 * La corrida real de la captura manual emulada contra RANCHO (R-49).
 *
 * No usa el navegador: el simulador habla por HTTP con el mismo proceso que ya
 * levantó `e2e/preparar.ts`, sobre la base desechable. Lo que se mide es lo que
 * hoy registraría una persona a partir de la verdad de `balancan-hoy` por 60
 * días. La prueba falla si un solo comando es rechazado.
 */
test('balancan-hoy por 60 días se captura en RANCHO sin errores', async () => {
  const escenario = cargarEscenario('balancan-hoy', { dias: 60 })
  const verdad = simular(escenario)
  const plan = planearCapturaManual(escenario, verdad.eventos)

  // El escenario no configura las tasas: el plan las reporta como supuesto.
  expect(plan.supuestos.length).toBeGreaterThan(0)
  expect(plan.resumen.pesajesVerdad).toBeGreaterThan(0)

  const resultado = await ejecutarPlanContraRancho(plan, {
    baseUrl: `http://127.0.0.1:${String(PUERTO_DE_LA_APP)}`,
    credenciales: {
      usuario: USUARIO_DE_PRUEBA,
      contrasena: CONTRASENA_DE_PRUEBA,
    },
    intentos: 3,
    esperaBaseMs: 100,
  })

  expect(resultado.errores).toEqual([])
  expect(resultado.enviados).toBe(plan.comandos.length)
  expect(resultado.porTipo).toEqual(plan.resumen.porTipo)
  expect(resultado.animales).toBe(plan.resumen.porTipo.alta + plan.resumen.porTipo.nacimiento)
  expect(resultado.sesiones).toBe(plan.resumen.sesiones)
  expect(resultado.filasPesadas).toBe(plan.resumen.filasPesadas)
  expect(resultado.huecos).toBe(plan.resumen.huecos)
  expect(resultado.animales).toBeGreaterThan(0)
  expect(resultado.sesiones).toBeGreaterThan(0)
})
