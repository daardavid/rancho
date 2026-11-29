import { RechazoDeJournal } from './errores'

/**
 * El número que pone el dueño, o vacío.
 *
 * Vacío es «sin alerta». Un entero negativo no es un límite: no se guarda.
 * Un número con fracción tampoco. Cero sí: «más de 0 días» es una elección
 * suya, no un valor que la app ponga sola. El tope es el entero de
 * PostgreSQL: no es una regla del rancho, evita que un número imposible
 * reviente la fila.
 */
export function exigirDias(dias: number | null): number | null {
  if (dias === null) {
    return null
  }
  if (!Number.isInteger(dias) || dias < 0 || dias > 2_147_483_647) {
    throw new RechazoDeJournal('dias_invalidos')
  }
  return dias
}
