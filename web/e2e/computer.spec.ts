import { expect, test } from '@playwright/test';
import { startGame, tap } from './start';

test('vs computer (Beginner), the computer replies', async ({ page }) => {
  await startGame(page, { mode: 'Vs computer', difficulty: 'Beginner', side: 'White' });

  await tap(page, 'c3', 'b4');

  // The computer (Black) should reply and hand the turn back to White.
  await expect(page.getByTestId('status')).toContainText('Your move.', { timeout: 10_000 });
  await expect(page.locator('[data-testid="piece"][data-color="dark"]')).toHaveCount(12);
  await expect(page.locator('[data-testid="piece"][data-color="light"]')).toHaveCount(12);
});

test('undo restores the starting position', async ({ page }) => {
  await startGame(page, { mode: 'Vs computer', difficulty: 'Beginner', side: 'White' });

  await tap(page, 'c3', 'b4');
  await expect(page.getByTestId('status')).toContainText('Your move.', { timeout: 10_000 });

  await page.getByRole('button', { name: 'Undo', exact: true }).click();

  await expect(page.locator('[data-testid="piece"][data-square="c3"][data-color="light"]')).toBeVisible();
  await expect(page.locator('[data-testid="piece"][data-square="b4"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="piece"][data-color="light"]')).toHaveCount(12);
  await expect(page.locator('[data-testid="piece"][data-color="dark"]')).toHaveCount(12);
});

test('playing Black makes the computer open', async ({ page }) => {
  await startGame(page, { mode: 'Vs computer', side: 'Black' });

  // The computer plays White and should move without any input from us.
  await expect(page.getByTestId('status')).toContainText('Your move.', { timeout: 10_000 });
  await expect(page.locator('[data-testid="piece"][data-color="light"]')).toHaveCount(12);
  await expect(page.locator('[data-testid="piece"][data-color="dark"]')).toHaveCount(12);
});

test('the board stays put while messages come and go (the computer thinking, captures)', async ({ page }) => {
  await startGame(page, { difficulty: 'Beginner' });
  const board = page.locator('.board-wrap');
  const top = async () => (await board.boundingBox())!.y;
  const start = await top();
  const seen = new Set<number>();
  // Sample the board's position through a few moves, while "Computer is thinking…" shows and goes.
  for (const [from, to] of [
    ['c3', 'b4'],
    ['e3', 'f4'],
    ['g3', 'h4'],
  ]) {
    await page.locator(`button[data-square="${from}"]`).click();
    await page.locator(`button[data-square="${to}"]`).click().catch(() => {}); // the computer may have blocked it
    for (let i = 0; i < 10; i++) {
      seen.add(Math.round(await top()));
      await page.waitForTimeout(50);
    }
    await expect(page.getByTestId('status')).toHaveText('Your move.');
  }
  expect([...seen]).toEqual([Math.round(start)]);
});
