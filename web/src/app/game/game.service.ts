import { normalizeDifficulty } from '../../engine/ai';
import { Injectable, computed, effect, inject, isDevMode, signal } from '@angular/core';
import { AiClient } from '../ai/ai-client';
import { AudioService } from '../audio/audio.service';
import { Haptics } from '../haptics/haptics';
import { checkOnlineServer, OnlineClient, onlineServerUrl } from '../online/online-client';
import { playerId } from '../online/player-id';
import { Seat, SeatStore } from '../online/seat-store';
import { boardFrom, isKing, squareName } from '../../engine/board';
import { createInitialState } from '../../engine/game';
import { DARK, GameState, LIGHT, Move, Outcome, Side } from '../../engine/types';
import { ActionReply, OnlineAction, RoomAction, RoomResult, RoomView, WireState } from '../../protocol/online';
import { defaultSettings, GameController, RejectReason, Settings, UpdateKind } from './game-controller';
import { I18n } from '../i18n/i18n';
import { EN, Strings } from '../i18n/strings';
import { duelChance, duelStake, rostersFrom } from '../../fight/fight';
import { Difficulty } from '../../engine/ai';

/** A duel being fought: who fights, and how well the computer's fighters fight. */
export interface DuelSetup {
  rosters: ReturnType<typeof rostersFrom>;
  /** The side that was ahead on the board (more pieces), or null if level. */
  favourite: Side | null;
  playerSide: Side;
  skill: number;
}

/** How a duel ended: the winner (null: a draw), and the stake (2: double). */
export interface DuelResult {
  winner: Side | null;
  stake: number;
}

/** How well the computer fights a duel, by its level. */
const DUEL_SKILL: Record<Difficulty, number> = {
  beginner: 0.15,
  easy: 0.3,
  intermediate: 0.5,
  hard: 0.7,
  'very-hard': 0.9,
};

const STORAGE_KEY = 'dama.settings.v1';
/** Backstop in case the board never reports a move as settled: no animation is this long. */
const SETTLE_TIMEOUT_MS = 5000;
/** When the computer takes a piece by nfikh, how long it pauses before making its move. */
const NFIKH_PAUSE_MS = 600;
/** After a reconnect, how long to wait before asking for the seat again if the server didn't answer. */
const REJOIN_RETRY_MS = 2000;
/** How often the move timer's countdown is updated on screen. */
const CLOCK_TICK_MS = 250;
/** The last stretch of a turn, when the clock turns red and ticks. */
export const LOW_TIME_MS = 10_000;

/** The move timer for the turn being played. */
export interface TurnClock {
  /** Whose turn it is. */
  side: Side;
  /** When (Date.now()) the time runs out. */
  deadline: number;
  /** The whole time for a turn. */
  totalMs: number;
}

/** Where this player is in an online game, for the screen. Null when not playing online. */
export interface OnlineStatus {
  code: string;
  side: Side;
  opponentJoined: boolean;
  opponentConnected: boolean;
  /**
   * 'reconnecting' from the moment the connection drops until the server has confirmed this
   * player is back in their seat; 'lost' if the server no longer has the game (it restarted).
   */
  connection: 'connected' | 'reconnecting' | 'lost';
  /** The latest problem to tell the player about (e.g. a move the server refused). */
  error: string | null;
  /** When (Date.now()) the opponent was seen to lose their connection, while they're gone. */
  opponentGoneSince: number | null;
  /** Which game in the room this is: a rematch starts the next one. */
  game: number;
  /** Set when the game ended by resigning, an agreed draw, or a claimed win. */
  result: RoomResult | null;
  /** An open draw offer: made by you, or by your opponent (yours to answer). */
  drawOffer: 'you' | 'opponent' | null;
  /** After the game: who has asked for a rematch. */
  rematch: { you: boolean; opponent: boolean };
  /** When (Date.now()) the player may claim the win, while the opponent is gone; else null. */
  claimWinAt: number | null;
  /** The room's move timer, or 0 for none. */
  moveTimeMs: number;
}

/** A refused tap, for the board (a shake) and a short message. */
export interface TapFeedback {
  /** The square tapped. */
  square: number;
  /** The square of the piece to shake (the selected one, or the one tapped), or null. */
  shake: number | null;
  message: string;
  /** Different for every refusal, so the same square can shake twice in a row. */
  id: number;
}

/**
 * What to say about a refused tap. Only what's at the tapped square, never what to do instead:
 * the game gives no hints (which piece can capture, which can be taken by nfikh).
 */
/** How long a refused tap's message stays up. */
const TAP_FEEDBACK_MS = 1800;

/** Whether the online server answered the last check. 'checking' only until the first answer. */
export type OnlineServerState = 'checking' | 'up' | 'down';

/** How to get into an online room, from the home screen. */
export type OnlineEntry = { kind: 'create' } | { kind: 'join'; code: string };


function loadSettings(): Settings {
  const fallback = defaultSettings();
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const saved = { ...fallback, ...(JSON.parse(raw) as Partial<Settings>) };
    // Older saves name levels that no longer exist (novice, very-good).
    return { ...saved, difficulty: normalizeDifficulty(saved.difficulty) };
  } catch {
    return fallback;
  }
}

