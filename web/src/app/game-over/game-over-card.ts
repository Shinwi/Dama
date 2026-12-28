import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { I18n } from '../i18n/i18n';
import type { GameOverInfo } from '../app';

/**
 * The sheet over the board when a game ends: the result, why, and what next: Rematch (a new
 * game with the same settings; online, both players must ask, and the request shows on the
 * other side) or Home.
 */
@Component({
  selector: 'app-game-over-card',
  templateUrl: './game-over-card.html',
  styleUrl: './game-over-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameOverCard {
  protected readonly t = inject(I18n).t;
  readonly info = input.required<GameOverInfo>();
  /** Online: rematch requests instead of New game. Null offline. */
  readonly rematch = input<{ you: boolean; opponent: boolean } | null>(null);

  readonly newGame = output<void>();
  readonly menu = output<void>();
  /** Online: true asks for a rematch (or accepts the opponent's), false declines or takes it back. */
  readonly answerRematch = output<boolean>();

  private readonly firstButton = viewChild<ElementRef<HTMLButtonElement>>('first');

  /** Moves keyboard and screen-reader focus to the card's main button. */
  focus(): void {
    this.firstButton()?.nativeElement.focus();
  }
}
