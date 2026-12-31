import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Board } from './board/board';
import { GameSetup, Home } from './home/home';
import { RoomPanel } from './online/room-panel';
import { RoomChip } from './online/room-chip';
import { PlayerBar } from './player-bar/player-bar';
import { OnlinePrompt } from './online/online-prompt';
import { GameOverCard } from './game-over/game-over-card';
import { TapToast } from './tap-toast/tap-toast';
import { AudioService } from './audio/audio.service';
import { GameService, playerName } from './game/game.service';
import { PIECES_PER_SIDE, squareName } from '../engine/board';
import { DARK, LIGHT, Outcome, Side } from '../engine/types';
import { MAX_TIMEOUTS } from '../engine/game';
import { RoomResult } from '../protocol/online';
import { Difficulty } from '../engine/ai';
import { Nfikh, Settings } from './game/game-controller';
import { I18n } from './i18n/i18n';
import { Flag } from './i18n/flag';
import { Duel } from './duel/duel';
import { rostersFrom } from '../fight/fight';
import { Haptics } from './haptics/haptics';
import { EN, Strings } from './i18n/strings';

@Component({
  selector: 'app-root',
  imports: [Duel, Flag, Board, Home, RoomPanel, RoomChip, PlayerBar, TapToast, OnlinePrompt, GameOverCard],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly game = inject(GameService);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly audio = inject(AudioService);

  protected readonly LIGHT = LIGHT;
  protected readonly DARK = DARK;

  /** The home screen comes first; Start game (or Menu, from the game) switches between them. */
  protected readonly screen = signal<'home' | 'game'>('home');
  /** Getting into an online room: the home screen's start button waits. */
  protected readonly homeBusy = signal(false);
  protected readonly homeError = signal<string | null>(null);
  /** A room code from an invite link, `?room=K7QX`. */
  protected readonly inviteCode = signal(inviteCodeFrom(typeof location === 'undefined' ? '' : location.search));

  /** Ticks every 5 s, for "lost connection 3 min ago" and when a win can be claimed. */
  private readonly clock = signal(Date.now());

  /** The settings as "you" see them: online, `playerSide` is the side the server gave you. */
  private readonly perspective = computed(() => ({ ...this.game.settings(), playerSide: this.game.playerSide() }));

  protected readonly setupSummary = computed(() => describeSetup(this.perspective(), this.i18n.t()));

  /** Says what a piece taken by nfikh means, while it's still news. */
  protected readonly nfikhNote = computed(() => describeNfikh(this.game.lastNfikh(), this.perspective(), this.i18n.t()));

  protected readonly flipped = computed(() => {
    const settings = this.perspective();
    return settings.mode !== 'pvp' && settings.playerSide === DARK;
  });

  protected readonly selection = computed(() => this.game.selection());

  private readonly gameOverCard = viewChild(GameOverCard);
  private readonly board = viewChild(Board);
  private readonly injector = inject(Injector);

  constructor() {
    // When the game-over card appears, move keyboard (and screen reader) focus to its
    // "Rematch" button, rather than leaving it on the board behind the card.
    effect(() => this.gameOverCard()?.focus());
    // The same for the More sheet: focus goes into it, so Escape and Tab work there.
    effect(() => this.closeMoreButton()?.nativeElement.focus());

    // Each time the home screen is shown, check the online server is there, so its Online
    // button only shows when it is.
    effect(() => {
      if (this.screen() === 'home') untracked(() => void this.game.checkOnlineServer());
    });

    const tick = setInterval(() => this.clock.set(Date.now()), 5_000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));

    // Reloaded during an online game: go straight back into it. (An invite link wins: that's
    // a new room to join.)
    if (!this.inviteCode()) {
      void this.game.resumeOnline().then((back) => {
        if (back) this.screen.set('game');
      });
    }
  }

  /** Pieces jumped so far by a multi-jump that's still being tapped out, hop by hop. */
  protected readonly capturedSoFar = computed(() => {
    const { path, candidateMoves } = this.game.selection();
    if (path.length < 2 || candidateMoves.length === 0) return [];
    return candidateMoves[0].captures.slice(0, path.length - 1);
  });

  protected readonly landingDots = computed(() => this.nextSquares(false));
  protected readonly captureRings = computed(() => this.nextSquares(true));

  protected readonly statusText = computed(() => {
    const t = this.i18n.t();
    const status = t.status;
    const settings = this.perspective();
    const state = this.game.state();
    const outcome = this.game.outcome();
    const online = this.game.online();

    if (settings.mode === 'online' && online && outcome.kind === 'ongoing') {
      if (online.connection === 'reconnecting') return status.reconnecting;
      if (online.connection === 'lost') return status.roomGone;
      if (!online.opponentJoined) return status.waitingForFriend(online.code);
      if (!online.opponentConnected) return describeOpponentGone(online.opponentGoneSince, this.clock(), t);
      if (this.game.selection().target !== null) return status.chooseWay;
      return state.toMove === online.side ? status.yourMove : status.opponentsMove;
    }

    if (outcome.kind === 'win') {
      if (settings.mode !== 'pvp') {
        return outcome.winner === settings.playerSide ? status.youWin : status.youLose;
      }
      return status.sideWins(sideName(outcome.winner, t));
    }
    if (outcome.kind === 'draw') {
      return this.game.endReason() === 'draw_agreed' ? status.drawAgreed : status.draw50;
    }

    if (this.game.thinking()) return status.thinking;
    if (this.game.selection().target !== null) return status.chooseWay;

    if (settings.mode === 'computer') {
      return state.toMove === settings.playerSide ? status.yourMove : status.thinking;
    }
    return status.toMove(sideName(state.toMove, t));
  });

  /** The latest problem the server reported, once both players are in (the room card shows it before). */
  protected readonly onlineError = computed(() => {
    const online = this.game.online();
    return online?.opponentJoined ? online.error : null;
  });

  /** Which message the one line above the board shows: the most important one there is. */
  protected readonly shownMessage = computed<'error' | 'timeout' | 'nfikh' | 'status' | null>(() => {
    if (this.onlineError()) return 'error';
    if (this.timeoutNote()) return 'timeout';
    if (this.nfikhNote()) return 'nfikh';
    return 'status';
  });

  /**
   * The two player bars: the other player above the board, you below it. In 1v1, Black is
   * above and White below, as the board is drawn.
   */
  protected readonly players = computed(() => {
    const settings = this.perspective();
    const counts = this.game.pieceCounts();
    const bottom: Side = settings.mode === 'pvp' ? LIGHT : settings.playerSide;
    const player = (side: Side) => {
      const t = this.i18n.t();
      const name = playerName(side, settings, t);
      const colour = sideName(side, t);
      const detail =
        name === t.computer ? `${t.levels[settings.difficulty]} · ${colour}` : name === colour ? '' : colour;
      return {
        side,
        name,
        detail,
        // Every piece starts on the board: what's missing was captured (or taken by nfikh).
        captured: PIECES_PER_SIDE - (side === LIGHT ? counts.dark : counts.light),
      };
    };
    return { top: player((-bottom) as Side), bottom: player(bottom) };
  });

  /** The side lit up as the one to move: nobody while waiting for the friend, or once it's over. */
  protected readonly turnLit = computed(() => {
    const online = this.game.online();
    if ((online && !online.opponentJoined) || this.game.outcome().kind !== 'ongoing') return null;
    return this.game.state().toMove;
  });

  /** The time left on a side's running clock, or null when theirs isn't running. */
  protected clockFor(side: Side): number | null {
    const clock = this.game.turnClock();
    const left = this.game.turnLeftMs();
    return clock && clock.side === side ? left : null;
  }

  /** The More sheet: music, strict mode and the rules. */
  protected readonly moreOpen = signal(false);
  private readonly closeMoreButton = viewChild<ElementRef<HTMLButtonElement>>('closeMore');

  /** Says whose turn was just skipped because their time ran out, until the next move. */
  protected readonly timeoutNote = computed(() =>
    describeTimeout(this.game.lastTimeout(), this.game.state().timeouts, this.perspective(), this.game.outcome().kind === 'ongoing', this.i18n.t()),
  );

  /**
   * The game-over card, once the move that ended the game has finished playing out on the
   * board: shown straight away, it would hide the winning move (and the moving piece would
   * slide across it).
   */
  protected readonly gameOver = computed(() =>
    this.game.moving() || this.game.duel()
      ? null
      : describeGameOver(this.game.outcome(), this.perspective(), this.game.endReason(), this.i18n.t(), this.game.duelResult()?.stake),
  );

  /**
   * Where the selected piece can be sent: the square each move ends on, however many jumps
   * it takes to get there. While choosing between routes to the same square, the squares
   * where the routes split instead.
   */
  private nextSquares(wantCaptures: boolean): number[] {
    const selection = this.game.selection();
    // Captures are optional, so a piece can have both kinds of move: dots for plain moves,
    // rings for captures.
    const moves = selection.candidateMoves.filter((m) => m.captures.length > 0 === wantCaptures);
    if (selection.target === null) {
      return [...new Set(moves.map((m) => m.to))];
    }
    const nextIndex = selection.path.length;
    const squares = moves.map((m) => m.path[nextIndex] ?? m.to);
    return [...new Set(squares)];
  }

  onSquareTap(square: number): void {
    this.audio.unlock();
    this.game.tapSquare(square);
  }

  async startGame(setup: GameSetup): Promise<void> {
    this.audio.unlock();
    this.homeError.set(null);
    const { online, ...settings } = setup;
    if (!online) {
      this.game.newGame(settings);
      this.screen.set('game');
      return;
    }
    this.homeBusy.set(true);
    const error = await this.game.startOnline(online, settings);
    this.homeBusy.set(false);
    if (error) {
      this.homeError.set(error);
      void this.game.checkOnlineServer(); // it may have gone since the home screen checked
      return;
    }
    if (this.inviteCode()) {
      // Done with the invite: without this, a reload would land on "Join room" again
      // instead of going back into the game.
      this.inviteCode.set(null);
      history.replaceState(null, '', location.pathname);
    }
    this.screen.set('game');
  }

  // ---- Online: ending a game ---------------------------------------------------------

  /** Resign asks "Are you sure?" first: the first tap shows Yes / No. */
  protected readonly confirmingResign = signal(false);

  // ---- The duel (experimental, vs the computer) ------------------------------------------

  protected readonly duelOfferOpen = signal(false);
  private readonly duelAccept = viewChild<ElementRef<HTMLButtonElement>>('duelAccept');
  /** The offer sheet takes the focus to its Fight! button, like the other sheets. */
  private readonly focusDuelOffer = effect(() => this.duelAccept()?.nativeElement.focus());

  /** "Your 1 king against its 4 men…": what each side would fight with. */
  protected readonly duelOfferText = computed(() => {
    const t = this.i18n.t();
    const rosters = rostersFrom(this.game.state());
    const mine = this.game.settings().playerSide === LIGHT ? rosters.light : rosters.dark;
    const theirs = this.game.settings().playerSide === LIGHT ? rosters.dark : rosters.light;
    return t.duel.offerBody(t.duel.roster(mine.men, mine.kings), t.duel.roster(theirs.men, theirs.kings));
  });

  protected duelStakeText(favourite: Side | null): string {
    const d = this.i18n.t().duel;
    if (favourite === null) return d.stakeLevel;
    return favourite === this.game.settings().playerSide ? d.stakeFavourite : d.stakeUnderdog;
  }

  protected acceptDuel(): void {
    this.duelOfferOpen.set(false);
    this.audio.unlock();
    this.game.startDuel();
  }
  /** The claim-win moment the player chose to "Keep waiting" past. */
  private readonly claimDismissedAt = signal<number | null>(null);

  /** Online, game on: Resign and Offer draw are available. */
  protected readonly onlineGameOn = computed(() => {
    const online = this.game.online();
    return !!online && online.opponentJoined && online.result === null && this.game.outcome().kind === 'ongoing';
  });

  protected readonly drawOfferToAnswer = computed(() => this.onlineGameOn() && this.game.online()?.drawOffer === 'opponent');

  /** The opponent has been gone long enough that the player may claim the win. */
  protected readonly canClaimWin = computed(() => {
    const online = this.game.online();
    if (!online || !this.onlineGameOn() || online.claimWinAt === null || online.opponentConnected) return false;
    return this.clock() >= online.claimWinAt && this.claimDismissedAt() !== online.claimWinAt;
  });

  resign(): void {
    this.audio.unlock();
    if (!this.confirmingResign()) {
      this.confirmingResign.set(true);
      return;
    }
    this.confirmingResign.set(false);
    this.game.resign();
  }

  cancelResign(): void {
    this.confirmingResign.set(false);
  }

  offerDraw(): void {
    this.audio.unlock();
    this.game.offerDraw();
  }

  answerDraw(accept: boolean): void {
    this.audio.unlock();
    this.game.answerDraw(accept);
  }

  claimWin(): void {
    this.audio.unlock();
    this.game.claimWin();
  }

  keepWaiting(): void {
    this.claimDismissedAt.set(this.game.online()?.claimWinAt ?? null);
  }

  answerRematch(yes: boolean): void {
    this.audio.unlock();
    this.game.askRematch(yes);
  }

  /** Back to the home screen. An online game is left; Start game begins a fresh one. */
  openMenu(): void {
    this.audio.unlock();
    this.game.leaveOnline();
    this.homeError.set(null);
    this.screen.set('home');
  }


  newGame(): void {
    this.audio.unlock();
    this.game.newGame();
  }

  /**
   * "New game" on the game-over card. The card (and the focused button with it) goes away, so
   * put focus back on the board; otherwise it falls to the page, and the next Tab skips past
   * the board to the sidebar.
   */
  newGameFromGameOver(): void {
    this.newGame();
    afterNextRender(() => this.board()?.focus(), { injector: this.injector });
  }

  undo(): void {
    this.audio.unlock();
    this.game.undo();
  }

  toggleSound(): void {
    this.audio.unlock();
    this.game.updateSettings({ soundOn: !this.game.settings().soundOn });
  }

  toggleMusic(): void {
    this.audio.unlock();
    this.game.updateSettings({ musicOn: !this.game.settings().musicOn });
  }

  /** The Vibration switch shows only where the browser can vibrate (not iPhone Safari). */
  protected readonly canVibrate = Haptics.supported();

  toggleVibration(): void {
    this.game.updateSettings({ vibrationOn: !this.game.settings().vibrationOn });
  }

  /** The computer's bar shows it's thinking (after a moment, so quick replies show nothing). */
  protected thinkingFor(side: Side): boolean {
    return this.game.thinking() && this.perspective().mode === 'computer' && side !== this.perspective().playerSide;
  }

  toggleStrictMode(): void {
    this.audio.unlock();
    this.game.updateSettings({ strictMode: !this.game.settings().strictMode });
  }
}

