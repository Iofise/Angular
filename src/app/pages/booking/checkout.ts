import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';

import { AvailabilityCalendarComponent, RangeSelection } from '../../components/availability-calendar.component';
import { StayChoice, StaySummaryComponent } from '../../components/stay-summary.component';
import { TopBarComponent } from '../../components/top-bar.component';
import { TPipe, tr } from '../../i18n/i18n';
import { LangSwitch } from '../../i18n/lang-switch';
import { PaymentService } from '../../services/payment.service';
import { ReservationService } from '../../services/reservation';

const isBrowser = typeof window !== 'undefined';

/**
 * Rezervarea fără cont: calendarul, cardul cu nume, email și telefon, apoi plata.
 * Rezultatul e un link privat (/rezervare/<token>), trimis și pe email, de unde rezervarea se vede, se plătește sau se anulează.
 */
@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [TPipe, TopBarComponent, LangSwitch, AvailabilityCalendarComponent, StaySummaryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../dashboard.scss', './booking.scss'],
  template: `
    <app-top-bar backLabel="Cabanele" fragment="preturi">
      <button type="button" class="text-btn" (click)="toAccount()">{{ 'Intră în cont' | t }}</button>
      <app-lang-switch></app-lang-switch>
    </app-top-bar>

    <main class="booking-wrapper">
      <h1 class="page-title">{{ 'Rezervă fără cont' | t }}</h1>

      <div class="booking-layout">
        <section class="panel calendar-card" [attr.aria-label]="'Disponibilitate' | t">
          <app-availability-calendar [pooled]="true" [initialStay]="initialStay" (initialRejected)="onStayGone()" (rangeChange)="selection.set($event)"></app-availability-calendar>
        </section>

        <app-stay-summary [selection]="selection()" [askContact]="true" [busy]="busy()" (book)="book($event)"></app-stay-summary>
      </div>
    </main>
  `,
})
export class Checkout {
  private reservations = inject(ReservationService);
  private payments = inject(PaymentService);
  private router = inject(Router);
  private message = inject(NzMessageService);

  /** Perioada aleasă pe prima pagină: calendarul pornește cu ea. */
  readonly initialStay = isBrowser ? this.reservations.takeStay() : null;
  selection = signal<RangeSelection | null>(null);
  busy = signal(false);

  constructor() {
    if (isBrowser) void this.payments.loadMode();
  }

  onStayGone(): void {
    this.message.warning(tr('Perioada aleasă mai devreme nu mai poate fi rezervată. Alege alte nopți.'));
  }

  /** Cu cont: perioada aleasă trece prin autentificare și apare în cont. */
  toAccount(): void {
    const sel = this.selection();
    if (sel) this.reservations.rememberStay(sel);
    void this.router.navigate(['/login']);
  }

  async book({ guests, phone, choice, name, email }: StayChoice): Promise<void> {
    const sel = this.selection();
    if (!sel || this.busy()) return;

    if (!this.reservations.checkAvailability(sel.cabin, sel.checkIn, sel.checkOut)) {
      this.message.error(tr('Toate cabanele sunt ocupate în perioada aleasă.'));
      this.selection.set(null);
      return;
    }

    this.busy.set(true);
    const created = await this.reservations.bookAsGuest({ cabinType: sel.cabin, checkIn: sel.checkIn, checkOut: sel.checkOut, guests, phone, name, email });
    if (!created.success) {
      this.busy.set(false);
      this.message.error(created.message);
      if (created.status === 409) this.selection.set(null);
      return;
    }

    const { token } = created.data;
    // De aici înainte omul e pe pagina rezervării lui: Înapoi din Stripe nu îl mai aduce la un formular de trimis încă o dată
    const toBooking = () => this.router.navigate(['/rezervare', token], { replaceUrl: true });

    if (choice === 'onsite') {
      await toBooking();
      this.message.success(tr('Cerere trimisă. Plata se face la sosire.'));
      return;
    }

    const paid = await this.payments.payBooking(token, choice);
    await toBooking();
    if (paid.success && paid.checkoutUrl) {
      window.location.assign(paid.checkoutUrl);
    } else if (paid.success) {
      this.message.success(paid.message);
    } else {
      // Cererea există deja: plata se poate relua de pe pagina ei
      this.message.error(paid.message || tr('Plata nu a putut fi procesată. Încearcă din nou.'));
    }
  }
}
