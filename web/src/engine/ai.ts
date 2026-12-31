import { BOARD_SIZE, colOf, isKing, rowOf } from './board';
import { applyMove, forfeitableAfter, generateLegalMoves, removePiece } from './moves';
import { BoardArray, LIGHT, Move, Side, Turn } from './types';

/** From weakest to strongest. Every level is meant to be beatable, and none plays the same game twice. */
export type Difficulty = 'beginner' | 'easy' | 'intermediate' | 'hard' | 'very-hard';

export const DIFFICULTIES: readonly Difficulty[] = ['beginner', 'easy', 'intermediate', 'hard', 'very-hard'];

/** Settings saved before the five levels existed still load. */
export function normalizeDifficulty(value: unknown): Difficulty {
  if (typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value)) return value as Difficulty;
  if (value === 'novice') return 'intermediate';
  if (value === 'very-good') return 'very-hard';
  return 'intermediate';
}

/**
 * How each level plays. The search depth (or time) sets how far ahead it looks; the rest makes
 * it human and varied:
 * - `randomChance`: how often it plays a careless move picked at random (it may hang a piece or
 *   miss a capture), as a beginner does;
 * - `forgetNfikh`: how often it doesn't notice that it may take a piece by nfikh;
 * - `noise`: random points added to each move's score, so it misjudges close positions;
 * - `window`: any move within this many points of the best one may be played, so the strong
 *   levels still vary their games without making real mistakes.
 * 100 points = one man.
 */
interface LevelStyle {
  depth?: number;
  timeMs?: number;
  maxDepth?: number;
  randomChance: number;
  forgetNfikh: number;
  noise: number;
  window: number;
}

const LEVELS: Record<Difficulty, LevelStyle> = {
  beginner: { depth: 1, randomChance: 0.4, forgetNfikh: 0.6, noise: 150, window: 0 },
  easy: { depth: 2, randomChance: 0.15, forgetNfikh: 0.3, noise: 70, window: 0 },
  intermediate: { depth: 4, randomChance: 0.04, forgetNfikh: 0.1, noise: 25, window: 0 },
  hard: { timeMs: 250, maxDepth: 6, randomChance: 0, forgetNfikh: 0, noise: 0, window: 12 },
  'very-hard': { timeMs: 500, maxDepth: 10, randomChance: 0, forgetNfikh: 0, noise: 0, window: 4 },
};

export interface AiOptions {
  difficulty: Difficulty;
  strictMode: boolean;
  /** Injectable for deterministic tests; defaults to Math.random. */
  rng?: () => number;
  /** Injectable clock for deterministic tests; defaults to Date.now. */
  now?: () => number;
  /** Overrides the time budget, in ms, of the levels that search against the clock (hard, very hard). */
  timeBudgetMs?: number;
}

const MAN_VALUE = 100;
const KING_VALUE = 330;
const WIN_SCORE = 1_000_000;

function evaluate(board: BoardArray): number {
  let score = 0;
  for (let square = 0; square < board.length; square++) {
    const cell = board[square];
    if (cell === 0) continue;
    const side = Math.sign(cell) as Side;
    const kinged = isKing(cell);
    const row = rowOf(square);
    const col = colOf(square);

    let value = kinged ? KING_VALUE : MAN_VALUE;
    if (!kinged) {
      const advancement = side === LIGHT ? row : BOARD_SIZE - 1 - row;
      value += advancement * 2;
    }
    const backRow = side === LIGHT ? 0 : BOARD_SIZE - 1;
    if (row === backRow) value += 5;
    const mid = (BOARD_SIZE - 1) / 2;
    const centreDistance = Math.abs(col - mid) + Math.abs(row - mid);
    value += Math.max(0, 6 - centreDistance);

    score += side * value;
  }
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => {
    const score = (m: Move) => m.captures.length * 1000 + (m.promotes ? 500 : 0);
    return score(b) - score(a);
  });
}

/**
 * Lets a timed search give up part-way: it checks the clock every so many positions and,
 * once past the deadline, sets `timedOut` and unwinds. A search that timed out has no
 * usable result.
 */
interface SearchClock {
  deadline: number;
  now: () => number;
  nodes: number;
  timedOut: boolean;
}

/** Positions searched between clock checks: often enough to stop promptly, cheap enough. */
const CLOCK_CHECK_INTERVAL = 256;

function outOfTime(clock: SearchClock | undefined): boolean {
  if (!clock) return false;
  const checkNow = ++clock.nodes % CLOCK_CHECK_INTERVAL === 0;
  if (!clock.timedOut && checkNow && clock.now() >= clock.deadline) clock.timedOut = true;
  return clock.timedOut;
}

/**
 * Negamax with alpha-beta pruning, over turns: the side to move may first take a piece by
 * nfikh (from `forfeitable`, which keeps it the same side's turn) and then plays a move.
 * Quiescence: once depth reaches 0, the side to move can stand pat on the static evaluation
 * or keep going with captures (and nfikh), so the search never stops mid-exchange.
 */
