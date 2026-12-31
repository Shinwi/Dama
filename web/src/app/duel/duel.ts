import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DARK, LIGHT, Side } from '../../engine/types';
import { botInput, freshBotMemory } from '../../fight/bot';
import {
  activeFighter,
  ARENA_WIDTH,
  COUNTDOWN_TICKS,
  createFight,
  FightEvent,
  FightInput,
  FightState,
  NO_INPUT,
  stepFight,
  TICKS_PER_SECOND,
} from '../../fight/fight';
import { AudioService } from '../audio/audio.service';
import { Haptics } from '../haptics/haptics';
import { I18n } from '../i18n/i18n';
import { camera, DARK_PALETTE, drawArena, drawFighter, drawSpark, LIGHT_PALETTE, View } from './draw';

type Button = keyof FightInput;
type Roster = { men: number; kings: number };

const TICK_MS = 1000 / TICKS_PER_SECOND;
/** How long the result shows before the game-over sheet takes over. */
const RESULT_MS = 1800;

interface Spark {
  x: number;
  y: number;
  age: number;
  big: boolean;
  blocked: boolean;
}

/**
 * The duel: the pieces left on the board fight it out as stick figures, you against the
 * computer. The fight itself is src/fight (pure, 30 ticks a second); this screen runs it,
 * draws it on a canvas, and reads the buttons: touch buttons on a phone, keys on a laptop.
 * You're always drawn on the left. When it's over it says who won, then `finished` tells
 * the game.
 */
@Component({
  selector: 'app-duel',
  templateUrl: './duel.html',
  styleUrl: './duel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'dialog', 'aria-modal': 'true', '[attr.aria-label]': 't().duel.duel', 'data-testid': 'duel' },
})
export class Duel {
  protected readonly t = inject(I18n).t;
  private readonly audio = inject(AudioService);
  private readonly haptics = inject(Haptics);

  readonly rosters = input.required<{ light: Roster; dark: Roster }>();
  readonly playerSide = input.required<Side>();
  /** The computer fighter's skill, 0 to 1 (from the game's level). */
  readonly skill = input(0.5);
  /** For tests: a seeded random number source, so a fight can be replayed. */
  readonly random = input<() => number>(Math.random);
  /** The duel is over: the winning side, or null for a draw. */
  readonly finished = output<Side | null>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly state = signal<FightState | null>(null);
  private previous: FightState | null = null;
  private readonly held = new Set<Button>();
  /** Buttons tapped since the last tick: a quick tap between two ticks still counts. */
  private readonly tapped = new Set<Button>();
  private readonly memory = freshBotMemory();
  private sparks: Spark[] = [];
  private cam: { span: number; left: number } | null = null;
  private shake = 0;
  private flashUntil = { light: 0, dark: 0 };
  private banner = signal<{ text: string; until: number } | null>(null);
  protected readonly announcement = signal('');
  private ended = false;

  private readonly you = computed(() => this.playerSide());
  private readonly them = computed(() => (this.playerSide() === LIGHT ? DARK : LIGHT) as Side);

  /** The two life bars: yours on the left, the computer's on the right. */
  protected readonly bars = computed(() => {
    const state = this.state();
    if (!state) return [];
    const t = this.t();
    return [this.you(), this.them()].map((side) => {
      const team = side === LIGHT ? state.light : state.dark;
      const fighter = team.fighters[team.active];
      const name = side === this.you() ? t.you : t.computer;
      const percent = Math.round((100 * Math.max(0, fighter.hp)) / fighter.maxHp);
      return {
        side,
        name,
        kind: fighter.kind === 'king' ? t.duel.king : t.duel.man,
        percent,
        label: t.duel.health(name, percent),
        low: percent <= 25,
        pips: team.fighters.map((f, i) => ({ king: f.kind === 'king', out: f.hp <= 0, active: i === team.active })),
      };
    });
  });

  protected readonly seconds = computed(() => {
    const state = this.state();
    return state ? Math.ceil(state.timeLeft / TICKS_PER_SECOND) : 60;
  });