function saveSettings(settings: Settings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing / quota exceeded — settings just won't persist this session.
  }
}

/**
 * Angular-facing wrapper around GameController: exposes its state as signals and
 * orchestrates the computer's turn (including the "computer opens as Light" case when the
 * human chooses to play Dark). `version` is bumped on every mutation so the computed()s
 * below re-read the (plain, non-reactive) controller.
 */
@Injectable({ providedIn: 'root' })
export class GameService {
  private readonly ai = new AiClient();
  private readonly audio = inject(AudioService);
  private readonly haptics = inject(Haptics);
  private readonly i18n = inject(I18n);
  private readonly controller = new GameController(loadSettings());
  private readonly version = signal(0);

  private lastAnnouncedMove: Move | null = null;
  /** Whether the game was already over at the last update, so the result is announced once. */
  private wasOver = false;
  private updateKindValue: UpdateKind = 'reset';

  readonly thinking = signal(false);
  /** The latest refused tap, while its message is up. */
  readonly tapFeedback = signal<TapFeedback | null>(null);
  private feedbackCount = 0;
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;
  /** What just happened (a move, Undo, New game) in words, for screen readers to announce. */
  readonly announcement = signal('');
  /** A move is still playing out on the board: nobody can move until it has landed. */
  readonly moving = signal(false);
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped for every question put to the computer, and to abandon the one in flight. */
  private aiRequest = 0;
  /** Taps made while a move was still playing out, played once it has (issue #32). */
  private queuedTaps: number[] = [];

  /** The move timer for the turn being played; null while no clock runs. */
  readonly turnClock = signal<TurnClock | null>(null);
  /** Time left on `turnClock`, updated a few times a second; null while no clock runs. */
  readonly turnLeftMs = signal<number | null>(null);
  private clockTicker: ReturnType<typeof setInterval> | null = null;
  /** The last whole second a "hurry up" tick was played for. */
  private tickedSecond: number | null = null;

  /** Made when an online game starts; replaceable in tests. */
  private onlineClientFactory = () => new OnlineClient(onlineServerUrl(), playerId());
  private onlineClient: OnlineClient | null = null;
  /** The seat in the room being played. Every action is sent with it. */
  private onlineSession: Seat | null = null;
  /** Every seat this browser holds, kept across closing the page (see SeatStore). */
  private seats = new SeatStore();
  /** Replaceable in tests. */
  private now = () => Date.now();
  /** How many of the room's actions this copy of the game has played (RoomView.seq). */
  private onlineSeq = 0;
  /**
   * The player's own action the server hasn't confirmed yet, and the room's `seq` before it.
   * If the connection drops, the server may never get it: then it's sent again on rejoin.
   */
  private pendingAction: { action: OnlineAction; seqBefore: number } | null = null;
  readonly online = signal<OnlineStatus | null>(null);
  readonly onlineServer = signal<OnlineServerState>('checking');
  /** Replaceable in tests. */
  private onlineServerProbe = (url: string) => checkOnlineServer(url);
  /** Bumped for every check, so only the latest one's answer counts. */
  private onlineServerChecks = 0;

  /** The side "you" play: the server's say online, the setting vs the computer. */
  readonly playerSide = computed(() => this.online()?.side ?? this.settings().playerSide);

  readonly settings = computed(() => {
    this.version();
    return this.controller.settings;
  });
  readonly state = computed(() => {
    this.version();
    return this.controller.state;
  });
  readonly lastMove = computed(() => {
    this.version();
    return this.controller.lastMove;
  });
  /**
   * Tells Board whether the latest `state()` is reachable from the previous one by playing
   * `lastMove()` (so it can slide the piece hop by hop), by taking a piece by nfikh (it fades
   * out), or is an unrelated jump — new game or undo — that should just snap to the new
   * position with no animation.
   */
  readonly updateKind = computed(() => {
    this.version();
    return this.updateKindValue;
  });
  readonly selection = computed(() => {
    this.version();
    return this.controller.selectionInfo;
  });
  /**
   * How the game stands. Online, the server's result (resigned, agreed draw, claimed win) ends
   * the game too, though the board alone wouldn't say so.
   */
  readonly outcome = computed<Outcome>(() => {
    this.version();
    const duel = this.duelResult();
    if (duel) return duel.winner === null ? { kind: 'draw' } : { kind: 'win', winner: duel.winner };
    const result = this.online()?.result;
    if (result) return result.winner === null ? { kind: 'draw' } : { kind: 'win', winner: result.winner };
    return this.controller.outcome;
  });
  /** Why an online game ended, when it wasn't on the board. */
  readonly endReason = computed<RoomResult['kind'] | 'duel' | null>(() =>
    this.duelResult() ? 'duel' : (this.online()?.result?.kind ?? null),
  );

  // ---- The duel (experimental): vs the computer only, for now ----------------------------