/**
 * Pure, like describeNfikh: what to say about a turn just skipped because time ran out, e.g.
 * "Opponent ran out of time: your move again." With the count of time-outs in a row, as
 * three lose the game.
 */
export function describeTimeout(
  side: Side | null,
  timeouts: { light: number; dark: number },
  settings: Settings,
  gameOn = true,
  t: Strings = EN,
): string | null {
  if (side === null || !gameOn) return null;
  const count = side === LIGHT ? timeouts.light : timeouts.dark;
  const inARow = t.timeout.inARow(count, MAX_TIMEOUTS);
  if (settings.mode === 'pvp') {
    return t.timeout.pvp(sideName(side, t), sideName((-side) as Side, t), inARow);
  }
  return side === settings.playerSide ? t.timeout.you(inARow) : t.timeout.them(playerName(side, settings, t), inARow);
}

function sideName(side: Side, t: Strings = EN): string {
  return side === LIGHT ? t.white : t.black;
}

export const DIFFICULTY_NAMES: Record<Difficulty, string> = EN.levels;

/** "Your opponent lost connection 3 min ago. Waiting for them to come back…" */
export function describeOpponentGone(since: number | null, now: number, t: Strings = EN): string {
  const minutes = since === null ? 0 : Math.floor((now - since) / 60_000);
  return t.status.opponentGone(minutes);
}

