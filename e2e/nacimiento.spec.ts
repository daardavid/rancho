import { expect, test } from '@playwright/test'

import { abrirAlta, entrarAlHato, guardarAlta, irA, nombreUnico } from './ayudas'

/**
 * Un nacimiento crea la cría y la filiación juntas.
 *
 * La madre viene de su ficha. El padre se puede buscar o anotar de fuera, y
 * su certeza no viene marcada. Si hay un solo toro, «Inferido: único toro» se
 * ofrece como atajo y tampoco viene marcado.
 *
 * El nacimiento se abre desde el menú ☰ del encabezado, que es el mismo en las
 * cuatro pestañas.
 */
test('el nacimiento deja la cría en la familia de la vaca', async ({ page }) => {
  await entrarAlHato(page)

  await page.getByRole('button', { name: 'Menú' }).click()
  await page.getByRole('button', { name: 'Registrar nacimiento' }).click()
  await expect(page.getByRole('heading', { name: 'Nacimiento' })).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('heading', { name: 'Hato', exact: true })).toBeVisible()

  const toro = nombreUnico('Toro')
  const vaca = nombreUnico('Vaca')

  await abrirAlta(page)
  await page.getByLabel('Nombre o seña').fill(toro)
  await page.getByRole('radio', { name: 'Toro' }).check()
  await guardarAlta(page)
  await expect(page.getByRole('heading', { name: toro })).toBeVisible()

  await irA(page, 'Hato')
  await abrirAlta(page)
  await page.getByLabel('Nombre o seña').fill(vaca)
  await page.getByRole('radio', { name: 'Vaca' }).check()
  await guardarAlta(page)
  await expect(page.getByRole('heading', { name: vaca })).toBeVisible()

  await page.getByRole('button', { name: 'Registrar nacimiento' }).click()
  await expect(page.getByRole('heading', { name: 'Nacimiento' })).toBeVisible()
  // La madre viene elegida desde su ficha: se ve su nombre y «Quitar».
  // El buscador queda escondido hasta quitarla.
  await expect(page.getByText(vaca, { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quitar' })).toBeVisible()
  await expect(page.getByLabel('Buscar la madre')).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'La vi' })).not.toBeChecked()
  await page.getByRole('button', { name: 'Registrar nacimiento' }).click()
  await expect(page.getByRole('alert')).toContainText('viste a la madre')

  await page.getByRole('radio', { name: 'La vi' }).check()

  // El padre se puede elegir siempre. La certeza no viene marcada. El atajo
  // de único toro solo está si hay uno, y tampoco viene marcado. Dejarlo así
  // guarda «No sé».
  await expect(page.getByLabel('Buscar el padre')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Toro de fuera' })).toBeVisible()
  const certezaPadre = page.getByRole('radiogroup', { name: 'Certeza del padre' })
  await expect(certezaPadre.getByRole('radio', { name: 'Lo vi' })).not.toBeChecked()
  await expect(certezaPadre.getByRole('radio', { name: 'Inferido' })).not.toBeChecked()
  await expect(certezaPadre.getByRole('radio', { name: 'No sé' })).not.toBeChecked()
  const atajo = page.getByRole('button', { name: /Inferido: único toro/ })
  if ((await atajo.count()) > 0) {
    await expect(atajo).toHaveAttribute('aria-pressed', 'false')
  }

  await page.getByRole('button', { name: 'Registrar nacimiento' }).click()
  await expect(page.getByRole('heading', { name: 'Familia' })).toBeVisible()
  await expect(page.getByText(`La vi · ${vaca}`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Registrar nacimiento' })).toHaveCount(0)

  await irA(page, 'Hato')
  await page.getByRole('button', { name: new RegExp(vaca) }).click()
  await expect(page.getByRole('heading', { name: vaca })).toBeVisible()
  await expect(page.getByText('Como madre · La vi')).toBeVisible()
})
