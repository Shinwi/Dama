import { Page } from '@playwright/test';

export interface Setup {
  mode?: 'Vs computer' | '1v1';
  difficulty?: 'Beginner' | 'Easy' | 'Intermediate' | 'Hard' | 'Very hard';
  side?: 'White' | 'Black';
  board?: 'Classic' | 'Wood' | 'Green';
}

/** Opens the app and starts a game from the home screen: an opponent tile, the setup, Start game. */
export async function startGame(page: Page, setup: Setup = {}): Promise<void> {
  await page.goto('/');
  const group = (name: string) => page.getByRole('group', { name });
  // The lobby's tile for the opponent opens the setup (Vs computer when the test doesn't say).
  await group('Opponent').getByRole('button', { name: setup.mode ?? 'Vs computer', exact: true }).click();
  if (setup.difficulty) await group('Difficulty').getByRole('button', { name: setup.difficulty, exact: true }).click();
  if (setup.side) await group('Play as').getByRole('button', { name: setup.side, exact: true }).click();
  if (setup.board) await group('Board pattern').getByRole('button', { name: setup.board, exact: true }).click();
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
}

/** Taps squares in order, e.g. tap(page, 'c3', 'b4') plays c3-b4. */
export async function tap(page: Page, ...squares: string[]): Promise<void> {
  for (const square of squares) await page.locator(`button[data-square="${square}"]`).click();
}
