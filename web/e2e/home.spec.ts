import { expect, test } from '@playwright/test';
import { startGame } from './start';

test('Quick play starts the last kind of game again in one tap', async ({ page }) => {
  await startGame(page, { mode: 'Vs computer', difficulty: 'Hard', side: 'White' });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();

  await expect(page.getByTestId('quick-setup')).toHaveText('Vs computer · Hard');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('setup-summary')).toHaveText('Vs computer · Hard');
  await expect(page.getByTestId('status')).toHaveText('Your move.');
});

test('a tile opens its setup, and Back returns to the lobby', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('group', { name: 'Opponent' }).getByRole('button', { name: '1v1', exact: true }).click();
  await expect(page.getByRole('heading', { name: '1v1' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Difficulty' })).toHaveCount(0); // nobody to set a level for
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('the app switches to Darija, right to left, and remembers it', async ({ page }) => {
  await page.goto('/');
  // The switch shows the flag of the language in use: the UK's for English, Morocco's for Darija.
  const flag = page.getByRole('button', { name: 'Switch to Darija' }).getByTestId('flag');
  await expect(flag).toHaveAttribute('data-lang', 'en');
  await page.getByRole('button', { name: 'Switch to Darija' }).click();
  await expect(page.getByRole('button', { name: 'Switch to English' }).getByTestId('flag')).toHaveAttribute('data-lang', 'ar');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('button', { name: 'لعب', exact: true })).toBeVisible();

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: 'لعب', exact: true }).click();
  await expect(page.getByTestId('status')).toHaveText('نوبتك.');
  await expect(page.getByRole('navigation', { name: 'شنو تدير' }).getByRole('button', { name: 'رجّع' })).toBeVisible();

  // The board itself never mirrors: a1 is still the bottom-left square.
  const a1 = (await page.locator('button[data-square="a1"]').boundingBox())!;
  const g1 = (await page.locator('button[data-square="g1"]').boundingBox())!;
  expect(a1.x).toBeLessThan(g1.x);

  // And back to English from the More sheet.
  await page.getByRole('button', { name: 'زيد' }).click();
  await page.getByRole('button', { name: 'Switch to English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('status')).toHaveText('Your move.');
});

test('a phone set to Arabic opens in Darija the first time', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'ar-MA' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ضامة');
  await context.close();
});
