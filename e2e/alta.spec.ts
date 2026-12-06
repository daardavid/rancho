import { expect, test } from '@playwright/test'

import {
  abrirAlta,
  abrirMasDatos,
  darDeAltaConNombre,
  darDeAltaSinSaber,
  entrarAlHato,
  guardarAlta,
  irA,
  nombreUnico,
} from './ayudas'

/**
 * Dar de alta un animal con todo en «No sé».
 *
 * Lo que protege es la verdad del rancho: lo único que se crea es la identidad
 * interna del animal. Nombre, sexo, categoría, tenencia y participación quedan
 * desconocidos y se ven como «No sé», no como un error ni como un dato
 * inventado ([UX-04](../../docs/product/ux-principles.md)).
 */
test('con todo en «No sé» el animal existe y la ficha no inventa nada', async ({ page }) => {
  await entrarAlHato(page)
  await darDeAltaSinSaber(page)

  await expect(page.getByRole('heading', { name: 'Qué se sabe' })).toBeVisible()

  const datos = page.locator('.datos')
  await expect(datos).toContainText('Sin nombre o seña')
  await expect(datos).toContainText('No sé')

  // Nada de esto se inventó: no hay nota del arreglo y no hay parte calculada.
  await expect(datos).not.toContainText('Nota del arreglo')
  await expect(page.getByText('%')).toHaveCount(0)

  // Y el alta quedó asentada: el hato la trae al volver a pedirla.
  const animales = await page.evaluate(async () => {
    const respuesta = await fetch('/api/animals')
    return (await respuesta.json()) as { animales: { nombre: string | null }[] }
  })
  expect(animales.animales.some((animal) => animal.nombre === null)).toBe(true)
})

test('«No sé» se pinta como una opción y no como un error', async ({ page }) => {
  await entrarAlHato(page)
  await abrirAlta(page)

  // Las tres preguntas de un toque vienen contestadas con «No sé», que es lo
  // que se ve marcado: el tipo, el sexo y la tenencia.
  await expect(
    page.getByRole('radiogroup', { name: '¿Qué es?' }).getByRole('radio', { name: 'No sé' }),
  ).toBeChecked()
  await expect(
    page.getByRole('radiogroup', { name: 'Sexo' }).getByRole('radio', { name: 'No sé' }),
  ).toBeChecked()
  await expect(
    page.getByRole('radiogroup', { name: '¿De quién es?' }).getByRole('radio', { name: 'No sé' }),
  ).toBeChecked()

  // Ninguna se marca como inválida.
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
  await expect(page.locator('.campo__error')).toHaveCount(0)

  await guardarAlta(page)
  await expect(page.getByRole('heading', { name: 'Sin nombre o seña' })).toBeVisible()
})

test('«a la parte» es una tenencia con nota verbal y no calcula ninguna parte', async ({ page }) => {
  await entrarAlHato(page)
  await abrirAlta(page)

  await page.getByRole('radio', { name: 'A la parte' }).check()

  // La nota del arreglo vive en «Más datos», con lo que se captura poco.
  await abrirMasDatos(page)
  await page.getByLabel('Nota del arreglo').fill('Arreglo verbal con el vecino, sin papeles.')

  await guardarAlta(page)
  await expect(page.getByRole('heading', { name: 'Sin nombre o seña' })).toBeVisible()

  const datos = page.locator('.datos')
  await expect(datos).toContainText('A la parte')
  await expect(datos).toContainText('Arreglo verbal con el vecino, sin papeles.')
  // La nota es lo que hay; ningún porcentaje se deriva de ella (`OQ-OWN-001`).
  await expect(datos).not.toContainText('%')
})

test('el arete del alta queda puesto en la ficha como su propio hecho', async ({ page }) => {
  await entrarAlHato(page)
  await abrirAlta(page)

  const nombre = nombreUnico('Becerro con arete')
  const arete = `MX-${String(Date.now()).slice(-7)}`

  await page.getByLabel('Nombre o seña').fill(nombre)
  // El arete se escribe con el teclado numérico, como lo trae el animal.
  const campoDelArete = page.getByLabel('Arete SINIIGA')
  await expect(campoDelArete).toHaveAttribute('inputmode', 'numeric')
  await campoDelArete.fill(arete)
  await guardarAlta(page)

  await expect(page.getByRole('heading', { name: nombre })).toBeVisible()
  // El arete puesto se ve arriba, entre las etiquetas de la ficha.
  await expect(page.getByText(`SINIIGA ${arete}`).first()).toBeVisible()
})

