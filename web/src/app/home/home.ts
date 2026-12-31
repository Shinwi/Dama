import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { DIFFICULTIES, Difficulty } from '../../engine/ai';
import { DARK, LIGHT, Side } from '../../engine/types';
import { BoardTheme, GameMode, MOVE_TIMES, Settings } from '../game/game-controller';
import { OnlineEntry, OnlineServerState } from '../game/game.service';
import { I18n } from '../i18n/i18n';
import { Flag } from '../i18n/flag';

export type GameSetup = Pick<Settings, 'mode' | 'difficulty' | 'playerSide' | 'boardTheme' | 'moveTime'> & {
  /** Set when mode is 'online': make a new room, or join a friend's. */
  online?: OnlineEntry;
};

/**
 * The start screen, in two steps. First the lobby: the language switch, Quick play (one tap
 * starts the last kind of game again) and a tile per opponent. A tile opens the setup: the
 * difficulty and colour (vs computer), or a room to create or join (online), the move timer
 * and the board pattern, then Start game. Presentational like Board: it starts from
 * `settings` and hands the choices back through `start`; App starts the game.
 */
@Component({
  selector: 'app-home',
  imports: [Flag],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  readonly settings = input.required<Settings>();
  /** A room code from an invite link (`?room=K7QX`): opens on "Join room" with it filled in. */
  readonly inviteCode = input<string | null>(null);
  /** Whether the online server is there: the Online option only shows when it is. */
  readonly onlineServer = input<OnlineServerState>('checking');
  /** Connecting to the online server: the start button waits. */
  readonly busy = input(false);
  /** Why the last attempt to get into a room failed. */
  readonly error = input<string | null>(null);
  readonly start = output<GameSetup>();

  protected readonly LIGHT = LIGHT;
  protected readonly DARK = DARK;

  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly themes: BoardTheme[] = ['classic', 'wood', 'green'];

  /** The lobby, or the setup for the opponent picked there. An invite link opens the setup. */
  readonly view = linkedSignal<'lobby' | 'setup'>(() => (this.inviteCode() ? 'setup' : 'lobby'));

  /** The opponent the player picked (or last played, or an invite link's "online"). */
  private readonly chosenMode = linkedSignal<GameMode>(() => (this.inviteCode() ? 'online' : this.settings().mode));
  /**
   * What's actually selected: Online falls back to Vs computer while the server isn't there,
   * and comes back by itself if the server turns up, unless the player has picked since.
   */
  protected readonly mode = computed<GameMode>(() => {
    const mode = this.chosenMode();
    return mode === 'online' && this.onlineServer() !== 'up' ? 'computer' : mode;
  });
  protected readonly onlineAvailable = computed(() => this.onlineServer() === 'up');
  /** An invite link was opened, but there's no server to join through. */
  protected readonly inviteUnavailable = computed(() => !!this.inviteCode() && this.onlineServer() === 'down');
  protected readonly onlineEntry = linkedSignal<'create' | 'join'>(() => (this.inviteCode() ? 'join' : 'create'));
  protected readonly roomCode = linkedSignal(() => this.inviteCode() ?? '');
  protected readonly difficulty = linkedSignal<Difficulty>(() => this.settings().difficulty);
  protected readonly levels = DIFFICULTIES;
  protected readonly playerSide = linkedSignal<Side>(() => this.settings().playerSide);
  protected readonly boardTheme = linkedSignal<BoardTheme>(() => this.settings().boardTheme);
  protected readonly moveTime = linkedSignal(() => this.settings().moveTime);

  protected readonly moveTimes = MOVE_TIMES;

  protected timeLabel(seconds: number): string {
    const home = this.t().home;
    return seconds === 0 ? home.noTimer : seconds % 60 === 0 ? home.minutes(seconds / 60) : home.seconds(seconds);
  }

  /** Quick play replays the last offline kind of game: online needs a room, so it's vs computer then. */
  protected readonly quickMode = computed<GameMode>(() => (this.settings().mode === 'pvp' ? 'pvp' : 'computer'));
  protected readonly quickSummary = computed(() => {
    const t = this.t();
    return this.quickMode() === 'pvp' ? t.setup.pvp : t.setup.computer(t.levels[this.settings().difficulty]);
  });

  protected readonly modeTitle = computed(() => {
    const home = this.t().home;
    return { computer: home.vsComputer, pvp: home.pvp, online: home.online }[this.mode()];
  });
  /** Joining a room plays by its creator's timer, so there's nothing to pick then. */
  protected readonly showMoveTime = computed(() => this.mode() !== 'online' || this.onlineEntry() === 'create');

  /** The 4×4 corner of the board drawn in each pattern's swatch. */
  protected readonly swatchSquares = Array.from({ length: 16 }, (_, i) => (Math.floor(i / 4) + i) % 2 === 1);

  protected readonly startLabel = computed(() => {
    const home = this.t().home;
    if (this.busy()) return home.connecting;
    if (this.mode() !== 'online') return home.startGame;
    return this.onlineEntry() === 'create' ? home.createRoom : home.joinRoom;
  });

  protected readonly canStart = computed(
    () => !this.busy() && !(this.mode() === 'online' && this.onlineEntry() === 'join' && this.roomCode().trim().length === 0),
  );

  openSetup(mode: GameMode): void {
    this.chosenMode.set(mode);
    this.view.set('setup');
  }

  /** Quick play: the last settings as they are, no questions. */
  quickPlay(): void {
    const settings = this.settings();
    this.start.emit({
      mode: this.quickMode(),
      difficulty: settings.difficulty,
      playerSide: settings.playerSide,
      boardTheme: settings.boardTheme,
      moveTime: settings.moveTime,
    });
  }

  setRoomCode(event: Event): void {
    this.roomCode.set((event.target as HTMLInputElement).value.toUpperCase());
  }

  startGame(): void {
    if (!this.canStart()) return;
    const online: OnlineEntry | undefined =
      this.mode() !== 'online'
        ? undefined
        : this.onlineEntry() === 'create'
          ? { kind: 'create' }
          : { kind: 'join', code: this.roomCode().trim() };
    this.start.emit({
      mode: this.mode(),
      difficulty: this.difficulty(),
      playerSide: this.playerSide(),
      boardTheme: this.boardTheme(),
      moveTime: this.moveTime(),
      online,
    });
  }
}
