import { expect, test } from '@playwright/test';
import { startGame, tap } from './start';

test('start position has 12 white and 12 black pieces', async ({ page }) => {
  await startGame(page);
  await expect(page.locator('[data-testid="piece"][data-color="light"]')).toHaveCount(12);
  await expect(page.locator('[data-testid="piece"][data-color="dark"]')).toHaveCount(12);
});

test('1v1 turns alternate between White and Black', async ({ page }) => {
  await startGame(page, { mode: '1v1' });

  await tap(page, 'c3', 'b4');
  await expect(page.locator('[data-testid="piece"][data-square="b4"][data-color="light"]')).toBeVisible();

  await tap(page, 'f6', 'g5');
  await expect(page.locator('[data-testid="piece"][data-square="g5"][data-color="dark"]')).toBeVisible();

  await expect(page.getByTestId('status')).toContainText('White to move.');
});

test('an illegal tap says why, keeps the piece selected, and moves nothing', async ({ page }) => {
  await startGame(page, { mode: '1v1' });

  await tap(page, 'c3');
  // e5 is an empty middle-row square, not a legal destination for c3.
  await tap(page, 'e5');

  await expect(page.getByTestId('tap-feedback')).toHaveText("That piece can't go there.");
  await expect(page.locator('button[data-square="c3"]')).toHaveClass(/selected/);
  await expect(page.locator('[data-testid="piece"][data-square="c3"][data-color="light"]')).toBeVisible();
  await expect(page.locator('[data-testid="piece"][data-square="e5"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="piece"][data-color="light"]')).toHaveCount(12);

  // Still holding c3: the right square plays it. The message goes away by itself.
  await tap(page, 'b4');
  await expect(page.locator('[data-testid="piece"][data-square="b4"][data-color="light"]')).toBeVisible();
  await expect(page.getByTestId('tap-feedback')).toHaveText('', { timeout: 3000 });
});

test("tapping the other side's piece, or a blocked one, says so", async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  await tap(page, 'f6'); // Black's piece, on White's turn
  await expect(page.getByTestId('tap-feedback')).toHaveText("You can't take that piece.");
  await tap(page, 'a1'); // White's own, boxed in at the back
  await expect(page.getByTestId('tap-feedback')).toHaveText("That piece can't move.");
});

test('nfikh: a piece that skipped a capture can be taken, then the taker moves', async ({ page }) => {
  await startGame(page, { mode: '1v1' });

  const play = async (from: string, to: string) => {
    await tap(page, from, to);
    await expect(page.locator(`[data-testid="piece"][data-square="${to}"]`)).toBeVisible();
  };
  await play('c3', 'd4'); // White
  await play('f6', 'e5'); // Black
  // White could take e5 with d4 (d4xf6), but plays elsewhere.
  await play('g3', 'h4');
  await expect(page.getByTestId('status')).toContainText('Black to move.');

  // Black takes d4 by nfikh. Still Black's turn.
  await tap(page, 'd4');
  await expect(page.locator('[data-testid="piece"][data-square="d4"]:not(.captured)')).toHaveCount(0);
  await expect(page.locator('[data-testid="piece"][data-color="light"]:not(.captured)')).toHaveCount(11);
  await expect(page.getByTestId('nfikh-note')).toContainText("Black took White's piece on d4");
  await expect(page.getByTestId('status')).toContainText('Black to move.');

  await tap(page, 'b6', 'a5');
  await expect(page.getByTestId('status')).toContainText('White to move.');
});

test('the home screen sets the board pattern, and Menu goes back to it', async ({ page }) => {
  await startGame(page, { mode: '1v1', board: 'Green' });
  await expect(page.locator('.board')).toHaveAttribute('data-theme', 'green');
  await expect(page.getByTestId('setup-summary')).toHaveText('1v1');

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start game', exact: true })).toBeVisible();
  // The choices are remembered.
  await expect(page.getByRole('group', { name: 'Board pattern' }).getByRole('button', { name: 'Green' })).toHaveAttribute('aria-pressed', 'true');
});

test('the scoreboard counts captures, and the move list names who played', async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  await expect(page.getByTestId('name-light')).toHaveText('White');
  await expect(page.getByTestId('score-light')).toHaveText('0');
  // c3-d4, f6-e5, then White takes e5 (d4xf6).
  await tap(page, 'c3', 'd4');
  await tap(page, 'f6', 'e5');
  await tap(page, 'd4', 'f6');
  await expect(page.getByTestId('score-light')).toHaveText('1');
  await expect(page.getByTestId('move-list')).toContainText('d4xf6');
});

test('taps made while a move is still sliding are all played (issue #32)', async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  // No waiting between taps: the second and third moves are tapped while the first slides.
  await tap(page, 'c3', 'b4', 'f6', 'g5', 'e3', 'f4');
  await expect(page.locator('[data-testid="piece"][data-square="f4"]')).toHaveAttribute('data-color', 'light');
  await expect(page.locator('[data-testid="piece"][data-square="g5"]')).toHaveAttribute('data-color', 'dark');
  await expect(page.getByTestId('status')).toHaveText('Black to move.');
});

test('the move timer skips a turn that runs out (1v1, kept by the browser)', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dama.settings.v1', JSON.stringify({ moveTime: 2 })));
  await startGame(page, { mode: '1v1' });
  await expect(page.getByTestId('timeout-note')).toHaveText('White ran out of time: Black to move. Time-outs in a row: 1 of 3.');
  await expect(page.getByTestId('status')).toHaveText('Black to move.');
});

test('the clocks stay put as captured pieces pile up beside them', async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  const clock = page.getByTestId('clock-light');
  const before = (await clock.boundingBox())!;
  // c3-d4, f6-e5, then White takes e5 (d4xf6): one captured piece beside White's clock.
  await tap(page, 'c3', 'd4');
  await tap(page, 'f6', 'e5');
  await tap(page, 'd4', 'f6');
  await expect(page.getByTestId('score-light')).toHaveText('1');
  const after = (await clock.boundingBox())!;
  expect(Math.round(after.x)).toBe(Math.round(before.x));
  expect(Math.round(after.y)).toBe(Math.round(before.y));
});

test('captured pieces show in the colour they were: White took black ones, Black white ones', async ({ page }) => {
  await startGame(page, { mode: '1v1' });
  // c3-d4, f6-e5, White takes e5 (d4xf6), then Black takes f6 (g7xe5).
  await tap(page, 'c3', 'd4');
  await tap(page, 'f6', 'e5');
  await tap(page, 'd4', 'f6');
  await tap(page, 'g7', 'e5');
  await expect(page.getByTestId('score-dark')).toHaveText('1');
  // The stacks show in the scoreboard on a phone, beside the board on a wide screen.
  const chip = (label: string) => page.locator(`app-captured-stacks[aria-label="${label}"]:visible .chip`).first();
  const lightness = async (label: string) =>
    chip(label).evaluate((el) => {
      // The middle of the chip's gradient, as 0 (black) … 255 (white).
      const colours = [...getComputedStyle(el).backgroundImage.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)];
      const [, r, g, b] = colours[1].map(Number);
      return (r + g + b) / 3;
    });
  expect(await lightness('1 black piece captured')).toBeLessThan(80);
  expect(await lightness('1 white piece captured')).toBeGreaterThan(180);
});
