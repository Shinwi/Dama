import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/**
 * The flag of a language, for the language switch: Morocco for Darija, the United Kingdom
 * for English. Decorative: the button it sits in says what it does.
 */
@Component({
  selector: 'app-flag',
  template: `
    @if (lang() === 'ar') {
      <svg viewBox="0 0 90 60" aria-hidden="true">
        <rect width="90" height="60" fill="#c1272d" />
        <path d="M45 13 L55 43.75 L28.83 24.75 L61.17 24.75 L35 43.75 Z" fill="none" stroke="#006233" stroke-width="2.6" stroke-linejoin="miter" />
      </svg>
    } @else {
      <svg viewBox="0 0 60 30" preserveAspectRatio="none" aria-hidden="true">
        <clipPath [attr.id]="clipId"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
        <rect width="60" height="30" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" [attr.clip-path]="'url(#' + clipId + ')'" stroke="#c8102e" stroke-width="4" />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" stroke-width="6" />
      </svg>
    }
  `,
  styles: `
    :host {
      display: inline-block;
      width: 30px;
      height: 20px;
      border-radius: 4px;
      overflow: hidden;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.25);
      flex: none;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'flag', '[attr.data-lang]': 'lang()' },
})
export class Flag {
  readonly lang = input.required<'en' | 'ar'>();
  protected readonly clipId = `flag-uk-${nextId++}`;
}