test('«Guardar y dar de alta otro» deja el formulario listo y guarda dos animales', async ({
  page,
}) => {
  await entrarAlHato(page)
  await abrirAlta(page)

  const primero = nombreUnico('Becerro Lote A')
  const segundo = nombreUnico('Becerro Lote B')

  await page.getByLabel('Nombre o seña').fill(primero)
  await page.getByRole('radio', { name: 'Becerro' }).check()
  await page.getByRole('radio', { name: 'Del rancho' }).check()
  await page.getByRole('button', { name: 'Guardar y dar de alta otro' }).click()

  // Sigue en el alta, con el formulario vacío y el aviso de lo que se guardó.
  await expect(page.getByRole('heading', { name: 'Nuevo animal' })).toBeVisible()
  await expect(page.getByLabel('Nombre o seña')).toHaveValue('')
  // El tipo y la tenencia se conservan: en un lote casi siempre se repiten.
  await expect(page.getByRole('radio', { name: 'Becerro' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Del rancho' })).toBeChecked()

  await page.getByLabel('Nombre o seña').fill(segundo)
  await page.getByRole('button', { name: 'Guardar y dar de alta otro' }).click()
  await expect(page.getByLabel('Nombre o seña')).toHaveValue('')

  // Los dos quedaron en el rancho y se distinguen por su nombre.
  await irA(page, 'Hato')
  await page.getByLabel('Buscar').fill(primero)
  await expect(page.getByRole('button', { name: new RegExp(primero) })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(segundo) })).toBeHidden()

  await page.getByLabel('Buscar').fill(segundo)
  await expect(page.getByRole('button', { name: new RegExp(segundo) })).toBeVisible()
})

test('el aviso de guardado no mueve los botones de sexo bajo el dedo', async ({ page }) => {
  await entrarAlHato(page)
  await abrirAlta(page)

  await page.getByLabel('Nombre o seña').fill(nombreUnico('Becerro que no brinca'))
  await page.getByRole('button', { name: 'Guardar y dar de alta otro' }).click()

  // El aviso sigue visible y anunciado: es la confirmación de lo que se guardó.
  const aviso = page.getByRole('status')
  await expect(aviso).toBeVisible()
  await expect(aviso).toContainText('Ahora el siguiente')

  // Cada radio cubre su opción completa, así que su caja es el blanco que
  // toca el dueño.
  const vaca = page.getByRole('radio', { name: 'Vaca' })
  const toro = page.getByRole('radio', { name: 'Toro' })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const antes = { vaca: await vaca.boundingBox(), toro: await toro.boundingBox() }
  expect(antes.vaca).not.toBeNull()
  expect(antes.toro).not.toBeNull()
  const desplazamiento = await page.evaluate(() => window.scrollY)

  // La primera letra del siguiente animal hace desaparecer el aviso, como
  // antes; lo que cambia es que ya no mueve nada de sitio.
  await page.getByLabel('Nombre o seña').pressSequentially('B')
  await expect(aviso).toHaveCount(0)

  expect(await vaca.boundingBox()).toEqual(antes.vaca)
  expect(await toro.boundingBox()).toEqual(antes.toro)
  // La pantalla tampoco se desplazó: lo que se movió, si algo, fue el aviso.
  expect(await page.evaluate(() => window.scrollY)).toBe(desplazamiento)
})

test('el hato busca por nombre y lo encuentra', async ({ page }) => {
  await entrarAlHato(page)
  const nombre = nombreUnico('Becerro de la Loma')
  await darDeAltaConNombre(page, nombre)

  await irA(page, 'Hato')
  await page.getByLabel('Buscar').fill(nombre.toLowerCase())
  await expect(page.getByRole('button', { name: new RegExp(nombre) })).toBeVisible()

  await page.getByLabel('Buscar').fill('ningun-animal-se-llama-asi')
  await expect(page.getByRole('heading', { name: 'Ningún animal coincide' })).toBeVisible()
})

test('el alta guarda dos animales distintos y el hato cuenta a los dos', async ({ page }) => {
  await entrarAlHato(page)
  const primero = nombreUnico('Animal Uno')
  const segundo = nombreUnico('Animal Dos')

  await darDeAltaConNombre(page, primero)
  await irA(page, 'Hato')
  await darDeAltaConNombre(page, segundo)

  await irA(page, 'Hato')
  await page.getByLabel('Buscar').fill(primero)
  await expect(page.getByRole('button', { name: new RegExp(primero) })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(segundo) })).toBeHidden()

  await page.getByLabel('Buscar').fill(segundo)
  await expect(page.getByRole('button', { name: new RegExp(segundo) })).toBeVisible()
})
