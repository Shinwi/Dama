import { Injectable } from '@angular/core';

/**
 * Short vibrations for what happens in the game, through the browser's Vibration API: phones
 * running Android buzz; iPhone Safari has no such API, so there nothing happens. (The app-store
 * build will switch this to the native Haptics plugin.) Short and rare, as the game-feel skill
 * says: a tick for your own move, a stronger tap per capture, a pattern for a king or a win.
 * Never for the opponent's ordinary moves. Patterns are milliseconds: buzz, pause, buzz…
 */
export const PATTERNS = {
  move: [12],
  nope: [15, 40, 15],
  promotion: [20, 50, 40],
  kingTaken: [30, 60, 30],
  win: [30, 60, 30, 60, 60],
  /** The duel: you land a hit, you take one. */
  hit: [18],
  hurt: [45],
} as const;

@Injectable({ providedIn: 'root' })
export class Haptics {
  private on = true;

  /** Whether this browser can vibrate at all: the switch in More only shows if it can. */
  static supported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  setOn(on: boolean): void {
    this.on = on;
  }

  move(): void {
    this.buzz(PATTERNS.move);
  }

  /** One tap per piece taken, so a triple capture is felt as three. */
  capture(count: number): void {
    const pattern: number[] = [];
    for (let i = 0; i < Math.max(1, count); i++) pattern.push(i === 0 ? 25 : 40, 25);
    pattern.pop();
    this.buzz(pattern);
  }

  nope(): void {
    this.buzz(PATTERNS.nope);
  }

  promotion(): void {
    this.buzz(PATTERNS.promotion);
  }

  kingTaken(): void {
    this.buzz(PATTERNS.kingTaken);
  }

  win(): void {
    this.buzz(PATTERNS.win);
  }

  hit(): void {
    this.buzz(PATTERNS.hit);
  }

  hurt(): void {
    this.buzz(PATTERNS.hurt);
  }

  private buzz(pattern: readonly number[]): void {
    if (!this.on || !Haptics.supported()) return;
    try {
      navigator.vibrate([...pattern]);
    } catch {
      // Some browsers refuse without a recent tap, or inside frames: a missing buzz is fine.
    }
  }
}