/** A room code from the page's query string (`?room=K7QX`), or null. */
export function inviteCodeFrom(search: string): string | null {
  const code = new URLSearchParams(search).get('room')?.trim().toUpperCase();
  return code ? code : null;
}

/** One line for the game screen saying what was picked on the home screen. */
export function describeSetup(settings: Settings, t: Strings = EN): string {
  if (settings.mode === 'pvp') return t.setup.pvp;
  if (settings.mode === 'online') return t.setup.online(sideName(settings.playerSide, t));
  // Which colour you play is on your player bar.
  return t.setup.computer(t.levels[settings.difficulty]);
}

/** Pure, like describeGameOver: what to say about a piece just taken by nfikh. */
export function describeNfikh(nfikh: Nfikh | null, settings: Settings, t: Strings = EN): string | null {
  if (!nfikh) return null;
  const square = squareName(nfikh.square);
  if (settings.mode !== 'pvp') {
    const them = settings.mode === 'online' ? t.nfikh.yourOpponent : t.nfikh.theComputer;
    return nfikh.by === settings.playerSide ? t.nfikh.youTook(them, square) : t.nfikh.theyTook(them, square);
  }
  const loser = nfikh.by === LIGHT ? DARK : LIGHT;
  return t.nfikh.sideTook(sideName(nfikh.by, t), sideName(loser, t), square);
}

