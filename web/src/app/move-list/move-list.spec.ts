import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { parseSquare } from '../../engine/board';
import { createInitialState, legalMoves } from '../../engine/game';
import { moveNotation } from '../../engine/moves';
import { DARK, LIGHT } from '../../engine/types';
import { Ply } from '../game/game-controller';
import { MoveList, plyNotation } from './move-list';

const move = (notation: string) => {
  // Any legal opening move will do for the list's text; these all are.
  return legalMoves(createInitialState()).find((m) => moveNotation(m) === notation)!;
};

describe('MoveList', () => {
  it('numbers the moves in White/Black pairs, under who played them', async () => {
    TestBed.configureTestingModule({ imports: [MoveList], providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(MoveList);
    const plies: Ply[] = [
      { side: LIGHT, nfikh: null, move: move('c3-b4') },
      { side: DARK, nfikh: null, move: null },
      { side: LIGHT, nfikh: null, move: move('e3-d4') },
    ];
    fixture.componentRef.setInput('plies', plies);
    fixture.componentRef.setInput('names', { light: 'You', dark: 'Opponent' });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()));
    expect(rows).toEqual([
      ['1', 'c3-b4', 'out of time'],
      ['2', 'e3-d4', ''],
    ]);
    expect([...el.querySelectorAll('th')].map((th) => th.textContent?.trim())).toEqual(['#', 'You', 'Opponent']);
    expect(el.querySelector('[data-testid="move-summary"]')?.textContent?.trim()).toBe('2. You e3-d4');
  });

  it('writes an nfikh before the move that follows it', () => {
    expect(plyNotation({ side: DARK, nfikh: parseSquare('d6'), move: null })).toBe('nfikh d6, out of time');
    expect(plyNotation({ side: LIGHT, nfikh: parseSquare('d6'), move: move('c3-b4') })).toBe('nfikh d6, c3-b4');
  });
});
