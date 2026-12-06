import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { I18n, Lang, TPipe } from './i18n';

const LANGS: { code: Lang; short: string; name: string }[] = [
  { code: 'ro', short: 'RO', name: 'Română' },
  { code: 'en', short: 'EN', name: 'English' },
];

/** Comutatorul de limbă: RO | EN, cu limba curentă evidențiată; un clic pe cealaltă schimbă site-ul. */
@Component({
  selector: 'app-lang-switch',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lang-switch" role="group" [attr.aria-label]="'Limba site-ului' | t">
      @for (l of langs; track l.code) {
        <button type="button" [attr.lang]="l.code" [attr.aria-label]="l.name + ' (' + l.short + ')'" [attr.aria-pressed]="i18n.lang() === l.code" (click)="i18n.set(l.code)">
          {{ l.short }}
        </button>
      }
    </div>
  `,
  styles: `
    .lang-switch {
      display: inline-flex;
      gap: 2px;
      padding: 3px;
      border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
      border-radius: 999px;
    }
    button {
      min-width: 38px;
      min-height: 28px;
      padding: 0 10px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--smoke, #9C948C);
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      cursor: pointer;
      transition: background-color 0.2s, color 0.2s;
    }
    button:hover { color: var(--birch, #F6F2EC); }
    button[aria-pressed='true'] { background: rgba(255, 255, 255, 0.12); color: var(--birch, #F6F2EC); cursor: default; }
    button:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }
    @media (pointer: coarse) { button { min-width: 44px; min-height: 44px; font-size: 14px; } }
    /* În bara de sus a paginii principale: aceeași înălțime ca linkurile de lângă */
    @media (pointer: fine) { :host-context(.navbar) button { min-height: 36px; } }
  `,
})
export class LangSwitch {
  protected i18n = inject(I18n);
  protected readonly langs = LANGS;
}