function negamax(
  board: BoardArray,
  side: Side,
  forfeitable: number[],
  depth: number,
  alpha: number,
  beta: number,
  strictMode: boolean,
  clock?: SearchClock,
): number {
  if (outOfTime(clock)) return 0;
  const moves = generateLegalMoves(board, side, strictMode);
  if (moves.length === 0 && forfeitable.length === 0) {
    return -WIN_SCORE;
  }

  const quiescent = depth <= 0;
  let best = -Infinity;
  if (quiescent) {
    best = side * evaluate(board);
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  }

  for (const square of forfeitable) {
    // Nfikh doesn't pass the turn: same side, same depth, no negation.
    const value = negamax(removePiece(board, square), side, [], depth, alpha, beta, strictMode, clock);
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) return best;
  }

  for (const move of orderMoves(moves)) {
    if (quiescent && move.captures.length === 0) continue;
    const nextBoard = applyMove(board, move);
    const value = -negamax(
      nextBoard,
      (-side) as Side,
      forfeitableAfter(board, move),
      depth - 1,
      -beta,
      -alpha,
      strictMode,
      clock,
    );
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** Every turn `side` can play: each move, with no nfikh and after each possible nfikh. */
function legalTurns(board: BoardArray, side: Side, forfeitable: number[], strictMode: boolean): Turn[] {
  const turns: Turn[] = generateLegalMoves(board, side, strictMode).map((move) => ({ nfikh: null, move }));
  for (const square of forfeitable) {
    for (const move of generateLegalMoves(removePiece(board, square), side, strictMode)) {
      turns.push({ nfikh: square, move });
    }
  }
  return turns;
}

function orderTurns(turns: Turn[]): Turn[] {
  const score = (t: Turn) => (t.nfikh !== null ? 2000 : 0) + t.move.captures.length * 1000 + (t.move.promotes ? 500 : 0);
  return [...turns].sort((a, b) => score(b) - score(a));
}

function searchRoot(
  board: BoardArray,
  side: Side,
  depth: number,
  strictMode: boolean,
  turns: Turn[],
  clock?: SearchClock,
): { turn: Turn; score: number }[] {
  const results: { turn: Turn; score: number }[] = [];
  for (const turn of orderTurns(turns)) {
    const before = turn.nfikh === null ? board : removePiece(board, turn.nfikh);
    const nextBoard = applyMove(before, turn.move);
    const score = -negamax(
      nextBoard,
      (-side) as Side,
      forfeitableAfter(before, turn.move),
      depth - 1,
      -Infinity,
      Infinity,
      strictMode,
      clock,
    );
    if (clock?.timedOut) break;
    results.push({ turn, score });
  }
  return results;
}

/** Plays one of the moves the level's style allows: the best after noise, or any within the window of the best. */
function pick(results: { turn: Turn; score: number }[], style: LevelStyle, rng: () => number): Turn {
  const scored = results.map((r) => ({ turn: r.turn, score: r.score + (rng() * 2 - 1) * style.noise }));
  let best = scored[0].score;
  for (const r of scored) if (r.score > best) best = r.score;
  const candidates = scored.filter((r) => r.score >= best - style.window);
  return candidates[Math.floor(rng() * candidates.length)].turn;
}

/** Iterative deepening within the time budget; the scores of the deepest search that finished. */
function timedSearch(
  board: BoardArray,
  side: Side,
  turns: Turn[],
  strictMode: boolean,
  budget: number,
  maxDepth: number,
  now: () => number,
): { turn: Turn; score: number }[] {
  // The clock is checked inside the search, not just between depths, so a deep search that
  // runs out of time is abandoned (and the previous depth's answer kept) instead of overrunning
  // the budget many times over.
  const clock: SearchClock = { deadline: now() + budget, now, nodes: 0, timedOut: false };
  let completed: { turn: Turn; score: number }[] = [];
  for (let depth = 1; depth <= maxDepth; depth++) {
    // Depth 1 always runs to completion, so there's always a searched move to play.
    const timed = depth > 1 ? clock : undefined;
    const results = searchRoot(board, side, depth, strictMode, turns, timed);
    if (clock.timedOut) break;
    completed = results;
    const top = Math.max(...results.map((r) => r.score));
    if (Math.abs(top) >= WIN_SCORE - 100 || now() >= clock.deadline) break;
  }
  return completed;
}

/**
 * Picks a turn for `side` to play: whether to take one of `forfeitable` by nfikh first, and
 * the move. Returns null when there is no legal move.
 */
export function chooseTurn(
  board: BoardArray,
  side: Side,
  forfeitable: number[],
  options: AiOptions,
): Turn | null {
  const all = legalTurns(board, side, forfeitable, options.strictMode);
  if (all.length === 0) return null;
  if (all.length === 1) return all[0];

  const rng = options.rng ?? Math.random;
  const now = options.now ?? Date.now;
  const style = LEVELS[options.difficulty] ?? LEVELS.intermediate;

  // A weaker player sometimes doesn't notice the nfikh at all.
  let turns = all;
  if (forfeitable.length > 0 && style.forgetNfikh > 0 && rng() < style.forgetNfikh) {
    const withoutNfikh = all.filter((t) => t.nfikh === null);
    if (withoutNfikh.length > 0) turns = withoutNfikh;
  }
  if (turns.length === 1) return turns[0];

  if (style.randomChance > 0 && rng() < style.randomChance) {
    return turns[Math.floor(rng() * turns.length)];
  }

  const results =
    style.timeMs !== undefined
      ? timedSearch(board, side, turns, options.strictMode, options.timeBudgetMs ?? style.timeMs, style.maxDepth ?? 10, now)
      : searchRoot(board, side, style.depth ?? 1, options.strictMode, turns);
  return pick(results, style, rng);
}

/** Picks a move for `side` when there's nothing to take by nfikh. Null when there is no legal move. */
export function chooseMove(board: BoardArray, side: Side, options: AiOptions): Move | null {
  return chooseTurn(board, side, [], options)?.move ?? null;
}

export { evaluate };
