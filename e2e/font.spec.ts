import { expect, test } from '@playwright/test';

test('the dyslexia-friendly font can be switched on, survives a reload, and switches off', async ({
  page,
}) => {
  const bodyFont = () => page.evaluate(() => getComputedStyle(document.body).fontFamily);
  await page.goto('/');
  await page.getByTestId('tab_settings').click();
  const toggle = page.getByTestId('dyslexic_font_switch');
  expect(await bodyFont()).toContain('Plus Jakarta Sans');

  await toggle.click();
  expect(await bodyFont()).toContain('OpenDyslexic');
  await expect
    .poll(() => page.evaluate(() => document.fonts.check('16px OpenDyslexic')))
    .toBe(true);

  await page.reload();
  expect(await bodyFont()).toContain('OpenDyslexic');

  await page.getByTestId('tab_settings').click();
  await toggle.click();
  expect(await bodyFont()).toContain('Plus Jakarta Sans');
});
