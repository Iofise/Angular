import { ChangeDetectionStrategy, Component, computed, HostListener, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzTagModule } from 'ng-zorro-antd/tag';

import { TopBarComponent } from '../../components/top-bar.component';
import { coverFor } from '../../data/cabins';
import { I18n, TPipe, tr } from '../../i18n/i18n';
import { LangSwitch } from '../../i18n/lang-switch';
import { LeiPipe } from '../../pipes/lei.pipe';
import { PaymentKind, PaymentService } from '../../services/payment.service';
import { Reservation, ReservationService } from '../../services/reservation';

const isBrowser = typeof window !== 'undefined';

const STATUS_COLOR: Record<string, string> = { 'Confirmat': 'green', 'Anulat': 'red', 'În Așteptare': 'orange' };

/** Rezervarea fără cont, deschisă din linkul privat: o vezi, o plătești sau o anulezi cât e în așteptare. */
@Component({
  selector: 'app-booking',
  standalone: true,
  imports: [TPipe, LeiPipe, RouterLink, TopBarComponent, LangSwitch, NzButtonModule, NzPopconfirmModule, NzTagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../dashboard.scss', './booking.scss'],
  template: `
    <app-top-bar><app-lang-switch></app-lang-switch></app-top-bar>

    <main class="booking-wrapper">
      @switch (state()) {
        @case ('loading') {
          <div class="skeleton-list" role="status" [attr.aria-label]="'Se încarcă rezervarea' | t"><span class="skeleton-row"></span><span class="skeleton-row"></span><span class="skeleton-row"></span></div>
        }
        @case ('missing') {
          <h1 class="page-title">{{ 'Nu găsim rezervarea' | t }}</h1>
          <p class="lead">{{ 'Deschide linkul din emailul de confirmare, întreg. Dacă nu-l mai ai, scrie-ne și o găsim noi.' | t }}</p>
          <a nz-button nzType="primary" nzSize="large" routerLink="/landing" fragment="contact">{{ 'Contact' | t }}</a>
        }
        @case ('error') {
          <h1 class="page-title">{{ 'Rezervarea ta' | t }}</h1>
          <div class="load-error" role="alert">
            <span>{{ loadError() }}</span>
            <button nz-button (click)="load()">{{ 'Reîncearcă' | t }}</button>
          </div>
        }
        @case ('ready') {
          @let r = booking()!;
          <h1 class="page-title">{{ 'Rezervarea ta' | t }}</h1>

          <div class="booking-grid">
            @if (photo(); as src) {
              <img class="booking-photo" [src]="src" [alt]="r.cabinType" width="1200" height="900" />
            }

            <section class="panel booking-panel" [attr.aria-label]="r.cabinType">
              <h2 class="booking-cabin">{{ r.cabinType }}</h2>

              <dl class="facts">
                <div><dt>{{ 'Sosire' | t }}</dt><dd>{{ formatDate(r.checkIn) }}</dd></div>
                <div><dt>{{ 'Plecare' | t }}</dt><dd>{{ formatDate(r.checkOut) }}</dd></div>
                <div><dt>{{ 'Oaspeți' | t }}</dt><dd>{{ r.guests }}</dd></div>
                <div><dt>{{ 'Status' | t }}</dt><dd><nz-tag [nzColor]="statusColor(r.status)">{{ r.status | t }}</nz-tag></dd></div>
              </dl>

              <dl class="money">
                <div><dt>{{ 'Total sejur' | t }}</dt><dd>{{ r.price | lei }}</dd></div>
                <div><dt>{{ 'Achitat' | t }}</dt><dd>{{ r.amountPaid | lei }}</dd></div>
                @if (r.status !== 'Anulat') {
                  <div class="money-due"><dt>{{ 'Rest de plată' | t }}</dt><dd>{{ remaining() | lei }}</dd></div>
                }
              </dl>

              <div class="actions">
                @if (canPay()) {
                  @if (r.amountPaid === 0) {
                    <button nz-button nzType="primary" nzSize="large" nzBlock [nzLoading]="paying() === 'full'" [disabled]="paying() !== null" (click)="pay('full')">
                      {{ 'Plătește tot' | t }}: {{ r.price | lei }}
                    </button>
                    <button nz-button nzSize="large" nzBlock [nzLoading]="paying() === 'deposit'" [disabled]="paying() !== null" (click)="pay('deposit')">
                      {{ 'Plătește avansul' | t }}: {{ deposit() | lei }}
                    </button>
                  } @else {
                    <button nz-button nzType="primary" nzSize="large" nzBlock [nzLoading]="paying() === 'full'" [disabled]="paying() !== null" (click)="pay('full')">
                      {{ 'Plătește restul' | t }}: {{ remaining() | lei }}
                    </button>
                  }
                }
                @if (expired()) {
                  <a nz-button nzType="primary" nzSize="large" nzBlock routerLink="/rezervare">{{ 'Cerere nouă' | t }}</a>
                }
                @if (r.status === 'În Așteptare') {
                  <button nz-button nzDanger nzSize="large" nzBlock [disabled]="paying() !== null"
                          nz-popconfirm [nzPopconfirmTitle]="'Anulezi această cerere?' | t" (nzOnConfirm)="cancel()">
                    {{ 'Anulează cererea' | t }}
                  </button>
                }
              </div>
              @if (holdNote(); as note) { <p class="hold-note">{{ note }}</p> }
              @if (expired()) { <p class="hold-note">{{ 'Cererea a expirat: în prima oră nu s-a plătit avansul și nu a fost confirmată.' | t }}</p> }
            </section>
          </div>

          <div class="link-box">
            <p>{{ 'Linkul acestei pagini e cheia rezervării. Ți l-am trimis și pe email.' | t }}</p>
            <button nz-button (click)="copyLink()">{{ 'Copiază linkul' | t }}</button>
          </div>
        }
      }
    </main>
  `,
})
export class Booking implements OnInit {
  private reservations = inject(ReservationService);
  private payments = inject(PaymentService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private message = inject(NzMessageService);
  private i18n = inject(I18n);

  private readonly token = this.route.snapshot.paramMap.get('token') ?? '';

  state = signal<'loading' | 'ready' | 'missing' | 'error'>('loading');
  loadError = signal('');
  booking = signal<Reservation | null>(null);
  paying = signal<PaymentKind | null>(null);

  photo = computed(() => coverFor(this.booking()?.cabinType ?? ''));
  remaining = computed(() => { const r = this.booking(); return r ? this.reservations.remainingFor(r) : 0; });
  deposit = computed(() => Math.min(this.reservations.depositFor(this.booking()?.price ?? 0), this.remaining()));
  /** Cererea fără avans își ține zilele o oră; aici se vede până la ce oră. */
  holdNote = computed(() => {
    const r = this.booking();
    if (!r || r.status !== 'În Așteptare' || r.amountPaid > 0 || !r.holdUntil) return '';
    const time = new Intl.DateTimeFormat(this.i18n.locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(r.holdUntil));
    return tr('Cererea își ține zilele până la {0}. Dacă nu plătești avansul și nu o confirmăm până atunci, expiră.', time);
  });
  expired = computed(() => {
    const r = this.booking();
    return !!r && r.status === 'Anulat' && r.amountPaid === 0 && !!r.holdUntil && Date.parse(r.holdUntil) <= Date.now();
  });
  canPay = computed(() => this.booking()?.status !== 'Anulat' && this.remaining() > 0 && this.payments.mode() !== 'off');

  ngOnInit(): void {
    if (!isBrowser) return;
    void this.payments.loadMode();
    void this.load();

    // Stripe aduce omul înapoi cu ?paid=1 sau ?paid=0. Redirectul nu dovedește nimic: suma apare când ajunge webhook-ul.
    const paid = this.route.snapshot.queryParamMap.get('paid');
    if (paid === '1') {
      this.message.success(tr('Mulțumim! Confirmăm plata în câteva secunde.'));
      [4000, 10000].forEach(ms => setTimeout(() => void this.load(true), ms));
    } else if (paid === '0') {
      this.message.info(tr('Plata nu s-a făcut. Cererea ta rămâne în așteptare și o poți achita oricând.'));
    }
    if (paid !== null) void this.router.navigate([], { queryParams: { paid: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Înapoi din Stripe din cache: butoanele nu rămân blocate, iar datele se reîncarcă. */
  @HostListener('window:pageshow', ['$event'])
  onPageShow(event: PageTransitionEvent): void {
    if (!event.persisted) return;
    this.paying.set(null);
    void this.load(true);
  }

  /** `quiet`: reîncărcare după o plată; rezervarea rămâne pe ecran. */
  async load(quiet = false): Promise<void> {
    if (!quiet) this.state.set('loading');
    const res = await this.reservations.getBooking(this.token);
    if (res.success) {
      this.booking.set(res.data);
      this.state.set('ready');
    } else if (!quiet) {
      this.loadError.set(res.message);
      this.state.set(res.status === 404 ? 'missing' : 'error');
    }
  }

  async pay(kind: PaymentKind): Promise<void> {
    if (this.paying()) return;
    this.paying.set(kind);
    const result = await this.payments.payBooking(this.token, kind);

    if (result.success && result.checkoutUrl) {
      // Rămâne „se încarcă" cât timp browserul pleacă spre Stripe; onPageShow îl scoate dacă omul se întoarce
      window.location.assign(result.checkoutUrl);
      return;
    }
    this.paying.set(null);
    if (!result.success) {
      this.message.error(result.message || tr('Plata nu a putut fi procesată. Încearcă din nou.'));
      return;
    }
    if (result.reservation) this.booking.set(result.reservation);
    this.message.success(result.message);
  }

  async cancel(): Promise<void> {
    const res = await this.reservations.cancelBooking(this.token);
    if (!res.success) {
      this.message.error(res.message);
      return;
    }
    this.booking.set(res.data);
    void this.reservations.loadAvailability();
    this.message.success(tr('Cererea a fost anulată.'));
  }

  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      this.message.success(tr('Linkul a fost copiat.'));
    } catch {
      this.message.error(tr('Nu am putut copia linkul. Copiază adresa din bara browserului.'));
    }
  }

  formatDate(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(iso));
  }

  statusColor(status: string): string { return STATUS_COLOR[status] ?? 'default'; }
}
