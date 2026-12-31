import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { BOARD_SIZE, colOf, isKing, rowOf, squareName } from '../../engine/board';
import { BoardArray, Move } from '../../engine/types';
import type { BoardTheme, UpdateKind } from '../game/game-controller';

interface CellView {
  /** Position as drawn: visualRow * N + visualCol, top-left first. */
  key: number;
  square: number;
  playable: boolean;
  name: string;
  selected: boolean;
  onPath: boolean;
  isLandingDot: boolean;
  isCaptureRing: boolean;
  isLastMove: boolean;
  /** What a screen reader says for the square: its name, what's on it, and its state. */
  label: string;
  /** The board is a single Tab stop: only the square that has (or last had) focus is 0. */
  tabIndex: 0 | -1;
}

const N = BOARD_SIZE;
/** One square's size, as a percentage of the board. */
const CELL_PCT = 100 / N;

/** The drawn bottom-left square (a1, or h8 when flipped) holds the Tab stop until another is focused. */
const DEFAULT_FOCUS_KEY = (N - 1) * N;

interface PieceState {
  id: string;
  square: number;
  color: 'light' | 'dark';
  king: boolean;
  captured: boolean;
  /** Picked up off the board while it moves: drawn slightly larger, with a deeper shadow. */
  lifted?: boolean;
  /** How long this piece's slide to its next square takes, while it's the one moving. */
  hopMs?: number;
  /** Just promoted: its crown pops in (once; the flag clears when the pop is over). */
  crowned?: boolean;
}

/** After a capture of 2 or more pieces: "×3" pops up over the landing square, then goes. */
export interface ComboView {
  key: number;
  count: number;
  top: number;
  left: number;
}

interface PieceView extends PieceState {
  top: number;
  left: number;
}

const FILES = 'abcdefgh';

const MOVE_HOP_MS = 170;
const CAPTURE_HOP_MS = 210;
/** How long a jumped piece takes to fade out, starting as the mover passes over it. */
const CAPTURE_FADE_MS = 210;
/** How long the crown pop (and its ring) and the "×3" counter stay on, as in board.css. */
const CROWN_MS = 700;
const COMBO_MS = 1000;

