/** Errores del escenario que el CLI y las pruebas pueden distinguir. */

export class EscenarioInvalidoError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'EscenarioInvalidoError'
  }
}

export class EscenarioNoEncontradoError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'EscenarioNoEncontradoError'
  }
}
