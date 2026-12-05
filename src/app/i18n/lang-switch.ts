import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { I18n } from './i18n';

/** Comutatorul de limbă: arată limba în care se trece, nu cea curentă. */
@Component({
  selector: 'app-lang-switch',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="lang-switch" [attr.lang]="target()" (click)="i18n.set(target())">
      {{ target() === 'en' ? 'English' : 'Română' }}
    </button>
  `,
  styles: `
    .lang-switch {
      min-height: 32px;
      padding: 0 12px;
      border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
      border-radius: var(--r-sm, 6px);
      background: transparent;
      color: var(--bone, #DCD5CD);
      font: inherit;
      font-size: 13px;
      cursor: pointer;
      transition: border-color 0.2s, color 0.2s;
    }
    .lang-switch:hover { color: var(--birch, #F6F2EC); border-color: var(--ember-text, #C99464); }
    .lang-switch:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }
    @media (pointer: coarse) { .lang-switch { min-height: 44px; min-width: 44px; font-size: 15px; } }
    /* În bara de sus a paginii principale: fără chenar, aceeași pastilă ca linkurile de lângă */
    :host-context(.navbar) .lang-switch {
      min-height: 44px;
      padding: 0 14px;
      border-color: transparent;
      border-radius: 999px;
      font-size: 14px;
      color: var(--smoke, #9C948C);
    }
    :host-context(.navbar) .lang-switch:hover { color: var(--birch, #F6F2EC); border-color: transparent; background: rgba(255, 255, 255, 0.06); }
  `,
})
export class LangSwitch {
  protected i18n = inject(I18n);
  protected target = computed(() => (this.i18n.lang() === 'en' ? 'ro' : 'en'));
}
