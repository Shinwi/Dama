import { expect, test } from '@playwright/test';
import { startGame, tap } from './start';

// Records every vibration the page asks for (Chromium has the API; phones running Android
// actually buzz). Set before the app loads.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { vibrations: unknown[] }).vibrations = calls;
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p: unknown) => (calls.push(p), true) });
  });
});

const vibrations = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { vibrations: unknown[] }).vibrations);

test('your move gives a short buzz; a refused tap a double one', async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  await tap(page, 'c3');
  await tap(page, 'd4');
  await expect.poll(() => vibrations(page)).toEqual([[12]]);

  await tap(page, 'd4'); // Black to move: not White's turn
  await expect.poll(() => vibrations(page)).toEqual([[12], [15, 40, 15]]);
});

test('Vibration can be switched off in More, and stays off', async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const toggle = page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Vibration' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await tap(page, 'c3');
  await tap(page, 'd4');
  await expect(page.locator('[data-testid="piece"][data-square="d4"]')).toHaveCount(1);
  expect(await vibrations(page)).toEqual([]);

  await page.reload();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Vibration' })).toHaveAttribute('aria-pressed', 'false');
});

test('with reduced motion, moves still play out and nothing is left animating', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startGame(page, { mode: '1v1' });
  await tap(page, 'c3');
  await tap(page, 'd4');
  await expect(page.getByTestId('status')).toHaveText('Black to move.');
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
});