  protected readonly bannerText = computed(() => {
    const state = this.state();
    const banner = this.banner();
    if (state?.phase === 'countdown') return String(Math.max(1, Math.ceil((COUNTDOWN_TICKS - state.tick) / TICKS_PER_SECOND)));
    if (banner && state && state.tick < banner.until) return banner.text;
    return '';
  });

  protected readonly controls: Array<{ button: Button; side: 'move' | 'hit'; icon: string }> = [
    { button: 'left', side: 'move', icon: 'M15 5l-7 7 7 7' },
    { button: 'jump', side: 'move', icon: 'M5 15l7-7 7 7' },
    { button: 'right', side: 'move', icon: 'M9 5l7 7-7 7' },
    { button: 'block', side: 'hit', icon: 'M12 3l7 3v6c0 4-3 7.5-7 9-4-1.5-7-5-7-9V6z' },
    { button: 'kick', side: 'hit', icon: 'M7 4l3 8-4 8M10 12l9 2' },
    { button: 'punch', side: 'hit', icon: 'M6 12h9a3 3 0 0 0 0-6H9M15 12l4 0' },
  ];

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.state.set(createFight(this.rosters().light, this.rosters().dark));
      this.previous = this.state();
      const stop = this.run();
      const keys = this.listenToKeys();
      destroyRef.onDestroy(() => {
        stop();
        keys();
      });
    });
  }

  // ---- Buttons ---------------------------------------------------------------------------

  press(button: Button, event?: PointerEvent): void {
    event?.preventDefault();
    if (event && event.currentTarget instanceof Element && event.pointerId !== undefined) {
      try {
        (event.currentTarget as Element).setPointerCapture(event.pointerId);
      } catch {
        // A synthetic event in tests has no real pointer to capture.
      }
    }
    this.audio.unlock();
    this.held.add(button);
    this.tapped.add(button);
  }

  release(button: Button): void {
    this.held.delete(button);
  }

  protected isHeld(button: Button): boolean {
    return this.held.has(button);
  }

  private listenToKeys(): () => void {
    const keyMap: Record<string, Button> = {
      ArrowLeft: 'left',
      a: 'left',
      ArrowRight: 'right',
      d: 'right',
      ArrowUp: 'jump',
      w: 'jump',
      ' ': 'jump',
      j: 'punch',
      z: 'punch',
      k: 'kick',
      x: 'kick',
      l: 'block',
      c: 'block',
      ArrowDown: 'block',
      s: 'block',
    };
    const down = (e: KeyboardEvent) => {
      const button = keyMap[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!button) return;
      e.preventDefault();
      if (!e.repeat) this.press(button);
    };
    const up = (e: KeyboardEvent) => {
      const button = keyMap[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (button) this.release(button);
    };
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    return () => {
      document.removeEventListener('keydown', down);
      document.removeEventListener('keyup', up);
    };
  }

  private playerInput(): FightInput {
    const input = { ...NO_INPUT };
    for (const button of Object.keys(input) as Button[]) input[button] = this.held.has(button) || this.tapped.has(button);
    this.tapped.clear();
    // Drawn mirrored when you play the right-hand side: your "left" is the fight's right.
    if (this.playerSide() === DARK) [input.left, input.right] = [input.right, input.left];
    return input;
  }

  // ---- The loop --------------------------------------------------------------------------

  /** Runs the fight at a fixed 30 ticks a second and draws every frame. Returns a stop function. */
  private run(): () => void {
    let frame = 0;
    let last = performance.now();
    let carry = 0;
    const loop = (now: number) => {
      carry += Math.min(now - last, 200); // a tab coming back doesn't replay a long pause
      last = now;
      while (carry >= TICK_MS) {
        carry -= TICK_MS;
        this.tick();
      }
      this.draw(carry / TICK_MS);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }

  /** One tick, for the loop (and for tests that drive the fight by hand). */
  tick(): void {
    const state = this.state();
    if (!state) return;
    const mine = this.playerInput();
    const bot = botInput(state, this.them(), this.memory, this.skill(), this.random());
    const next = stepFight(state, this.you() === LIGHT ? { light: mine, dark: bot } : { light: bot, dark: mine });
    this.previous = state;
    this.state.set(next);
    for (const event of next.events) this.react(event, next);
    this.sparks = this.sparks.map((s) => ({ ...s, age: s.age + 1 })).filter((s) => s.age < 7);
    this.shake *= 0.75;
  }

  /** Sound, vibration, sparks and words for what just happened. */
  private react(event: FightEvent, state: FightState): void {
    const t = this.t();
    const mine = (side: Side) => side === this.you();
    switch (event.kind) {
      case 'start':
        this.banner.set({ text: t.duel.fight, until: state.tick + 24 });
        this.audio.moveTap();
        break;
      case 'hit': {
        this.sparks.push({ x: event.x, y: event.y, age: 0, big: event.attack === 'kick', blocked: event.blocked });
        const hitSide = event.by === LIGHT ? 'dark' : 'light';
        if (!event.blocked) this.flashUntil[hitSide] = state.tick + 3;
        if (!this.reducedMotion()) this.shake = Math.min(10, this.shake + (event.blocked ? 1.5 : event.attack === 'kick' ? 7 : 4));
        if (event.blocked) this.audio.click();
        else if (event.attack === 'kick') this.audio.kingCapture(1);
        else this.audio.capture(1);
        if (mine(event.by)) this.haptics.hit();
        else if (!event.blocked) this.haptics.hurt();
        break;
      }
      case 'ko':
        this.banner.set({ text: t.duel.ko, until: state.tick + 36 });
        this.announcement.set(t.duel.ko);
        if (mine(event.side)) this.audio.kingLost();
        else {
          this.audio.kingCaptured();
          this.haptics.kingTaken();
        }
        break;
      case 'over': {
        const text = event.winner === null ? t.duel.draw : mine(event.winner) ? t.duel.youWin : t.duel.youLose;
        this.banner.set({ text: state.onTime ? `${t.duel.timeUp} ${text}` : text, until: Number.MAX_SAFE_INTEGER });
        this.announcement.set(text);
        if (!this.ended) {
          this.ended = true;
          setTimeout(() => this.finished.emit(event.winner), RESULT_MS);
        }
        break;
      }
    }
  }

  private reducedMotion(): boolean {
    return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // ---- Drawing ---------------------------------------------------------------------------

  private draw(alpha: number): void {
    const state = this.state();
    const canvas = this.canvas().nativeElement;
    const ctx = canvas.getContext?.('2d');
    if (!state || !ctx) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mirror = this.playerSide() === DARK;
    const target = camera(activeFighter(state, LIGHT).x, activeFighter(state, DARK).x, mirror);
    // The camera eases toward where it should be, rather than jumping with every step.
    this.cam = this.cam ? { span: this.cam.span + (target.span - this.cam.span) * 0.12, left: this.cam.left + (target.left - this.cam.left) * 0.12 } : target;
    const ground = height * 0.86;
    // Wide screens: tall enough for a jumping king (about 270 units), showing more floor.
    const scale = Math.min(width / this.cam.span, ground / 270);
    const shown = width / scale;
    const middle = this.cam.left + this.cam.span / 2;
    const left = shown >= ARENA_WIDTH ? (ARENA_WIDTH - shown) / 2 : Math.min(ARENA_WIDTH - shown, Math.max(0, middle - shown / 2));
    const view: View = { scale, ground, width, height, mirror, left };

    ctx.save();
    if (this.shake > 0.3) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    drawArena(ctx, view);
    const previous = this.previous ?? state;
    // The fighter being hit is drawn after the other, so the hit shows on top.
    const order: Side[] = [LIGHT, DARK];
    for (const side of order) {
      const now = activeFighter(state, side);
      const before = activeFighter(previous, side);
      const sameFighter = (side === LIGHT ? state.light.active : state.dark.active) === (side === LIGHT ? previous.light.active : previous.dark.active);
      const fighter = sameFighter ? { ...now, x: before.x + (now.x - before.x) * alpha, y: before.y + (now.y - before.y) * alpha } : now;
      const key = side === LIGHT ? 'light' : 'dark';
      drawFighter(ctx, view, fighter, side === LIGHT ? LIGHT_PALETTE : DARK_PALETTE, state.tick, state.tick < this.flashUntil[key]);
    }
    for (const spark of this.sparks) drawSpark(ctx, view, spark.x, spark.y, spark.age, spark.big, spark.blocked);
    ctx.restore();
  }
}
