/**
 * Licencias aceptadas para los recursos del laboratorio
 * ([ADR-020](../../../../../docs/architecture/adr/ADR-020-laboratorio-de-captura.md)):
 * solo las que permiten vender el producto.
 */

/** Lo que se muestra en los mensajes de error. */
export const LICENCIAS_PERMITIDAS = [
  'MIT',
  'Apache-2.0',
  'BSD',
  'ISC',
  'CC0-1.0',
  'CC-BY',
] as const

/**
 * Dice si una licencia declarada está permitida. Acepta las variantes usuales
 * de escritura («Apache 2.0», «CC BY 4.0», «BSD-3-Clause»), pero rechaza GPL,
 * AGPL, «no comercial» y cualquier cosa que no esté en la lista de ADR-020.
 */
export function esLicenciaPermitida(licencia: string): boolean {
  const compacta = licencia.trim().toUpperCase().replace(/[\s_]+/g, '-')
  if (
    compacta.includes('NC') ||
    compacta.includes('NONCOMMERCIAL') ||
    compacta.includes('NON-COMMERCIAL')
  ) {
    return false
  }
  return /^(?:MIT|ISC|BSD(?:-\d-CLAUSE)?|APACHE-2\.0|CC0(?:-1\.0)?|CC-BY(?:-\d\.\d)?)$/.test(
    compacta,
  )
}