  /** The duel being fought, while the fight screen is up. */
  readonly duel = signal<DuelSetup | null>(null);
  /** How the duel ended: it ends the game. */
  readonly duelResult = signal<DuelResult | null>(null);
  /**
   * Whether you may challenge the computer to a duel now: a game vs the computer, your turn,
   * nothing moving, and a position the duel is for (see duelChance: nearly over, or going
   * nowhere). Null when not; else who was ahead.
   */
  readonly duelOffer = computed(() => {
    this.version();
    if (this.controller.settings.mode !== 'computer' || this.online()) return null;
    if (this.duel() || this.duelResult() || this.thinking() || this.moving()) return null;
    if (this.controller.outcome.kind !== 'ongoing' || !this.isHumanTurn()) return null;
    return duelChance(this.controller.state);
  });

  /** Dev builds, for tests: the game continues from these pieces, the player to move. */
  private testPosition(pieces: Parameters<typeof boardFrom>[0], quietMoves: number): void {
    const settings = this.controller.settings;
    this.controller.loadPosition({
      ...createInitialState(settings.strictMode),
      board: boardFrom(pieces),
      toMove: settings.mode === 'pvp' ? LIGHT : settings.playerSide,
      quietMoves,
    });
    this.duelResult.set(null);
    this.bump();
    this.restartClock();
  }

  /** The computer always accepts: behind, it's its only chance; ahead, it plays for double. */
  startDuel(): void {
    const offer = this.duelOffer();
    if (!offer) return;
    const settings = this.controller.settings;
    this.setClock(null);
    this.duel.set({
      rosters: rostersFrom(this.controller.state),
      favourite: offer.favourite,
      playerSide: settings.playerSide,
      skill: DUEL_SKILL[settings.difficulty],
    });
  }

  /** The fight is over: its winner wins the game (a draw draws it), at the duel's stake. */
  finishDuel(winner: Side | null): void {
    const duel = this.duel();
    if (!duel) return;
    this.duel.set(null);
    this.duelResult.set({ winner, stake: duelStake(duel.favourite, winner) });
    this.bump();
  }
  readonly pieceCounts = computed(() => {
    this.version();
    return this.controller.pieceCounts;
  });
  readonly lastNfikh = computed(() => {
    this.version();
    return this.controller.lastNfikh;
  });
  readonly canUndo = computed(() => {
    this.version();
    return this.controller.canUndo();
  });
  /** Every turn played so far, for the move list. */
  readonly plies = computed(() => {
    this.version();
    return this.controller.plies;
  });
  /** The side whose turn was just skipped because its time ran out, until the next move. */
  readonly lastTimeout = computed(() => {
    this.version();
    return this.controller.lastTimeout;
  });
  /** How long each turn may take, in ms; 0 for no timer. Online, the room's setting. */
  readonly moveTimeMs = computed(() => {
    const online = this.online();
    return online ? online.moveTimeMs : this.settings().moveTime * 1000;
  });

  constructor() {
    this.audio.setSoundOn(this.controller.settings.soundOn);
    this.audio.setMusicOn(this.controller.settings.musicOn);
    this.haptics.setOn(this.controller.settings.vibrationOn);

    effect(() => {
      const settings = this.settings();
      this.audio.setSoundOn(settings.soundOn);
      this.audio.setMusicOn(settings.musicOn);
      this.haptics.setOn(settings.vibrationOn);
    });

    effect(() => {
      const move = this.lastMove();
      const settings = this.perspective();
      // Undo brings back an older `lastMove`, but nothing was just played: no sound for it.
      const justPlayed = this.updateKind() === 'move';
      if (move && move !== this.lastAnnouncedMove) {
        this.lastAnnouncedMove = move;
        if (justPlayed) {
          this.announceMove(move, settings);
          this.announcement.set(describeMove(move, settings, this.i18n.t()));
        }
      }
    });

    effect(() => {
      const outcome = this.outcome();
      const settings = this.perspective();
      // `outcome()` is a fresh object on every update, so compare what it says, not identity:
      // only the move that ends the game plays the jingle, not every tap or toggle after it.
      const justEnded = outcome.kind !== 'ongoing' && !this.wasOver;
      this.wasOver = outcome.kind !== 'ongoing';
      if (justEnded && outcome.kind === 'win') {
        const playerLost = settings.mode !== 'pvp' && outcome.winner !== settings.playerSide;
        if (playerLost) this.audio.loss();
        else {
          this.audio.win();
          this.haptics.win();
        }
      }
    });
    // No game starts on its own: the home screen starts one with newGame().
    if (isDevMode() && typeof window !== 'undefined') {
      // Dev builds only, for Playwright: jump to a position, e.g. one where a duel can be called.
      (window as unknown as { damaTest: unknown }).damaTest = {
        position: (pieces: Parameters<typeof boardFrom>[0], quietMoves = 0) => this.testPosition(pieces, quietMoves),
        // The fight itself is tested in src/fight; this skips to its end.
        endDuel: (winner: 'light' | 'dark' | null) => this.finishDuel(winner === null ? null : winner === 'light' ? LIGHT : DARK),
      };
    }
  }

