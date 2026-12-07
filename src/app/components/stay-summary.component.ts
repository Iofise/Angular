import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';

import { RangeSelection } from './availability-calendar.component';
import { coverFor } from '../data/cabins';
import { I18n, TPipe, tr } from '../i18n/i18n';
import { LeiPipe } from '../pipes/lei.pipe';
import { DEPOSIT_RATE, ReservationService } from '../services/reservation';
import { PaymentService } from '../services/payment.service';
import { normalizePhone } from '../validators/phone';

export type PayChoice = 'deposit' | 'full' | 'onsite';

/** Ce a ales omul în card. Prețul nu e aici: îl calculează serverul. */
export interface StayChoice {
  guests: number;
  phone: string;
  choice: PayChoice;
  /** Doar fără cont; cu cont le ia serverul din sesiune. */
  name: string;
  email: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Cardul de lângă calendar: perioada, prețul, oaspeții, telefonul și cum plătești.
 * Același în cont și la rezervarea fără cont; fără cont cere în plus numele și emailul unde pleacă linkul rezervării.
 */
@Component({
  selector: 'app-stay-summary',
  standalone: true,
  imports: [TPipe, LeiPipe, NzButtonModule, NzInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './stay-summary.component.scss',
  template: `
    @if (selection(); as sel) {
      <div class="summary-card fade-in">
        @if (image(); as img) {
          <div class="summary-image"><img [src]="img" [alt]="sel.cabin" loading="lazy" /></div>
        }

        <div class="summary-body">
          <h2 class="summary-title">{{ sel.cabin }}</h2>

          <dl class="summary-dates">
            <div><dt>{{ 'Sosire' | t }}</dt><dd>{{ formatDate(sel.checkIn) }}</dd></div>
            <div><dt>{{ 'Plecare' | t }}</dt><dd>{{ formatDate(sel.checkOut) }}</dd></div>
          </dl>

          <dl class="summary-price">
            <div>
              <dt>{{ sel.pricePerNight | lei:true:false }} × {{ sel.nights }} {{ (sel.nights === 1 ? 'noapte' : 'nopți') | t }}</dt>
              <dd>{{ sel.total | lei }}</dd>
            </div>
            <div class="summary-total">
              <dt>{{ 'Total' | t }}</dt>
              <dd>{{ sel.total | lei }}</dd>
            </div>
          </dl>

          <p class="field-title">{{ 'Oaspeți' | t }}</p>
          <div class="guest-picker">
            @for (n of guestOptions(); track n) {
              <button type="button" class="guest-btn" [class.active]="guestCount() === n" [attr.aria-pressed]="guestCount() === n" (click)="guests.set(n)">{{ n }}</button>
            }
            <span class="guest-max">{{ 'max' | t }} {{ sel.maxGuests }}</span>
          </div>

          @if (askContact()) {
            <p class="field-title"><label for="booking-name">{{ 'Nume' | t }}</label></p>
            <input id="booking-name" nz-input autocomplete="name" maxlength="120" [value]="name()" (input)="name.set(valueOf($event))" />

            <p class="field-title"><label for="booking-email">{{ 'Email' | t }}</label></p>
            <input id="booking-email" nz-input type="email" inputmode="email" autocomplete="email" maxlength="254" aria-describedby="booking-email-note" [value]="email()" (input)="email.set(valueOf($event))" />
            <p id="booking-email-note" class="field-note">{{ 'Aici primești linkul rezervării.' | t }}</p>
          }

          <p class="field-title"><label for="booking-phone">{{ 'Telefon' | t }}</label></p>
          <input id="booking-phone" nz-input type="tel" inputmode="tel" autocomplete="tel" placeholder="0722 123 456" [value]="phone()" (input)="phone.set(valueOf($event))" />

          <p class="field-title">{{ 'Cum plătești' | t }}</p>
          <div class="pay-options">
            @if (paymentMode() !== 'off') {
              <button type="button" class="pay-option" [class.active]="payChoice() === 'deposit'" [attr.aria-pressed]="payChoice() === 'deposit'" (click)="payChoice.set('deposit')">
                <span class="opt-name">{{ 'Avans' | t }} {{ depositPercent }}%</span>
                <span class="opt-amount">{{ depositAmount() | lei }}</span>
                <span class="opt-note">{{ 'Restul la sosire' | t }}</span>
              </button>

              <button type="button" class="pay-option" [class.active]="payChoice() === 'full'" [attr.aria-pressed]="payChoice() === 'full'" (click)="payChoice.set('full')">
                <span class="opt-name">{{ 'Plata integrală' | t }}</span>
                <span class="opt-amount">{{ sel.total | lei }}</span>
                <span class="opt-note">{{ 'Nu mai ai nimic de plătit' | t }}</span>
              </button>
            }

            <button type="button" class="pay-option" [class.active]="isOnsite()" [attr.aria-pressed]="isOnsite()" (click)="payChoice.set('onsite')">
              <span class="opt-name">{{ 'Plata la sosire' | t }}</span>
              <span class="opt-amount">{{ '0 lei' | t }}</span>
              <span class="opt-note">{{ 'Confirmarea durează mai mult' | t }}</span>
            </button>
          </div>

          <button nz-button nzType="primary" nzBlock nzSize="large" [nzLoading]="busy()" (click)="submit()">
            {{ (isOnsite() ? 'Trimite cererea' : 'Continuă spre plată') | t }}
          </button>

          <p class="summary-note">{{ 'Anulare gratuită cât timp cererea e în așteptare.' | t }}</p>
          @if (askContact()) {
            <p class="summary-note">{{ 'Fără avans sau confirmare, cererea își ține zilele o oră.' | t }}</p>
          }
        </div>
      </div>
    } @else {
      <div class="summary-empty">
        <p>{{ 'Apasă pe o noapte liberă din calendar, apoi pe ultima noapte a sejurului.' | t }}</p>
        <ul>
          <li>{{ 'Sejur minim: 2 nopți' | t }}</li>
          <li>{{ 'Avans' | t }} {{ depositPercent }}{{ '% sau plată integrală' | t }}</li>
          <li>{{ 'Check-in de la 15:00, check-out până la 11:00' | t }}</li>
        </ul>
      </div>
    }
  `,
})
export class StaySummaryComponent {
  private reservations = inject(ReservationService);
  private i18n = inject(I18n);
  private message = inject(NzMessageService);

  selection = input<RangeSelection | null>(null);
  /** Fără cont: cere și numele și emailul. */
  askContact = input(false);
  busy = input(false);
  book = output<StayChoice>();

  guests = signal(2);
  phone = signal('');
  name = signal('');
  email = signal('');
  payChoice = signal<PayChoice>('deposit');

  paymentMode = inject(PaymentService).mode;
  /** Fără plată online (nici Stripe, nici simulare), singura variantă rămasă e plata la sosire. */
  isOnsite = computed(() => this.paymentMode() === 'off' || this.payChoice() === 'onsite');

  readonly depositPercent = Math.round(DEPOSIT_RATE * 100);

  image = computed(() => {
    const sel = this.selection();
    return sel ? coverFor(sel.cabin) : null;
  });

  /** Oaspeții aleși, cel mult câți încap în unitatea din calendar (perioada se poate schimba după ce ai ales). */
  guestCount = computed(() => Math.min(this.guests(), this.selection()?.maxGuests ?? 1));
  guestOptions = computed(() => Array.from({ length: this.selection()?.maxGuests ?? 0 }, (_, i) => i + 1));

  depositAmount = computed(() => {
    const sel = this.selection();
    return sel ? this.reservations.depositFor(sel.total) : 0;
  });

  valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  formatDate(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { day: 'numeric', month: 'long' }).format(new Date(iso));
  }

  /** Verifică ce se poate verifica în pagină; serverul le reface oricum. */
  submit(): void {
    if (!this.selection() || this.busy()) return;

    const name = this.name().trim();
    const email = this.email().trim();
    if (this.askContact() && !name) return this.fail('Scrie numele pe care facem rezervarea.', 'booking-name');
    if (this.askContact() && !EMAIL.test(email)) return this.fail('Scrie o adresă de email validă: acolo îți trimitem linkul rezervării.', 'booking-email');

    const phone = normalizePhone(this.phone());
    if (!phone) return this.fail('Introdu un număr de telefon valid, de exemplu 0722 123 456.', 'booking-phone');

    this.book.emit({ guests: this.guestCount(), phone, choice: this.isOnsite() ? 'onsite' : this.payChoice(), name, email });
  }

  private fail(text: string, field: string): void {
    this.message.error(tr(text));
    document.getElementById(field)?.focus();
  }
}
