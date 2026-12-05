import { createHash } from 'node:crypto'

/**
 * Ids reproducibles para la captura emulada.
 *
 * La app usa `crypto.randomUUID()` para sus ids. El simulador necesita que el
 * mismo escenario y la misma semilla produzcan la misma corrida, así que deriva
 * el UUID de una huella SHA-256 de sus partes. El resultado es un UUID v4
 * válido: los contratos lo aceptan y dos corridas iguales mandan los mismos
 * `commandId`, lo que además vuelve idempotente repetir la corrida.
 */
export function uuidDe(...partes: readonly (string | number)[]): string {
  const huella = createHash('sha256').update(partes.join('|')).digest('hex')
  const caracteres = huella.slice(0, 32).split('')
  caracteres[12] = '4'
  const variante = ((Number.parseInt(caracteres[16] ?? '0', 16) & 0x3) | 0x8).toString(16)
  caracteres[16] = variante
  const texto = caracteres.join('')
  return (
    `${texto.slice(0, 8)}-${texto.slice(8, 12)}-${texto.slice(12, 16)}-` +
    `${texto.slice(16, 20)}-${texto.slice(20, 32)}`
  )
}