  tapSquare(square: number): void {
    // A duel ends the game: the board takes no more moves.
    if (this.duel() || this.duelResult()) return;
    // A move is still playing out: this tap waits for it to land (see boardSettled).
    if (this.moving()) {
      this.queuedTaps.push(square);
      return;
    }
    if (this.thinking() || !this.isHumanTurn()) {
      if (this.controller.outcome.kind === 'ongoing') this.rejectTap(square, null, this.waitMessage());
      return;
    }
    const result = this.controller.tapSquare(square);
    if (result === 'move') this.startMove();
    if (result === 'nfikh') this.showNfikh();
    if (result === 'illegal') {
      const { reason } = this.controller.rejection!;
      // Shake the piece the player meant to move: the selected one, or the one tapped.
      const shake = this.controller.selectionInfo.selected ?? (this.controller.state.board[square] !== 0 ? square : null);
      this.rejectTap(square, shake, this.i18n.t().tap[reason]);
    }
    this.bump();
    if ((result === 'move' || result === 'nfikh') && this.online()) this.sendOnline(result);
  }

  /** Why it isn't the player's turn to tap, in a few words. */
  private waitMessage(): string {
    const tap = this.i18n.t().tap;
    const online = this.online();
    if (online) {
      if (online.connection !== 'connected') return tap.reconnecting;
      if (!online.opponentJoined) return tap.waitFriend;
      return tap.waitOpponent;
    }
    return tap.waitComputer;
  }

