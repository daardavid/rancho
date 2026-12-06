import type { NivelDeCorrida, FallasDelNivel } from './tipos'

/**
 * Los tres niveles de falla de la corrida de sesión (R-64).
 *
 * Cada nivel reparte sus tasas entre las tres piezas que las tienen: la sesión
 * de báscula (lodo, dos animales, báscula que no vuelve a cero, animal que no
 * se asienta, animal que se regresa de la manga), el transcriptor de voz y el
 * bastón RFID.
 *
 * **Todas las tasas son supuestos del laboratorio.** No hay todavía una tasa
 * medida en la manga de Balancán (`OQ-SCALE-001` sigue abierta) y el reporte
 * las marca como supuesto. El nivel `bueno` no es «cero fallas»: es una manga
 * cuidada, con un arete que de vez en cuando no se oye y un lodo ocasional.
 * Las fallas en cero existen aparte y son las de la prueba del criterio: ahí
 * nada se pierde, nada se duplica y ningún animal queda equivocado.
 *
 * Los niveles crecen en las tres piezas a la vez porque en el campo crecen
 * juntas: un corral con barro tiene el lodo, el animal que se resbala y el
 * vaquero que se apura con la voz.
 */
export const NIVELES_DE_FALLAS: Readonly<Record<NivelDeCorrida, FallasDelNivel>> = Object.freeze({
  bueno: Object.freeze({
    sesion: Object.freeze({ lodo: 0, dosAnimales: 0, noRegresaACero: 0.01, sinAsentar: 0, seRegresa: 0 }),
    voz: Object.freeze({ digitoMalOido: 0, areteOmitido: 0.02, dichoTarde: 0.02, ruidoDeFondo: 0.05, areteRepetido: 0 }),
    rfid: Object.freeze({ lecturaPerdida: 0.01, lecturaDoble: 0.01, lecturaDelVecino: 0, bastonSinBateria: 0 }),
  }),
  normal: Object.freeze({
    sesion: Object.freeze({ lodo: 0.05, dosAnimales: 0.03, noRegresaACero: 0.05, sinAsentar: 0.03, seRegresa: 0.02 }),
    voz: Object.freeze({ digitoMalOido: 0.05, areteOmitido: 0.1, dichoTarde: 0.1, ruidoDeFondo: 0.2, areteRepetido: 0.05 }),
    rfid: Object.freeze({ lecturaPerdida: 0.05, lecturaDoble: 0.05, lecturaDelVecino: 0.03, bastonSinBateria: 0.02 }),
  }),
  dificil: Object.freeze({
    sesion: Object.freeze({ lodo: 0.15, dosAnimales: 0.1, noRegresaACero: 0.15, sinAsentar: 0.1, seRegresa: 0.06 }),
    voz: Object.freeze({ digitoMalOido: 0.2, areteOmitido: 0.3, dichoTarde: 0.3, ruidoDeFondo: 0.5, areteRepetido: 0.2 }),
    rfid: Object.freeze({ lecturaPerdida: 0.2, lecturaDoble: 0.15, lecturaDelVecino: 0.1, bastonSinBateria: 0.3 }),
  }),
})

/** Las fallas en cero: la manga perfecta que prueba el criterio de terminado. */
export const SIN_FALLAS: FallasDelNivel = Object.freeze({
  sesion: Object.freeze({ lodo: 0, dosAnimales: 0, noRegresaACero: 0, sinAsentar: 0, seRegresa: 0 }),
  voz: Object.freeze({ digitoMalOido: 0, areteOmitido: 0, dichoTarde: 0, ruidoDeFondo: 0, areteRepetido: 0 }),
  rfid: Object.freeze({ lecturaPerdida: 0, lecturaDoble: 0, lecturaDelVecino: 0, bastonSinBateria: 0 }),
})
