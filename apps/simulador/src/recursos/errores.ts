/** Errores del script de recursos, con mensajes en español para la consola. */

export class RecursosInvalidosError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'RecursosInvalidosError'
  }
}

export class ManifiestoInvalidoError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ManifiestoInvalidoError'
  }
}

export class DescargaError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'DescargaError'
  }
}

export class HuellaInvalidaError extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'HuellaInvalidaError'
  }
}