  /**
   * A refused tap: a short "nope" sound, the piece shakes (if there is one to shake), and a
   * few words say what's wrong. The message goes away by itself.
   */
  private rejectTap(square: number, shake: number | null, message: string): void {
    const feedback: TapFeedback = { square, shake, message, id: ++this.feedbackCount };
    this.tapFeedback.set(feedback);
    this.audio.nope();
    this.haptics.nope();
    if (this.feedbackTimer !== null) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => {
      if (this.tapFeedback() === feedback) this.tapFeedback.set(null);
    }, TAP_FEEDBACK_MS);
  }

  /**
   * Called by the board once a move has finished playing out. Only now does the turn really
   * pass: the computer starts thinking, or the other player's taps are accepted.
   */
  boardSettled(): void {
    if (!this.moving()) return;
    this.stopMoving();
    // Taps made in the meantime, in order, until one of them starts another move: the rest
    // then wait for that one to land.
    while (this.queuedTaps.length > 0 && !this.moving()) this.tapSquare(this.queuedTaps.shift()!);
    this.restartClock();
    void this.maybeTriggerComputer();
  }

  undo(): void {
    if (this.thinking() || this.duel()) return;
    this.duelResult.set(null);
    this.controller.undo();
    this.abandonComputerMove();
    this.stopMoving();
    this.updateKindValue = 'reset';
    this.announcement.set(this.i18n.t().announce.undone);
    this.bump();
    this.restartClock();
  }

  /** A new offline game (vs the computer or 1v1). Leaves the online room, if in one. */
  newGame(partial?: Partial<Settings>): void {
    this.leaveOnline();
    this.duel.set(null);
    this.duelResult.set(null);
    this.controller.newGame(partial);
    this.abandonComputerMove();
    this.stopMoving();
    this.updateKindValue = 'reset';
    this.announcement.set('New game.');
    this.bump();
    saveSettings(this.controller.settings);
    this.restartClock();
    void this.maybeTriggerComputer();
  }

  updateSettings(partial: Partial<Settings>): void {
    // Online, the rules were fixed when the room was made: both players play the same game.
    if (this.online() && partial.strictMode !== undefined) {
      const { strictMode: _ignored, ...rest } = partial;
      partial = rest;
    }
    this.controller.updateSettings(partial);
    this.bump();
    saveSettings(this.controller.settings);
    // A reply being worked out under the old strict-mode setting may not be legal any more.
    if (partial.strictMode !== undefined && this.thinking()) {
      this.abandonComputerMove();
      void this.maybeTriggerComputer();
    }
  }

  isHumanTurn(): boolean {
    const settings = this.controller.settings;
    if (settings.mode === 'pvp') return true;
    if (settings.mode === 'online') {
      const online = this.online();
      return (
        !!online &&
        online.opponentJoined &&
        online.connection === 'connected' &&
        online.result === null &&
        this.controller.state.toMove === online.side
      );
    }
    return this.controller.state.toMove === settings.playerSide;
  }

  /**
   * Creates or joins an online room. Resolves with an error to show the player, or null once
   * they're in the room (which may still be waiting for the friend to join).
   */
  async startOnline(entry: OnlineEntry, partial: Partial<Settings> = {}): Promise<string | null> {
    this.leaveOnline();
    this.controller.updateSettings(partial);
    saveSettings(this.controller.settings);

    const client = this.connectOnline();
    const settings = this.controller.settings;

    // A room this browser already has a seat in (e.g. Safari was closed mid-game): take the
    // seat back, rather than ask to join and be told the room is full.
    const ownSeat = entry.kind === 'join' ? this.seats.seatIn(entry.code) : null;
    if (ownSeat) {
      const back = await client.rejoin(ownSeat.code, ownSeat.token);
      if (client !== this.onlineClient) return 'Cancelled.';
      if (back.ok) {
        this.setSession(ownSeat);
        this.enterRoom(back.view);
        return null;
      }
      if ('unreachable' in back) {
        this.leaveOnline();
        return back.error;
      }
      this.seats.forget(ownSeat.code); // that game is over: try joining as a new player
    }

    const reply =
      entry.kind === 'create'
        ? await client.create(settings.playerSide, settings.strictMode, settings.moveTime)
        : await client.join(entry.code);
    if (client !== this.onlineClient) return 'Cancelled.'; // left again before the server answered
    if (!reply.ok) {
      this.leaveOnline();
      return reply.error;
    }
    this.setSession({ code: reply.view.code, token: reply.token });
    this.enterRoom(reply.view);
    return null;
  }

  /**
   * Back into the game this browser was playing when the page was reloaded or closed, if
   * there was one and the player didn't leave it. Resolves true if so.
   */
  async resumeOnline(): Promise<boolean> {
    const seat = this.seats.current();
    if (!seat) return false;
    const client = this.connectOnline();
    const reply = await client.rejoin(seat.code, seat.token);
    if (client !== this.onlineClient) return false;
    if (!reply.ok) {
      this.leaveOnline();
      // The room is gone: forget the seat. (Unreachable: keep it, the server may be back later.)
      if (!('unreachable' in reply)) this.seats.forget(seat.code);
      return false;
    }
    this.setSession(seat);
    this.enterRoom(reply.view);
    return true;
  }

  /**
   * Asks whether the online server is there, for the home screen's Online button. Until the
   * answer comes back, the previous one stands (so the button doesn't flicker on a re-check).
   */
  async checkOnlineServer(): Promise<void> {
    const check = ++this.onlineServerChecks;
    const up = await this.onlineServerProbe(onlineServerUrl());
    if (check === this.onlineServerChecks) this.onlineServer.set(up ? 'up' : 'down');
  }

  /**
   * Leaves the online room, if in one. The friend sees this player as disconnected. The seat
   * is kept, so joining the same code again takes it back; but opening the site again no
   * longer jumps into this game.
   */
  leaveOnline(): void {
    this.pendingAction = null;
    this.onlineClient?.close();
    this.onlineClient = null;
    this.online.set(null);
    this.onlineSession = null;
    this.seats.leave();
    this.setClock(null);
  }

  private setSession(seat: Seat): void {
    this.onlineSession = seat;
    this.seats.enter(seat);
  }

  /** The server doesn't have this game any more: forget its seat. */
  private gameGone(error: string): void {
    this.updateOnline({ connection: 'lost', error });
    if (this.onlineSession) this.seats.forget(this.onlineSession.code);
  }

  private connectOnline(): OnlineClient {
    const client = this.onlineClientFactory();
    this.onlineClient = client;
    client.onUpdate = (view) => {
      if (client === this.onlineClient && this.online()) this.applyRoomView(view, false);
    };
    client.onConnection = (connection, reconnected) => {
      if (client !== this.onlineClient || !this.online()) return;
      if (connection === 'reconnecting') this.updateOnline({ connection: 'reconnecting' });
      // Back, but not in the seat yet: still "reconnecting" until the server says so.
      else if (reconnected) void this.rejoinAfterDrop(client);
    };
    return client;
  }

  /** Socket.IO reconnects by itself; then the server has to be told which seat this is. */
  private async rejoinAfterDrop(client: OnlineClient): Promise<void> {
    const session = this.onlineSession;
    if (!session) return;
    const reply = await client.rejoin(session.code, session.token);
    if (client !== this.onlineClient) return;
    if (reply.ok) {
      this.updateOnline({ connection: 'connected', error: null });
      const pending = this.pendingAction;
      if (pending && reply.view.seq === pending.seqBefore) {
        // The server never got the move made just before the drop (its queued copy was given
        // up on). This copy of the game is still at that move: send it again.
        this.onlineSeq = pending.seqBefore;
        this.sendAction(pending.action);
        return;
      }
      this.pendingAction = null;
      this.applyRoomView(reply.view, false);
    } else if (!('unreachable' in reply)) {
      // The server is back but doesn't have the game (it restarted, or the room expired).
      this.gameGone(reply.error);
    }
    // Unreachable: still reconnecting. If the connection drops again, Socket.IO says so when
    // it's back; if it stayed up and this request just went unanswered, ask again shortly.
    else setTimeout(() => {
      if (client === this.onlineClient && this.online()?.connection === 'reconnecting') void this.rejoinAfterDrop(client);
    }, REJOIN_RETRY_MS);
  }

  private enterRoom(view: RoomView): void {
    this.abandonComputerMove();
    this.controller.newGame({ mode: 'online' });
    this.online.set({
      code: view.code,
      side: view.yourSide,
      opponentJoined: view.opponentJoined,
      opponentConnected: view.opponentConnected,
      connection: 'connected',
      error: null,
      opponentGoneSince: null,
      game: view.game,
      result: null,
      drawOffer: null,
      rematch: { you: false, opponent: false },
      claimWinAt: null,
      moveTimeMs: view.moveTimeMs ?? 0,
    });
    this.applyRoomView(view, true);
  }

  /**
   * Brings this copy of the game in line with the server's. The opponent's latest action is
   * played here like a computer move, so it animates and makes its sound; anything else
   * that doesn't add up (a missed update, a refused move) snaps to the server's position.
   */
  private applyRoomView(view: RoomView, snap: boolean): void {
    const online = this.online();
    if (!online) return;
    // A rematch: the next game, maybe with the other colour. Start it fresh.
    const nextGame = view.game !== online.game;
    if (nextGame) {
      this.controller.newGame({ mode: 'online' });
      this.pendingAction = null;
      snap = true;
    }
    // The game has moved on since the last problem: the message is old news.
    const movedOn = nextGame || (!snap && view.seq !== this.onlineSeq);
    const opponentGone = view.opponentJoined && !view.opponentConnected;
    const now = this.now();
    this.online.set({
      ...online,
      side: view.yourSide,
      opponentJoined: view.opponentJoined,
      opponentConnected: view.opponentConnected,
      error: movedOn ? null : online.error,
      opponentGoneSince: opponentGone ? (online.opponentGoneSince ?? now - (view.opponentGoneForMs ?? 0)) : null,
      game: view.game,
      result: view.result,
      drawOffer: view.drawOffer,
      rematch: view.rematch,
      claimWinAt: view.opponentGoneForMs === null ? null : now + Math.max(0, view.claimWinAfterMs - view.opponentGoneForMs),
      moveTimeMs: view.moveTimeMs ?? 0,
    });

    // The opponent's action, or either player's turn skipped by the server's clock.
    const last = view.lastAction;
    const theirsToPlay = !snap && view.seq === this.onlineSeq + 1 && last !== null && (last.by !== online.side || last.kind === 'timeout');
    if (theirsToPlay && last) {
      this.onlineSeq = view.seq;
      this.playRoomAction(last);
    }

    const inStep = !snap && view.seq === this.onlineSeq && sameState(this.controller.state, view.state);
    if (!inStep) {
      this.controller.loadHistory(view.actions ?? [], fromWire(view.state));
      this.onlineSeq = view.seq;
      this.stopMoving();
      this.queuedTaps = [];
      this.updateKindValue = 'reset';
    }
    // The server keeps the time online: its clock, from what's left on it as it sent this.
    this.setClock(
      view.turnLeftMs === null || view.turnLeftMs === undefined || !view.moveTimeMs
        ? null
        : { side: view.state.toMove, deadline: now + view.turnLeftMs, totalMs: view.moveTimeMs },
    );
    this.bump();
  }

  private playRoomAction(action: RoomAction): void {
    if (action.kind === 'timeout') {
      this.skipTurn();
      return;
    }
    if (action.kind === 'nfikh') {
      this.controller.takeForfeit(action.square);
      this.showNfikh();
      return;
    }
    const move = this.controller.legalMoves.find((m) => samePath(m.path, action.path));
    if (!move) return; // applyRoomView sees the mismatch and snaps to the server's position
    this.controller.applyExternalMove(move);
    this.startMove();
  }

  /** Tells the server about the player's own action, already shown on the board. */
  private sendOnline(result: 'move' | 'nfikh'): void {
    const action: OnlineAction =
      result === 'nfikh'
        ? { kind: 'nfikh', square: this.controller.lastNfikh!.square }
        : { kind: 'move', path: this.controller.lastMove!.path };
    this.sendAction(action);
    // The opponent's clock starts now; the server's update brings its exact time shortly.
    const online = this.online();
    if (result === 'move' && online && online.moveTimeMs > 0) {
      this.setClock({ side: this.controller.state.toMove, deadline: this.now() + online.moveTimeMs, totalMs: online.moveTimeMs });
    }
  }

  private sendAction(action: OnlineAction): void {
    const client = this.onlineClient;
    const session = this.onlineSession;
    if (!client || !session) return;
    const pending = { action, seqBefore: this.onlineSeq };
    this.pendingAction = pending;
    this.onlineSeq++;
    void client.act(session.code, session.token, action).then((reply) => {
      if (client !== this.onlineClient) return;
      // No answer in time: the connection dropped. The action may still get there once it's
      // back, or be sent again on rejoin (see rejoinAfterDrop), so this isn't a refusal.
      if (!reply.ok && 'unreachable' in reply) return;
      if (this.pendingAction === pending) this.pendingAction = null;
      if (reply.ok) {
        this.updateOnline({ error: null });
        return;
      }
      if (reply.view) {
        this.updateOnline({ error: reply.error });
        this.applyRoomView(reply.view, true);
      } else {
        // Refused without a position: the server doesn't have this game any more.
        this.gameGone(reply.error);
      }
    });
  }

  /** Online, game on: ends it, and the opponent wins. */
  resign(): void {
    this.sendRequest((client, seat) => client.resign(seat.code, seat.token));
  }

  /** Online, game on: offers the opponent a draw. */
  offerDraw(): void {
    this.sendRequest((client, seat) => client.offerDraw(seat.code, seat.token));
  }

  /** Online: accepts or declines the opponent's draw offer. */
  answerDraw(accept: boolean): void {
    this.sendRequest((client, seat) => client.answerDraw(seat.code, seat.token, accept));
  }

  /** Online: wins, once the opponent has been gone long enough (the server checks). */
  claimWin(): void {
    this.sendRequest((client, seat) => client.claimWin(seat.code, seat.token));
  }

  /** Online, after a game: asks for a rematch (`yes`), or turns one down / takes it back. */
  askRematch(yes: boolean): void {
    this.sendRequest((client, seat) => client.rematch(seat.code, seat.token, yes));
  }

  /**
   * Sends one of the requests above. The server's answer comes as a room update to both
   * players, so only a refusal needs handling here.
   */
  private sendRequest(send: (client: OnlineClient, seat: Seat) => Promise<ActionReply | { ok: false; error: string; unreachable: true }>): void {
    const client = this.onlineClient;
    const seat = this.onlineSession;
    if (!client || !seat) return;
    void send(client, seat).then((reply) => {
      if (client !== this.onlineClient) return;
      this.updateOnline({ error: reply.ok ? null : reply.error });
    });
  }

  private updateOnline(change: Partial<OnlineStatus>): void {
    const online = this.online();
    if (online) this.online.set({ ...online, ...change });
  }

  /** Settings as "you" see them: online, `playerSide` is the side the server gave you. */
  private perspective(): Settings {
    const settings = this.settings();
    return { ...settings, playerSide: this.playerSide() };
  }

  private async maybeTriggerComputer(): Promise<void> {
    const settings = this.controller.settings;
    if (settings.mode !== 'computer') return;
    if (this.controller.outcome.kind !== 'ongoing' || this.duelResult() || this.duel()) return;
    if (this.controller.state.toMove === settings.playerSide) return;
    if (this.thinking() || this.moving()) return;

    const request = ++this.aiRequest;
    this.thinking.set(true);
    const reply = await this.ai.chooseTurn({
      board: this.controller.state.board,
      side: this.controller.state.toMove,
      forfeitable: this.controller.state.forfeitable,
      options: { difficulty: settings.difficulty, strictMode: settings.strictMode },
    });
    // New game, undo or a strict-mode change while it was thinking: this reply belongs to a
    // position that's gone, and the new one has already been dealt with.
    if (request !== this.aiRequest) return;

    // Taking a piece by nfikh comes first, with a beat so the player sees what happened.
    if (reply && reply.nfikh !== null && this.controller.state.forfeitable.includes(reply.nfikh)) {
      this.controller.takeForfeit(reply.nfikh);
      this.showNfikh();
      this.bump();
      await delay(NFIKH_PAUSE_MS);
      if (request !== this.aiRequest) return;
    }
    this.thinking.set(false);

    // Only ever play a move that's legal in the current position.
    const move = reply && this.controller.legalMoves.find((m) => sameMove(m, reply.move));
    if (move) {
      this.controller.applyExternalMove(move);
      this.startMove();
      this.bump();
    }
  }

  /**
   * Forgets the computer's reply still being worked out, if any (it will be ignored), and any
   * taps still waiting for a move to land: the position they were meant for is gone.
   */
  private abandonComputerMove(): void {
    this.aiRequest++;
    this.thinking.set(false);
    this.queuedTaps = [];
  }

  private showNfikh(): void {
    this.updateKindValue = 'nfikh';
    this.audio.capture(1);
  }

  // ---- The move timer ------------------------------------------------------------------

  /**
   * Offline: starts the clock for the turn about to be played, if there's one to run: a move
   * timer is set, the game is on, nothing is still moving, and it's a person's turn (the
   * computer has no clock). Online the server keeps the time (see applyRoomView).
   */
  private restartClock(): void {
    if (this.online()) return;
    const settings = this.controller.settings;
    const totalMs = settings.moveTime * 1000;
    const side = this.controller.state.toMove;
    const personToMove = settings.mode === 'pvp' || side === settings.playerSide;
    const run =
      totalMs > 0 && personToMove && !this.moving() && this.controller.outcome.kind === 'ongoing' && !this.duel() && !this.duelResult();
    this.setClock(run ? { side, deadline: this.now() + totalMs, totalMs } : null);
  }

  private setClock(clock: TurnClock | null): void {
    this.turnClock.set(clock);
    this.tickedSecond = null;
    if (clock === null) {
      if (this.clockTicker !== null) clearInterval(this.clockTicker);
      this.clockTicker = null;
      this.turnLeftMs.set(null);
      return;
    }
    this.clockTick();
    if (this.clockTicker === null) this.clockTicker = setInterval(() => this.clockTick(), CLOCK_TICK_MS);
  }

  /**
   * Counts down: the time left for the screen, a soft tick each second of the player's own
   * last 10 seconds, and, offline, the turn skipped when the time is up. (Online the server
   * skips it and says so.)
   */
  private clockTick(): void {
    const clock = this.turnClock();
    if (!clock) return;
    const left = Math.max(0, clock.deadline - this.now());
    this.turnLeftMs.set(left);
    const second = Math.ceil(left / 1000);
    if (left > 0 && left <= LOW_TIME_MS && second !== this.tickedSecond && this.isOwnClock(clock.side)) {
      this.tickedSecond = second;
      this.audio.clockTick();
    }
    if (left === 0 && !this.online()) this.timeUp();
  }

  /** Whether the clock running is the player's own, the one to hurry them (both sides in 1v1). */
  private isOwnClock(side: Side): boolean {
    return this.controller.settings.mode === 'pvp' || side === this.playerSide();
  }

  /** Offline: the time for the turn ran out. */
  private timeUp(): void {
    if (this.moving() || this.controller.outcome.kind !== 'ongoing') {
      this.setClock(null);
      return;
    }
    this.skipTurn();
    this.bump();
    this.restartClock();
    void this.maybeTriggerComputer();
  }

  /** The side to move ran out of time: its turn is skipped. */
  private skipTurn(): void {
    const side = this.controller.state.toMove;
    this.controller.passTurn();
    this.queuedTaps = [];
    this.updateKindValue = 'reset';
    this.audio.nope();
    this.announcement.set(`${this.whoIs(side)} ran out of time: the turn is skipped.`);
  }

  /** "You", "Opponent", "Computer", or the side's colour in 1v1. */
  private whoIs(side: Side): string {
    return playerName(side, this.perspective());
  }

  private startMove(): void {
    this.updateKindValue = 'move';
    this.moving.set(true);
    // Offline, the next turn's clock starts once this move has landed.
    if (!this.online()) this.setClock(null);
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.boardSettled(), SETTLE_TIMEOUT_MS);
  }

  private stopMoving(): void {
    this.moving.set(false);
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = null;
  }

  /**
   * Picks which sound(s) a just-played move gets: a capture plays a hit per piece taken
   * (louder/heavier if the mover is a king), and a captured king additionally layers a
   * triumphant or ominous cue on top, depending on whether the move was ours or the
   * opponent's (vs the computer or online; there's no "ours" in 1v1, so it stays neutral there).
   */
  private announceMove(move: Move, settings: Settings): void {
    if (move.captures.length === 0) {
      this.audio.moveTap();
    } else if (isKing(move.piece)) {
      this.audio.kingCapture(move.captures.length);
    } else {
      this.audio.capture(move.captures.length);
    }

    if (move.capturedKing) {
      const moverSide = Math.sign(move.piece);
      const moveWasOpponents = settings.mode !== 'pvp' && moverSide !== settings.playerSide;
      if (moveWasOpponents) this.audio.kingLost();
      else this.audio.kingCaptured();
    }

    if (move.promotes) this.audio.promotion();

    // Vibration: your own moves only (both players' in 1v1, where the phone is shared); of the
    // opponent's, only one that takes your king. The biggest event wins, not a stack of buzzes.
    const mine = settings.mode === 'pvp' || Math.sign(move.piece) === settings.playerSide;
    if (move.capturedKing) this.haptics.kingTaken();
    else if (!mine) return;
    else if (move.promotes) this.haptics.promotion();
    else if (move.captures.length > 0) this.haptics.capture(move.captures.length);
    else this.haptics.move();
  }

  private bump(): void {
    this.version.update((v) => v + 1);
  }
}

