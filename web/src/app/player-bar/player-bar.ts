import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { LIGHT, Side } from '../../engine/types';
import { LOW_TIME_MS } from '../game/game.service';

/**
 * One player, above or below the board: a disc in their colour, their name, the pieces they
 * have captured, and their move clock. The player to move is lit up in gold, and their clock
 * turns red in the last 10 seconds. Presentational: App works out what to show.
 */
@Component({
  selector: 'app-player-bar',
  template: `
    <span class="avatar" [class.light]="color() === 'light'" aria-hidden="true">{{ initial() }}</span>
    <span class="who">
      <span class="name" [attr.data-testid]="'name-' + color()">{{ name() }}</span>
      @if (detail()) {
        <span class="detail">
          {{ detail() }}
          @if (thinking()) {
            <span class="thinking" data-testid="thinking"><span class="visually-hidden">{{ t().game.thinking }}</span><i></i><i></i><i></i></span>
          }
        </span>
      }
    </span>
    <span
      class="score"
      [class.none]="captured() === 0"
      [attr.data-testid]="'score-' + color()"
      dir="ltr"
      [attr.aria-label]="t().game.captured(name(), captured())"
      >{{ captured() }}</span
    >
    @if (clockText() !== null) {
      <span class="clock" dir="ltr" [attr.data-testid]="'clock-' + color()" [attr.aria-label]="t().game.clock(name(), clockText()!)">{{ clockText() }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 48px;
      padding: 4px 4px;
    }
    .avatar {
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font: 800 18px var(--font-title);
      background: var(--piece-black-fill);
      border: 2px solid var(--piece-black-edge);
      color: var(--color-text);
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .avatar.light {
      background: var(--piece-white-fill);
      border-color: var(--piece-white-edge);
      color: #2b1d12;
    }
    :host(.active) .avatar {
      border-color: var(--color-gold);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-gold) 35%, transparent);
    }
    .who {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .name {
      font-weight: 700;
      font-size: 15px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .detail {
      font-size: 12px;
      color: var(--color-text-muted);
    }
    /* Three dots that come in only after 400 ms, so a quick reply shows nothing. */
    .thinking {
      display: inline-flex;
      gap: 3px;
      margin-inline-start: 6px;
      vertical-align: middle;
      animation: thinking-in 1ms 400ms both;
    }
    .thinking i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--color-gold);
      animation: thinking-dot 1s ease-in-out infinite;
    }
    .thinking i:nth-child(3) {
      animation-delay: 0.15s;
    }
    .thinking i:nth-child(4) {
      animation-delay: 0.3s;
    }
    @keyframes thinking-in {
      from {
        opacity: 0;
      }
    }
    @keyframes thinking-dot {
      50% {
        opacity: 0.25;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .thinking i {
        animation: none;
      }
    }
    .score {
      font-size: 14px;
      font-weight: 700;
      color: var(--color-gold-light);
      font-variant-numeric: tabular-nums;
    }
    .score::before {
      content: '+';
    }
    .score.none {
      color: var(--color-text-muted);
      opacity: 0.6;
    }
    .clock {
      min-width: 64px;
      text-align: center;
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--color-surface-sunk);
      color: var(--color-text-muted);
      font: 700 18px var(--font-title);
      font-variant-numeric: tabular-nums;
    }
    :host(.active) .clock {
      background: var(--color-gold);
      color: var(--color-gold-contrast);
    }
    :host(.low) .clock {
      background: var(--color-danger);
      color: #fff;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'group',
    '[attr.aria-label]': 'name()',
    '[class.active]': 'active()',
    '[class.low]': 'low()',
    '[attr.data-testid]': "'player-' + color()",
  },
})
export class PlayerBar {
  protected readonly t = inject(I18n).t;
  readonly side = input.required<Side>();
  /** "You", "Opponent", "Computer", or the colour in 1v1. */
  readonly name = input.required<string>();
  /** The line under the name: their colour, the computer's level… */
  readonly detail = input('');
  /** How many of the other side's pieces this player has taken. */
  readonly captured = input(0);
  /** The computer is picking its move. */
  readonly thinking = input(false);
  /** Their turn: lit up. */
  readonly active = input(false);
  /** Their clock's time left while it runs, or null. */
  readonly leftMs = input<number | null>(null);
  /** The move timer, or 0 for none. */
  readonly moveTimeMs = input(0);

  protected readonly color = computed(() => (this.side() === LIGHT ? 'light' : 'dark'));
  /** The avatar's letter: the name's first, after the Arabic article "ال" (الكمبيوتر → ك). */
  protected readonly initial = computed(() => [...this.name().replace(/^ال(?=.)/, '')][0]?.toUpperCase() ?? '');
  protected readonly low = computed(() => this.active() && this.leftMs() !== null && this.leftMs()! <= LOW_TIME_MS);
  protected readonly clockText = computed(() => {
    if (this.moveTimeMs() <= 0) return null;
    return formatClock(this.leftMs() ?? this.moveTimeMs());
  });
}

/** "0:24", "1:00": whole seconds, rounded up, so 0:00 means the time is really up. */
export function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
