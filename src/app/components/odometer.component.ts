import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { I18n } from '../i18n/i18n';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Suma ca un odometru: fiecare cifră e o coloană care alunecă la noua ei valoare când suma se schimbă
 * (și de la 0 când apare prima oară, prin @starting-style). Textul real stă într-un span ascuns vizual, pentru cititoare
 * de ecran și copiere; coloanele sunt doar decor. Pe server și la mișcare redusă cifrele apar direct la valoarea lor.
 */
@Component({
  selector: 'app-odometer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="sr-only">{{ text() }}</span>
    <span class="odo" aria-hidden="true">
      @for (ch of chars(); track $index; let i = $index) {
        @if (ch.digit === null) {
          <span class="sep" [attr.data-c]="ch.text"></span>
        } @else {
          <span class="col" [style.--k]="chars().length - i">
            <span class="stack" [style.--d]="ch.digit">
              @for (n of digits; track n) { <i [attr.data-c]="n"></i> }
            </span>
          </span>
        }
      }
    </span>
  `,
  styles: [`
    :host { position: relative; display: inline-block; font-variant-numeric: tabular-nums; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
      overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
    }
    .odo { display: inline-flex; height: 1.15em; overflow: hidden; line-height: 1.15; user-select: none; }
    .col { display: inline-block; width: 1ch; height: 1.15em; overflow: hidden; }
    /* Cifrele sunt desenate din atribut, nu text: în pagină (copiere, căutare, crawler) rămâne suma o singură dată, în .sr-only */
    .sep { display: inline-block; }
    .sep::before, i::before { content: attr(data-c); }
    .stack {
      display: block;
      translate: 0 calc(var(--d) * -1.15em);
      transition: translate 0.8s cubic-bezier(0.16, 1, 0.3, 1);
      transition-delay: calc(var(--k) * 45ms);
      /* Coloana nouă pornește de la 0; fără suport, cifra apare direct la valoarea ei */
      @starting-style { translate: 0 0; }
    }
    i { display: block; height: 1.15em; font-style: normal; }
    @media (prefers-reduced-motion: reduce) { .stack { transition: none; } }
  `],
})
export class OdometerComponent {
  /** Suma, în lei întregi. */
  readonly value = input.required<number>();

  private i18n = inject(I18n);
  readonly digits = DIGITS;

  readonly text = computed(() => new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 0 }).format(this.value()));
  readonly chars = computed(() => [...this.text()].map(c => ({ text: c, digit: /\d/.test(c) ? Number(c) : null })));
}
