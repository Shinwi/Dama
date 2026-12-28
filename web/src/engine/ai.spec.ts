import { describe, expect, it } from 'vitest';
import { chooseMove, chooseTurn, DIFFICULTIES, Difficulty, normalizeDifficulty } from './ai';
import { boardFrom, createInitialBoard, mirrorBoard, parseSquare, squareName } from './board';
import { generateLegalMoves } from './moves';
import { LIGHT } from './types';

function fixedRng(values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

function seededRng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('chooseMove', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty} always returns a legal move from the opening position`, () => {
      const board = createInitialBoard();
      const move = chooseMove(board, LIGHT, {
        difficulty,
        strictMode: false,
        rng: fixedRng([0.9, 0.1, 0.4, 0.6]),
        timeBudgetMs: 50,
      });
      const legal = generateLegalMoves(board, LIGHT, false);
      expect(move).not.toBeNull();
      expect(legal).toContainEqual(move);
    });
  }

  it('returns null when there is no legal move', () => {
    const board = boardFrom({ light: ['a7'], dark: ['b8'] });
    const move = chooseMove(board, LIGHT, { difficulty: 'beginner', strictMode: false });
    expect(move).toBeNull();
  });

  it('plays the only legal move immediately without consulting rng', () => {
    const board = boardFrom({ light: ['a3'], dark: ['b4'] }); // a3xc5 is the only move
    const move = chooseMove(board, LIGHT, {
      difficulty: 'very-hard',
      strictMode: false,
      rng: () => {
        throw new Error('rng should not be called with a single legal move');
      },
    });
    expect(move?.captures).toHaveLength(1);
  });

  // Light has one man at e5. Moving it to d6 hangs it to Dark's c7 man
  // (c7xe5: Dark captures forward, down the board, landing on the now-empty e5). Moving to
  // f6 is safe. The stronger levels must not choose the losing move, in this position or its
  // left-right mirror (so an asymmetric direction bug can't pass by luck). Intermediate makes
  // the odd careless move on purpose, so it is checked over many seeds instead (below).
  for (const difficulty of ['hard', 'very-hard'] as Difficulty[]) {
    it(`${difficulty} does not hang its only piece`, () => {
      const board = boardFrom({ light: ['e5'], dark: ['c7'] });
      const move = chooseMove(board, LIGHT, { difficulty, strictMode: false, timeBudgetMs: 200 });
      expect(move?.to).toBe(parseSquare('f6'));
    });

    it(`${difficulty} does not hang its only piece (mirrored position)`, () => {
      // Mirroring flips files: e5/c7 -> d5/f7, and the safe target f6 -> c6.
      const board = mirrorBoard(boardFrom({ light: ['e5'], dark: ['c7'] }));
      const move = chooseMove(board, LIGHT, { difficulty, strictMode: false, timeBudgetMs: 200 });
      expect(move?.to).toBe(parseSquare('c6'));
    });
  }

  it('mistakes get rarer as the level goes up', () => {
    // Over the same 200 seeds, count how often each level hangs its only piece.
    const board = boardFrom({ light: ['e5'], dark: ['c7'] });
    const blunders = (difficulty: Difficulty) => {
      let count = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const move = chooseMove(board, LIGHT, { difficulty, strictMode: false, rng: seededRng(seed) });
        if (move?.to === parseSquare('d6')) count++;
      }
      return count;
    };
    const beginner = blunders('beginner');
    const easy = blunders('easy');
    const intermediate = blunders('intermediate');
    expect(beginner).toBeGreaterThan(easy);
    expect(easy).toBeGreaterThan(intermediate);
    expect(intermediate).toBeLessThan(20); // 4% careless moves, and only half of those hang it
  });

  // Flying kings make each extra search depth very expensive: before the clock was checked
  // inside the search, this position took ~1.7s against a 300ms budget.
  it('very-hard stays close to its time budget, even with many kings', () => {
    const board = boardFrom({
      lightKings: ['a1', 'c1', 'e1', 'g1'],
      darkKings: ['b8', 'd8', 'f8', 'h8'],
    });
    const start = Date.now();
    const move = chooseMove(board, LIGHT, {
      difficulty: 'very-hard',
      strictMode: false,
      timeBudgetMs: 300,
    });
    const elapsed = Date.now() - start;

    expect(generateLegalMoves(board, LIGHT, false)).toContainEqual(move);
    expect(elapsed).toBeLessThan(450);
  });

  it('very-hard still searches past depth 1 when there is time', () => {
    // With a generous budget it must find the safe move that needs a deeper look (see above).
    const board = boardFrom({ light: ['e5'], dark: ['c7'] });
    const move = chooseMove(board, LIGHT, {
      difficulty: 'very-hard',
      strictMode: false,
      timeBudgetMs: 1000,
    });
    expect(move?.to).toBe(parseSquare('f6'));
  });
});

describe('variety: no level plays the same way every time', () => {
  for (const difficulty of DIFFICULTIES) {
    it(`${difficulty} opens with different moves from game to game`, () => {
      const board = createInitialBoard();
      const openings = new Set<string>();
      for (let seed = 1; seed <= 30; seed++) {
        const move = chooseMove(board, LIGHT, {
          difficulty,
          strictMode: false,
          rng: seededRng(seed),
          timeBudgetMs: 40,
        });
        openings.add(`${squareName(move!.from)}-${squareName(move!.to)}`);
      }
      expect(openings.size).toBeGreaterThanOrEqual(3);
    }, 20_000);
  }
});

describe('nfikh at the weaker levels', () => {
  it('beginner sometimes misses the chance to take a piece by nfikh; very-hard never does', () => {
    // Dark skipped a capture with h6: taking it by nfikh is clearly best.
    const board = boardFrom({ light: ['a1', 'c1'], dark: ['h6', 'h8'] });
    const forfeitable = [parseSquare('h6')];
    let beginnerMissed = 0;
    let veryHardMissed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const beginner = chooseTurn(board, LIGHT, forfeitable, { difficulty: 'beginner', strictMode: false, rng: seededRng(seed) });
      if (beginner?.nfikh === null) beginnerMissed++;
      const veryHard = chooseTurn(board, LIGHT, forfeitable, {
        difficulty: 'very-hard',
        strictMode: false,
        rng: seededRng(seed),
        timeBudgetMs: 30,
      });
      if (veryHard?.nfikh === null) veryHardMissed++;
    }
    expect(beginnerMissed).toBeGreaterThan(5);
    expect(veryHardMissed).toBe(0);
  });
});

describe('normalizeDifficulty', () => {
  it('keeps the five levels and maps the old saved names', () => {
    for (const d of DIFFICULTIES) expect(normalizeDifficulty(d)).toBe(d);
    expect(normalizeDifficulty('novice')).toBe('intermediate');
    expect(normalizeDifficulty('very-good')).toBe('very-hard');
    expect(normalizeDifficulty(undefined)).toBe('intermediate');
  });
});