/**
 * A move in words, e.g. "Computer played c7 to b6." or "You played c3 takes e5 takes g7,
 * 2 pieces captured, promoted to king." Vs the computer it says "You"/"Computer", online
 * "You"/"Opponent"; in 1v1 it names the side.
 */
export function describeMove(move: Move, settings: Settings, t: Strings = EN): string {
  const who = playerName(Math.sign(move.piece) as Side, settings, t);
  const route = move.path.map(squareName).join(move.captures.length > 0 ? t.announce.takes : t.announce.to);
  const details: string[] = [];
  if (move.captures.length > 1) details.push(t.announce.piecesCaptured(move.captures.length));
  if (move.capturedKing) details.push(t.announce.kingCaptured);
  if (move.promotes) details.push(t.announce.promoted);
  return t.announce.played(who, [route, ...details].join(t.lang === 'ar' ? '، ' : ', '));
}

/** Who plays `side`: "You" and "Computer" or "Opponent", or in 1v1 the side's colour. */
export function playerName(side: Side, settings: Settings, t: Strings = EN): string {
  if (settings.mode === 'pvp') return side === LIGHT ? t.white : t.black;
  if (side === settings.playerSide) return t.you;
  return settings.mode === 'online' ? t.opponent : t.computer;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fromWire(state: WireState): GameState {
  return { ...state, board: Int8Array.from(state.board), timeouts: state.timeouts ?? { light: 0, dark: 0 } };
}

function sameState(local: GameState, remote: WireState): boolean {
  return (
    local.toMove === remote.toMove &&
    local.board.length === remote.board.length &&
    local.board.every((cell, i) => cell === remote.board[i]) &&
    local.forfeitable.length === remote.forfeitable.length &&
    local.forfeitable.every((square) => remote.forfeitable.includes(square)) &&
    // An older server sends no time-outs.
    (remote.timeouts === undefined || (local.timeouts.light === remote.timeouts.light && local.timeouts.dark === remote.timeouts.dark))
  );
}

function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((square, i) => square === b[i]);
}

function sameMove(a: Move, b: Move): boolean {
  return (
    a.path.length === b.path.length &&
    a.path.every((square, i) => square === b.path[i]) &&
    a.captures.length === b.captures.length &&
    a.captures.every((square, i) => square === b.captures[i])
  );
}

export { DARK, LIGHT };
