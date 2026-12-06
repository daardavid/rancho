import { z } from 'zod'

/**
 * La imagen en grises que come el lector de pantalla.
 *
 * Un byte por píxel, fila por fila de arriba abajo, cero es negro y 255 es
 * blanco. Convertir un cuadro de video o una foto a esto es trabajo del puente
 * o de la app, no del lector
 * ([ADR-021](../../../../docs/architecture/adr/ADR-021-lectura-de-pantalla.md)).
 */

export type ImagenEnGris = {
  readonly ancho: number
  readonly alto: number
  readonly pixeles: Uint8Array
}

const LARGO_MAXIMO_DE_LADO = 8192

export const imagenEnGrisSchema = z
  .strictObject({
    ancho: z
      .number()
      .int('ancho debe ser un entero')
      .min(1, 'ancho debe ser 1 o más')
      .max(LARGO_MAXIMO_DE_LADO, `ancho no puede pasar de ${LARGO_MAXIMO_DE_LADO}`),
    alto: z
      .number()
      .int('alto debe ser un entero')
      .min(1, 'alto debe ser 1 o más')
      .max(LARGO_MAXIMO_DE_LADO, `alto no puede pasar de ${LARGO_MAXIMO_DE_LADO}`),
    pixeles: z.instanceof(Uint8Array, { message: 'pixeles debe ser un Uint8Array en grises' }),
  })
  .superRefine((imagen, contexto) => {
    const esperados = imagen.ancho * imagen.alto
    if (imagen.pixeles.length !== esperados) {
      contexto.addIssue({
        code: 'custom',
        path: ['pixeles'],
        message: `la imagen de ${imagen.ancho}×${imagen.alto} necesita ${esperados} píxeles y trae ${imagen.pixeles.length}`,
      })
    }
  })

/** Igual que `imagenEnGrisSchema`, pero lanza con los problemas juntos. */
export function parsearImagen(valor: unknown): ImagenEnGris {
  const resultado = imagenEnGrisSchema.safeParse(valor)
  if (!resultado.success) {
    const detalle = resultado.error.issues.map((problema) => problema.message).join('; ')
    throw new RangeError(`La imagen no es válida. ${detalle}`)
  }
  return { ancho: resultado.data.ancho, alto: resultado.data.alto, pixeles: resultado.data.pixeles }
}

/** El gris de un píxel redondeado a su vecino más cercano; la coordenada se recorta al borde. */
export function grisEn(imagen: ImagenEnGris, x: number, y: number): number {
  const px = Math.min(imagen.ancho - 1, Math.max(0, Math.round(x)))
  const py = Math.min(imagen.alto - 1, Math.max(0, Math.round(y)))
  return imagen.pixeles[py * imagen.ancho + px] ?? 0
}
