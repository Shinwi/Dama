import { expect, Page, test } from '@playwright/test';
import { startGame } from './start';

type Pieces = { light?: string[]; dark?: string[]; lightKings?: string[]; darkKings?: string[] };

/** Dev builds only: the game jumps to these pieces, your move (see GameService's damaTest). */
async function position(page: Page, pieces: Pieces, quietMoves = 0): Promise<void> {
  await page.evaluate(
    ([p, q]) => (window as unknown as { damaTest: { position(p: Pieces, q: number): void } }).damaTest.position(p, q),
    [pieces, quietMoves] as const,
  );
}

/** Dev builds only: the fight (tested in src/fight) skips to its end. */
async function endDuel(page: Page, winner: 'light' | 'dark' | null): Promise<void> {
  await page.evaluate((w) => (window as unknown as { damaTest: { endDuel(w: string | null): void } }).damaTest.endDuel(w), winner);
}

const duelButton = (page: Page) => page.getByRole('navigation').getByRole('button', { name: 'Duel' });

test('no duel at the start of a game', async ({ page }) => {
  await startGame(page);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(duelButton(page)).toHaveCount(0);
});

test('one king left against four men: you may call a duel, and Not now keeps playing', async ({ page }) => {
  await startGame(page);
  await position(page, { lightKings: ['c3'], dark: ['b6', 'd6', 'f6', 'h6'] });
  await duelButton(page).click();
  const offer = page.getByRole('dialog', { name: 'Duel the computer?' });
  await expect(offer).toContainText('Your 1 king against its 4 men');
  await expect(offer).toContainText('Lose: you lose double.');
  await expect(offer.getByRole('button', { name: 'Fight!' })).toBeFocused();
  await offer.getByRole('button', { name: 'Not now' }).click();
  await expect(offer).toBeHidden();
  await expect(page.getByTestId('status')).toHaveText('Your move.');
});

test('the duel opens with both life bars full and a countdown; winning it from behind wins the game', async ({ page }) => {
  await startGame(page);
  await position(page, { lightKings: ['c3'], dark: ['b6', 'd6', 'f6', 'h6'] });
  await duelButton(page).click();
  await page.getByRole('button', { name: 'Fight!' }).click();

  const duel = page.getByRole('dialog', { name: 'Duel' });
  await expect(duel.getByRole('meter', { name: 'You: 100% health' })).toBeVisible();
  await expect(duel.getByRole('meter', { name: 'Computer: 100% health' })).toBeVisible();
  await expect(duel.getByTestId('duel-banner')).toHaveText(/^[123]$/);
  for (const name of ['Move left', 'Move right', 'Jump', 'Punch', 'Kick', 'Block']) {
    await expect(duel.getByRole('button', { name })).toBeVisible();
  }
  await expect(duel.getByTestId('duel-banner')).toHaveText('Fight!');

  await endDuel(page, 'light');
  await expect(duel).toBeHidden();
  const over = page.getByTestId('game-over');
  await expect(over.getByRole('heading')).toHaveText('You win!');
  await expect(over).toContainText('Won in a duel.');
  await expect(over.getByTestId('stake')).toHaveCount(0);
  // The game is over: the board takes no more moves, and no more duels.
  await expect(duelButton(page)).toHaveCount(0);
});

test('winning a duel you were favourite for wins double', async ({ page }) => {
  await startGame(page);
  await position(page, { light: ['a1', 'c1', 'e1', 'g1'], darkKings: ['h8'] });
  await duelButton(page).click();
  await expect(page.getByRole('dialog', { name: 'Duel the computer?' })).toContainText('Win: double.');
  await page.getByRole('button', { name: 'Fight!' }).click();
  await endDuel(page, 'light');
  const over = page.getByTestId('game-over');
  await expect(over.getByRole('heading')).toHaveText('You win! ×2');
  await expect(over).toContainText('Won in a duel: double!');
});

test('a long quiet game can be settled by a duel too, at even stakes', async ({ page }) => {
  await startGame(page);
  await position(page, { light: ['a1', 'c1', 'e1'], dark: ['b8', 'd8', 'f8'] }, 30);
  await duelButton(page).click();
  await expect(page.getByRole('dialog', { name: 'Duel the computer?' })).toContainText('Win or lose: a normal game.');
  await page.getByRole('button', { name: 'Fight!' }).click();
  await endDuel(page, null);
  await expect(page.getByTestId('game-over').getByRole('heading')).toHaveText('Draw');
});

test('on a laptop the keys fight: the arrow walks you toward the computer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keys are for laptops');
  await startGame(page);
  await position(page, { lightKings: ['c3'], dark: ['b6', 'd6', 'f6', 'h6'] });
  await duelButton(page).click();
  await page.getByRole('button', { name: 'Fight!' }).click();
  const duel = page.getByRole('dialog', { name: 'Duel' });
  await expect(duel).toContainText('Keys: ← → move');
  await expect(duel.getByTestId('duel-banner')).toHaveText('Fight!');
  await page.keyboard.down('ArrowRight');
  // The Move right button shows it's held, as when a thumb is on it.
  await expect(duel.getByRole('button', { name: 'Move right' })).toHaveClass(/down/);
  await page.keyboard.up('ArrowRight');
});
