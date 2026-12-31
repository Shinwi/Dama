import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { I18n } from '../i18n/i18n';
import { EN, Strings } from '../i18n/strings';
import { OnlineStatus } from '../game/game.service';
import { canShare, shareInvite } from './invite';

/**
 * The online room's code, for the player to pass on to a friend (or a link that fills it
 * in), while they wait for that friend to join; once both are in, RoomChip takes over.
 * Presentational: GameService owns the room.
 */
@Component({
  selector: 'app-room-panel',
  templateUrl: './room-panel.html',
  styleUrl: './room-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'region', '[attr.aria-label]': 't().room.region' },
})
export class RoomPanel {
  protected readonly t = inject(I18n).t;
  readonly status = input.required<OnlineStatus>();
  protected readonly copied = signal(false);
  protected readonly canShare = canShare();

  async shareInvite(): Promise<void> {
    if ((await shareInvite(this.status().code)) !== 'copied') return;
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
  }

  /** "30s per move", "1 min per move", or "No move timer". */
  protected timerText(): string {
    return describeMoveTime(this.status().moveTimeMs, this.t());
  }
}

export function describeMoveTime(ms: number, t: Strings = EN): string {
  if (ms <= 0) return t.room.noTimer;
  const seconds = Math.round(ms / 1000);
  return seconds % 60 === 0 ? t.room.perMoveMinutes(seconds / 60) : t.room.perMoveSeconds(seconds);
}