export interface GameOverInfo {
  variant: 'win' | 'loss' | 'neutral';
  title: string;
  subtitle: string;
  /** Won or lost in a duel at double: shown as a ×2 badge. */
  stake?: number;
}

/**
 * Pure so it's unit-testable without driving a whole game through the UI. `reason`: how an
 * online game ended other than on the board (resigned, agreed draw, claimed win).
 */
export function describeGameOver(
  outcome: Outcome,
  settings: Settings,
  reason: RoomResult['kind'] | 'duel' | null = null,
  t: Strings = EN,
  stake = 1,
): GameOverInfo | null {
  const o = t.over;
  if (reason === 'duel') {
    if (outcome.kind === 'draw') return { variant: 'neutral', title: o.draw, subtitle: o.duelDraw };
    if (outcome.kind !== 'win') return null;
    const youWon = outcome.winner === settings.playerSide;
    return {
      variant: youWon ? 'win' : 'loss',
      title: youWon ? o.youWin : o.youLose,
      subtitle: youWon ? o.duelWon(stake) : o.duelLost(stake),
      stake,
    };
  }
  if (outcome.kind === 'draw') {
    return { variant: 'neutral', title: o.draw, subtitle: reason === 'draw_agreed' ? o.drawAgreed : o.draw50 };
  }
  if (outcome.kind !== 'win') return null;

  if (settings.mode !== 'pvp') {
    const youWon = outcome.winner === settings.playerSide;
    const them = settings.mode === 'online' ? o.yourOpponent : o.theComputer;
    const subtitle = outcome.onTime
      ? youWon
        ? o.themOutOfTime(them, MAX_TIMEOUTS)
        : o.youOutOfTime(MAX_TIMEOUTS)
      : reason === 'resigned'
        ? youWon
          ? o.themResigned
          : o.youResigned
        : reason === 'abandoned'
          ? youWon
            ? o.themGone
            : o.youGone
          : youWon
            ? o.themNoMoves(them)
            : o.youNoMoves;
    return { variant: youWon ? 'win' : 'loss', title: youWon ? o.youWin : o.youLose, subtitle };
  }

  const loser = outcome.winner === LIGHT ? DARK : LIGHT;
  return {
    variant: 'win',
    title: o.sideWins(sideName(outcome.winner, t)),
    subtitle: outcome.onTime ? o.sideOutOfTime(sideName(loser, t), MAX_TIMEOUTS) : o.sideNoMoves(sideName(loser, t)),
  };
}
