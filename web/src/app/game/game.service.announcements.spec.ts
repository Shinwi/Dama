import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { boardFrom, parseSquare } from '../../engine/board';
import { generateLegalMoves } from '../../engine/moves';
import { DARK, LIGHT, Move } from '../../engine/types';
import { defaultSettings } from './game-controller';
import { describeMove, GameService } from './game.service';

function move(pieces: Parameters<typeof boardFrom>[0], side: typeof LIGHT | typeof DARK, to: string): Move {
  const found = generateLegalMoves(boardFrom(pieces), side, false).find((m) => m.to === parseSquare(to));
  if (!found) throw new Error(`no move to ${to}`);
  return found;
}

describe('describeMove', () => {
  const vsComputer = { ...defaultSettings(), mode: 'computer' as const, playerSide: LIGHT };

  it('says "You" for the player and "Computer" for the computer', () => {
    expect(describeMove(move({ light: ['b4'] }, LIGHT, 'a5'), vsComputer)).toBe('You played b4 to a5.');
    expect(describeMove(move({ dark: ['c7'] }, DARK, 'b6'), vsComputer)).toBe('Computer played c7 to b6.');
  });

  it('spells out a multi-jump and how many it took', () => {
    const chain = move({ light: ['c3'], dark: ['d4', 'd6'] }, LIGHT, 'c7');
    expect(describeMove(chain, vsComputer)).toBe('You played c3 takes e5 takes c7, 2 pieces captured.');
  });

  it('mentions a captured king and a promotion', () => {
    const kingTaken = move({ light: ['e5'], darkKings: ['f6'] }, LIGHT, 'g7');
    expect(describeMove(kingTaken, vsComputer)).toBe('You played e5 takes g7, a king captured.');

    const toLastRow = move({ light: ['b7'] }, LIGHT, 'a8');
    expect(describeMove(toLastRow, vsComputer)).toBe('You played b7 to a8, promoted to king.');
  });

  it('names the side in 1v1', () => {
    const pvp = { ...defaultSettings(), mode: 'pvp' as const };
    expect(describeMove(move({ dark: ['c7'] }, DARK, 'b6'), pvp)).toBe('Black played c7 to b6.');
  });
});

describe('GameService announcements', () => {
  let service: GameService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    service = TestBed.inject(GameService);
    // The test plays the moves itself; the computer answers at once, with no move.
    (service as unknown as { ai: unknown }).ai = { chooseTurn: async () => null };
  });

  it('announces the player move, then Undo and New game', async () => {
    service.tapSquare(parseSquare('c3'));
    service.tapSquare(parseSquare('b4'));
    TestBed.tick();
    expect(service.announcement()).toBe('You played c3 to b4.');

    service.boardSettled();
    await new Promise((resolve) => setTimeout(resolve));
    service.undo();
    expect(service.announcement()).toBe('Your last move was taken back.');

    service.newGame();
    expect(service.announcement()).toBe('New game.');
  });
});