@Component({
  selector: 'app-board',
  // The board never mirrors: a1 stays bottom-left in Darija too.
  host: { dir: 'ltr' },
  templateUrl: './board.html',
  styleUrl: './board.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Board {
  readonly board = input.required<BoardArray>();
  /** The board's colours: the squares, frame and pieces are styled per theme in board.css. */
  readonly theme = input<BoardTheme>('classic');
  readonly flipped = input(false);
  readonly selected = input<number | null>(null);
  readonly pathSoFar = input<number[]>([]);
  /** Pieces already jumped by the multi-jump in progress (one per hop of `pathSoFar`). */
  readonly capturedSoFar = input<number[]>([]);
  readonly landingDots = input<number[]>([]);
  readonly captureRings = input<number[]>([]);
  readonly lastMove = input<Move | null>(null);
  /**
   * 'move' animates `lastMove` hop by hop; 'nfikh' fades out the piece that was taken;
   * 'reset' (new game / undo) snaps instantly.
   */
  readonly updateKind = input<UpdateKind>('reset');
  /** The latest refused tap: its square flashes, and the piece it was about shakes "no". */
  readonly rejectedTap = input<{ square: number; shake: number | null; id: number } | null>(null);
  private lastRejectionShown = 0;

  readonly squareTap = output<number>();
  /**
   * A move has finished playing out and the pieces are on their real squares. The game
   * waits for this before the other side (the computer, or the other player) can move.
   */
  readonly settled = output<void>();

  private readonly pieceStates = signal<PieceState[]>([]);
  /** Bumped by every snap (new game / undo): animations queued before it are dropped. */
  private generation = 0;
  /** Moves play one after another: each animation waits for the one before it. */
  private queue: Promise<void> = Promise.resolve();
  /** Animations queued or playing. While any are, taps are held back (see `tap()`). */
  private pending = 0;
  private heldTaps: number[] = [];
  /** The last in-progress multi-jump path drawn, so its move's slide can pick up from there. */
  private shownPath: number[] = [];

  /** Rank numbers down the left of the board, top to bottom as drawn. */
  readonly rankLabels = computed(() => {
    const ranks = Array.from({ length: N }, (_, i) => String(N - i));
    return this.flipped() ? ranks.reverse() : ranks;
  });

  /** File letters along the bottom of the board, left to right as drawn. */
  readonly fileLabels = computed(() => {
    const files = FILES.split('');
    return this.flipped() ? files.reverse() : files;
  });

  readonly cells = computed<CellView[]>(() => {
    const board = this.board();
    const flipped = this.flipped();
    const selected = this.selected();
    const path = new Set(this.pathSoFar());
    const dots = new Set(this.landingDots());
    const rings = new Set(this.captureRings());
    const lastMoveSquares = new Set(this.lastMove()?.path ?? []);
    const focusKey = this.focusKey();

    const result: CellView[] = [];
    for (let visualRow = 0; visualRow < N; visualRow++) {
      for (let visualCol = 0; visualCol < N; visualCol++) {
        const row = flipped ? visualRow : N - 1 - visualRow;
        const col = flipped ? N - 1 - visualCol : visualCol;
        const square = row * N + col;
        const playable = (row + col) % 2 === 0;
        const key = visualRow * N + visualCol;
        const cell = {
          key,
          square,
          playable,
          name: playable ? squareName(square) : '',
          selected: playable && selected === square,
          onPath: playable && path.has(square),
          isLandingDot: playable && dots.has(square),
          isCaptureRing: playable && rings.has(square),
          isLastMove: playable && lastMoveSquares.has(square),
          tabIndex: key === focusKey ? 0 : -1,
        } as const;
        result.push({ ...cell, label: playable ? describeSquare(cell, board[square]) : '' });
      }
    }
    return result;
  });

  /** Drawn position (CellView.key) of the square that is the board's Tab stop. */
  private readonly focusKey = signal(DEFAULT_FOCUS_KEY);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * The tracked pieces, plus a multi-jump in progress: until the last hop is tapped nothing
   * has been played, but the moving piece is drawn on the square it has reached and the
   * pieces it has jumped fade out, so each tap visibly does something.
   */
  readonly pieces = computed<PieceView[]>(() => {
    const flipped = this.flipped();
    const path = this.pathSoFar();
    const jumping = path.length > 1;
    const captured = new Set(this.capturedSoFar());
    return this.pieceStates().map((state) => {
      let piece = state;
      if (jumping && piece.square === path[0] && !piece.captured) {
        piece = { ...piece, square: path[path.length - 1] };
      } else if (jumping && captured.has(piece.square)) {
        piece = { ...piece, captured: true };
      }
      const row = rowOf(piece.square);
      const col = colOf(piece.square);
      const visualRow = flipped ? row : N - 1 - row;
      const visualCol = flipped ? N - 1 - col : col;
      return { ...piece, top: visualRow * CELL_PCT, left: visualCol * CELL_PCT };
    });
  });

  constructor() {
    effect(() => {
      const rejected = this.rejectedTap();
      if (!rejected || rejected.id === this.lastRejectionShown) return;
      this.lastRejectionShown = rejected.id;
      untracked(() => this.showRejection(rejected.square, rejected.shake));
    });
    effect(() => {
      const path = this.pathSoFar();
      // Not cleared when the selection empties: that's also what happens when the move is
      // committed, and reconcile() needs the path then. A fresh selection clears it instead.
      if (path.length > 1) this.shownPath = path;
      else if (path.length === 1) this.shownPath = [];
    });
    effect(() => {
      const board = this.board();
      const kind = this.updateKind();
      const move = this.lastMove();
      // reconcile() reads and writes `pieceStates` itself; keep that untracked so this
      // effect depends only on the inputs above, not on the piece state it's updating
      // (otherwise the write re-dirties the effect's own dependency and it reruns forever).
      untracked(() => void this.reconcile(board, kind, move));
    });
  }

  /**
   * Taps made while a move is still playing out are held back and delivered once it has
   * finished, so nothing gets picked up or captured on a board that hasn't caught up yet.
   */
  tap(cell: CellView): void {
    if (!cell.playable) return;
    if (this.pending > 0) {
      this.heldTaps.push(cell.square);
      return;
    }
    this.squareTap.emit(cell.square);
  }

  /** Puts keyboard focus on the board, on its Tab stop square. */
  focus(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.board button[tabindex="0"]')?.focus();
  }

  /** Keeps the Tab stop on whichever square last had focus (by Tab, arrow keys or a tap). */
  onFocus(cell: CellView): void {
    this.focusKey.set(cell.key);
  }

  /**
   * Arrow keys move focus between playable squares as the board is drawn (so also when it's
   * flipped): left/right two columns along the row, up/down one row diagonally. Enter and
   * Space are the button's own click, i.e. a tap.
   */
  onKeydown(event: KeyboardEvent, cell: CellView): void {
    const row = Math.floor(cell.key / N);
    const col = cell.key % N;
    let target: [number, number];
    switch (event.key) {
      case 'ArrowLeft':
        target = [row, col - 2];
        break;
      case 'ArrowRight':
        target = [row, col + 2];
        break;
      case 'ArrowUp':
        target = [row - 1, col < N - 1 ? col + 1 : col - 1];
        break;
      case 'ArrowDown':
        target = [row + 1, col > 0 ? col - 1 : col + 1];
        break;
      default:
        return;
    }
    event.preventDefault();
    const [toRow, toCol] = target;
    if (toRow < 0 || toRow > N - 1 || toCol < 0 || toCol > N - 1) return;
    const key = toRow * N + toCol;
    this.focusKey.set(key);
    this.host.nativeElement.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
  }

  private releaseHeldTaps(): void {
    const taps = this.heldTaps;
    this.heldTaps = [];
    for (const square of taps) this.squareTap.emit(square);
  }

  squareNameFor(square: number): string {
    return squareName(square);
  }

  /**
   * A refused tap: the square flashes a red ring, and the piece it was about shakes "no".
   * Played with the Web Animations API rather than CSS classes, so each refusal starts the
   * animation over, even on the same square. No shake for prefers-reduced-motion.
   */
  private showRejection(square: number, shake: number | null): void {
    const name = squareName(square);
    const root = this.host.nativeElement;
    const button = root.querySelector<HTMLElement>(`button[data-square="${name}"]`);
    play(button, [{ boxShadow: `inset 0 0 0 3px ${REJECT_COLOUR}` }, { boxShadow: `inset 0 0 0 3px transparent` }], 650);
    if (shake === null || this.reducedMotion()) return;
    const disc = root.querySelector<HTMLElement>(`[data-testid="piece"][data-square="${squareName(shake)}"]:not(.captured) .piece-disc`);
    play(
      disc,
      [{ translate: '0' }, { translate: '-9%' }, { translate: '9%' }, { translate: '-9%' }, { translate: '9%' }, { translate: '0' }],
      320,
    );
  }

  private comboCount = 0;
  private readonly comboState = signal<{ key: number; count: number; square: number } | null>(null);
  readonly combo = computed<ComboView | null>(() => {
    const combo = this.comboState();
    if (!combo) return null;
    const flipped = this.flipped();
    const row = rowOf(combo.square);
    const col = colOf(combo.square);
    const visualRow = flipped ? row : N - 1 - row;
    const visualCol = flipped ? N - 1 - col : col;
    return { key: combo.key, count: combo.count, top: visualRow * CELL_PCT, left: visualCol * CELL_PCT };
  });

  private showCombo(square: number, count: number): void {
    const key = ++this.comboCount;
    this.comboState.set({ key, count, square });
    void delay(COMBO_MS).then(() => {
      if (this.comboState()?.key === key) this.comboState.set(null);
    });
  }

  private reducedMotion(): boolean {
    return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private freshPieces(board: BoardArray): PieceState[] {
    const pieces: PieceState[] = [];
    for (let square = 0; square < board.length; square++) {
      const cell = board[square];
      if (cell === 0) continue;
      pieces.push({
        id: `p${square}`,
        square,
        color: cell > 0 ? 'light' : 'dark',
        king: Math.abs(cell) === 2,
        captured: false,
      });
    }
    return pieces;
  }

  /**
   * Reconciles the tracked piece list against a new board snapshot. A 'move' update replays
   * `move`'s path hop by hop: the mover is picked up, slides from square to square, and each
   * captured piece fades out as the mover passes over it. A 'reset' (new game / undo) snaps
   * straight to the new board with no animation.
   *
   * Moves never cut each other short: one that arrives while another is still playing waits
   * its turn in `queue`. (GameService already holds the next move back until `settled`.)
   */
  private reconcile(board: BoardArray, kind: UpdateKind, move: Move | null): void {
    if (kind === 'nfikh' && !this.reducedMotion()) {
      this.fadeOutTaken(board);
      return;
    }

    const shownPath = this.shownPath;
    this.shownPath = [];

    if (kind !== 'move' || !move || this.reducedMotion()) {
      this.generation++;
      this.queue = Promise.resolve();
      this.pending = 0;
      this.pieceStates.set(this.freshPieces(board));
      this.releaseHeldTaps();
      if (kind === 'move' && move) this.settled.emit();
      return;
    }

    const generation = this.generation;
    this.pending++;
    this.queue = this.queue
      .then(() => (generation === this.generation ? this.animate(board, move, shownPath, generation) : undefined))
      .finally(() => {
        if (generation !== this.generation) return;
        this.pending--;
        if (this.pending === 0) {
          this.settled.emit();
          this.releaseHeldTaps();
        }
      });
  }

  /**
   * A piece taken by nfikh fades out where it stands. Nothing else moves, and no move is
   * waiting on it, so it doesn't hold up taps or the next move.
   */
  private fadeOutTaken(board: BoardArray): void {
    const taken = this.pieceStates()
      .filter((p) => !p.captured && board[p.square] === 0)
      .map((p) => p.id);
    if (taken.length === 0) return;
    this.pieceStates.update((list) => list.map((p) => (taken.includes(p.id) ? { ...p, captured: true } : p)));
    void delay(CAPTURE_FADE_MS).then(() =>
      this.pieceStates.update((list) => list.filter((p) => !taken.includes(p.id))),
    );
  }

  private async animate(board: BoardArray, move: Move, shownPath: number[], generation: number): Promise<void> {
    const stale = () => generation !== this.generation;
    const moverId = this.pieceStates().find((p) => p.square === move.from && !p.captured)?.id;
    if (!moverId) {
      // Nothing to animate from (e.g. first render raced with a move) — just snap.
      this.pieceStates.set(this.freshPieces(board));
      return;
    }

    const isCapture = move.captures.length > 0;
    const hopMs = isCapture ? CAPTURE_HOP_MS : MOVE_HOP_MS;

    // Hops already drawn while the multi-jump was being tapped out: start from there rather
    // than sliding the piece back to where it started.
    const continuesShown = shownPath.length > 1 && shownPath.every((sq, i) => move.path[i] === sq);
    const hopsShown = continuesShown ? shownPath.length - 1 : 0;
    const jumpedAlready = new Set(move.captures.slice(0, hopsShown));
    this.pieceStates.update((list) =>
      list
        .filter((p) => p.id === moverId || !jumpedAlready.has(p.square))
        .map((p) => (p.id === moverId ? { ...p, square: move.path[hopsShown], lifted: true, hopMs } : p)),
    );

    for (let i = hopsShown + 1; i < move.path.length; i++) {
      const to = move.path[i];
      this.pieceStates.update((list) => list.map((p) => (p.id === moverId ? { ...p, square: to } : p)));

      if (isCapture) {
        // The jumped piece starts fading as the mover passes over it, halfway through the hop.
        const jumped = move.captures[i - 1];
        void delay(hopMs / 2).then(() => {
          if (stale()) return;
          this.pieceStates.update((list) =>
            list.map((p) => (p.square === jumped && p.id !== moverId ? { ...p, captured: true } : p)),
          );
        });
        void delay(hopMs / 2 + CAPTURE_FADE_MS).then(() => {
          if (stale()) return;
          this.pieceStates.update((list) => list.filter((p) => !(p.square === jumped && p.captured)));
        });
      }

      await delay(hopMs);
      if (stale()) return;
    }

    this.pieceStates.update((list) =>
      list.map((p) =>
        p.id === moverId ? { ...p, lifted: false, hopMs: undefined, king: p.king || move.promotes, crowned: move.promotes } : p,
      ),
    );
    if (move.promotes) {
      void delay(CROWN_MS).then(() =>
        this.pieceStates.update((list) => list.map((p) => (p.id === moverId && p.crowned ? { ...p, crowned: false } : p))),
      );
    }
    if (move.captures.length >= 2) this.showCombo(move.path[move.path.length - 1], move.captures.length);

    // Whatever happened along the way, end up showing exactly the real board.
    const shown = this.pieceStates()
      .filter((p) => !p.captured)
      .map((p) => `${p.square}:${p.color}:${p.king}`)
      .sort()
      .join();
    const real = this.freshPieces(board)
      .map((p) => `${p.square}:${p.color}:${p.king}`)
      .sort()
      .join();
    if (shown !== real) this.pieceStates.set(this.freshPieces(board));
  }
}

/** E.g. "b4, white man", "c5, empty, you can move here", "a5, black king, selected". */
function describeSquare(cell: Omit<CellView, 'label'>, contents: number): string {
  const parts = [cell.name];
  if (contents === 0) parts.push('empty');
  else parts.push(`${contents > 0 ? 'white' : 'black'} ${isKing(contents) ? 'king' : 'man'}`);
  if (cell.selected) parts.push('selected');
  else if (cell.onPath) parts.push('on the chosen route');
  if (cell.isLandingDot) parts.push('you can move here');
  if (cell.isCaptureRing) parts.push('you can capture by moving here');
  if (cell.isLastMove) parts.push('part of the last move');
  return parts.join(', ');
}

const REJECT_COLOUR = '#d64545';

/** Runs a one-off animation, where the browser can (jsdom, in unit tests, can't). */
function play(element: HTMLElement | null, keyframes: Keyframe[], durationMs: number): void {
  if (element && typeof element.animate === 'function') element.animate(keyframes, { duration: durationMs, easing: 'ease-out' });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
