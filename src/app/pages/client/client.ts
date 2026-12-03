import { Component, computed, inject, signal, OnInit, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ReservationService, Reservation, DEPOSIT_RATE } from '../../services/reservation';
import { PaymentService, PaymentKind } from '../../services/payment.service';
import { AuthService } from '../../services/auth.service';
import { strongPassword } from '../../validators/password';
import { normalizePhone } from '../../validators/phone';
import { AvailabilityCalendarComponent, RangeSelection } from '../../components/availability-calendar.component';
import { coverFor } from '../../data/cabins';
import { LeiPipe } from '../../pipes/lei.pipe';

import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';

type PayChoice = 'deposit' | 'full' | 'onsite';

/** Gardă SSR: pe server nu există localStorage (pagina se randează oricum doar în browser). */
const isBrowser = typeof window !== 'undefined';

/** Textul venit de la utilizator (nume, perioadă) nu intră niciodată ca HTML în chitanță. */
const escapeHtml = (value: string | number): string =>
  String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));

@Component({
  selector: 'app-client',
  standalone: true,
  imports: [
    ReactiveFormsModule, RouterModule, AvailabilityCalendarComponent, LeiPipe,
    NzFormModule, NzInputModule,
    NzButtonModule, NzTableModule, NzTagModule,
    NzPopconfirmModule, NzIconModule
  ],
  templateUrl: './client.html',
  styleUrl: './client.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Client implements OnInit {
  private reservationService = inject(ReservationService);
  private paymentService = inject(PaymentService);
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);

  // Garda a încărcat deja contul de la server
  currentUserEmail = this.authService.getCurrentUserEmail();
  currentUserName = this.authService.getCurrentUserName() || 'Client';
  firstName = this.authService.user()?.firstName ?? 'Client';

  profileImageUrl = signal<string | null>(null);
  activeTab = signal<'rezervare' | 'cont'>('rezervare');

  selection = signal<RangeSelection | null>(null);
  guests = signal(2);
  phone = signal('');
  payChoice = signal<PayChoice>('deposit');

  isPayOpen = signal(false);
  isPaying = signal(false);
  payTarget = signal<Reservation | null>(null);
  payAmount = signal(0);
  payKind = signal<PaymentKind>('deposit');

  readonly depositPercent = Math.round(DEPOSIT_RATE * 100);

  accountForm!: FormGroup;

  selectionImage = computed(() => {
    const sel = this.selection();
    return sel ? coverFor(sel.cabin) : null;
  });

  /** Opțiunile pentru numărul de oaspeți, limitate de capacitatea unității. */
  guestOptions = computed(() => {
    const max = this.selection()?.maxGuests ?? 0;
    return Array.from({ length: max }, (_, i) => i + 1);
  });

  depositAmount = computed(() => {
    const sel = this.selection();
    return sel ? this.reservationService.depositFor(sel.total) : 0;
  });

  /** Serverul trimite doar rezervările contului din sesiune. */
  myReservations = this.reservationService.reservationsSignal;
  listState = this.reservationService.listState;
  listError = this.reservationService.listError;

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      this.activeTab.set(params['tab'] === 'cont' ? 'cont' : 'rezervare');
    });

    const user = this.authService.user();

    if (isBrowser) {
      this.loadReservations();
      const avatar = localStorage.getItem(`avatar_${this.currentUserEmail}`);
      if (avatar) this.profileImageUrl.set(avatar);
    }

    this.accountForm = this.fb.group({
      firstName: [user?.firstName ?? '', Validators.required],
      lastName: [user?.lastName ?? '', Validators.required],
      email: [{ value: this.currentUserEmail, disabled: true }],
      // Gol intenționat: parola nu se preîncarcă în câmp
      password: ['', strongPassword()]
    });
  }

  loadReservations(): void {
    void this.reservationService.loadMine();
  }

  /** Esc închide fereastra de plată. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isPayOpen()) this.closePayment();
  }

  onPhone(event: Event): void {
    this.phone.set((event.target as HTMLInputElement).value);
  }

  onRangeChange(range: RangeSelection | null): void {
    this.selection.set(range);
    if (range) {
      // Nu lăsăm un număr de oaspeți mai mare decât capacitatea noii unități
      this.guests.set(Math.min(this.guests(), range.maxGuests));
    }
  }

  formatDate(iso: string): string {
    return new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long' }).format(new Date(iso));
  }

  remainingFor(res: Reservation): number {
    return this.reservationService.remainingFor(res);
  }

  // ==========================================
  // TRIMITEREA CERERII
  // ==========================================
  isBooking = signal(false);

  async submitBooking(): Promise<void> {
    const sel = this.selection();
    if (!sel || this.isBooking()) return;

    if (this.guests() > sel.maxGuests) {
      this.message.error(`${sel.cabin} primește maximum ${sel.maxGuests} oaspeți.`);
      return;
    }

    const phone = normalizePhone(this.phone());
    if (!phone) {
      this.message.error('Introdu un număr de telefon valid, de exemplu 0722 123 456.');
      return;
    }

    if (!this.reservationService.checkAvailability(sel.cabin, sel.checkIn, sel.checkOut)) {
      this.message.error(`${sel.cabin} tocmai a fost ocupată în perioada aleasă.`);
      this.selection.set(null);
      return;
    }

    // Prețul, numele și emailul le stabilește serverul din sesiune, nu din pagină
    this.isBooking.set(true);
    const result = await this.reservationService.addReservation({
      cabinType: sel.cabin,
      checkIn: sel.checkIn,
      checkOut: sel.checkOut,
      guests: this.guests(),
      phone
    });
    this.isBooking.set(false);

    if (!result.success) {
      this.message.error(result.message);
      if (result.status === 409) this.selection.set(null);
      return;
    }

    const created = result.data;
    const choice = this.payChoice();
    this.selection.set(null);

    if (choice === 'onsite') {
      this.message.success('Cerere trimisă. Plata se face la sosire.');
      return;
    }

    this.openPayment(created, choice === 'deposit' ? 'deposit' : 'full');
  }

  // ==========================================
  // PLATA
  // ==========================================
  openPayment(res: Reservation, kind: PaymentKind): void {
    const remaining = this.reservationService.remainingFor(res);
    const amount = kind === 'deposit'
      ? Math.min(this.reservationService.depositFor(res.price), remaining)
      : remaining;

    this.payTarget.set(res);
    this.payKind.set(kind);
    this.payAmount.set(amount);
    this.isPayOpen.set(true);
  }

  payDeposit(res: Reservation): void { this.openPayment(res, 'deposit'); }
  payRemaining(res: Reservation): void { this.openPayment(res, 'full'); }

  closePayment(): void {
    if (this.isPaying()) return;
    this.isPayOpen.set(false);
    this.payTarget.set(null);
  }

  async confirmPayment(): Promise<void> {
    const res = this.payTarget();
    if (!res || this.isPaying()) return;

    this.isPaying.set(true);
    const result = await this.paymentService.pay(res.id, this.payKind());
    this.isPaying.set(false);

    if (!result.success) {
      this.message.error(result.message || 'Plata nu a putut fi procesată. Încearcă din nou.');
      return;
    }

    if (result.reservation) this.reservationService.upsert(result.reservation);
    this.isPayOpen.set(false);
    this.payTarget.set(null);
    this.message.success(result.message);
  }

  // ==========================================
  // CHITANȚA
  // ==========================================
  printReceipt(res: Reservation): void {
    if (!isBrowser) return;

    const lei = (n: number) => new Intl.NumberFormat('ro-RO').format(n) + ' lei';
    const date = res.paidAt
      ? new Intl.DateTimeFormat('ro-RO', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(res.paidAt))
      : '—';

    const html = `
      <!doctype html>
      <html lang="ro"><head><meta charset="utf-8" />
      <title>Chitanță ${escapeHtml(res.paymentRef ?? res.id)}</title>
      <style>
        body { font-family: system-ui, sans-serif; color: #1a1a1a; padding: 48px; max-width: 620px; margin: 0 auto; }
        h1 { font-size: 20px; margin: 0 0 4px; }
        .sub { color: #666; font-size: 13px; margin-bottom: 32px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 28px; }
        td { padding: 10px 0; border-bottom: 1px solid #eee; font-size: 14px; }
        td:last-child { text-align: right; }
        .total { font-size: 20px; font-weight: 700; }
        .foot { color: #888; font-size: 12px; border-top: 1px solid #eee; padding-top: 16px; }
      </style></head>
      <body>
        <h1>BookingCabins</h1>
        <p class="sub">Chitanță ${escapeHtml(res.paymentRef ?? '—')}, ${escapeHtml(date)}</p>
        <table>
          <tr><td>Client</td><td>${escapeHtml(res.clientName)}</td></tr>
          <tr><td>Unitate</td><td>${escapeHtml(res.cabinType)}</td></tr>
          <tr><td>Perioada</td><td>${escapeHtml(res.checkIn)} → ${escapeHtml(res.checkOut)}</td></tr>
          <tr><td>Oaspeți</td><td>${escapeHtml(res.guests)}</td></tr>
          <tr><td>Total sejur</td><td>${lei(res.price)}</td></tr>
          <tr><td>Achitat</td><td class="total">${lei(res.amountPaid)}</td></tr>
          <tr><td>Rest de plată</td><td>${lei(Math.max(0, res.price - res.amountPaid))}</td></tr>
        </table>
        <p class="foot">Bran, Județul Brașov, rezervari&#64;bookingcabins.ro</p>
      </body></html>`;

    const win = window.open('', '_blank', 'width=720,height=800');
    if (!win) {
      this.message.error('Permite ferestrele pop-up ca să poți printa chitanța.');
      return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  }

  // ==========================================
  // CONT
  // ==========================================
  isSavingAccount = signal(false);

  async updateAccount(): Promise<void> {
    if (!this.accountForm.valid || this.isSavingAccount()) return;

    const { firstName, lastName, password } = this.accountForm.value;
    this.isSavingAccount.set(true);
    // Parola se schimbă doar dacă a fost completată
    const result = await this.authService.updateAccount({ firstName, lastName, password: (password || '').trim() });
    this.isSavingAccount.set(false);

    if (!result.success) {
      this.message.error(result.message);
      return;
    }

    this.currentUserName = this.authService.getCurrentUserName();
    this.firstName = this.authService.user()?.firstName ?? firstName;
    this.accountForm.patchValue({ password: '' });
    this.message.success(result.message);
  }

  async deleteMyReservation(id: string, status: string): Promise<void> {
    if (status !== 'În Așteptare') {
      this.message.error('Rezervările deja procesate nu pot fi anulate din cont.');
      return;
    }

    const result = await this.reservationService.cancelReservation(id);
    if (result.success) this.message.success('Cererea a fost anulată.');
    else this.message.error(result.message);
  }

  getStatusColor(status: string): string {
    if (status === 'Confirmat') return 'green';
    if (status === 'Anulat') return 'red';
    return 'orange';
  }

  getPaymentColor(paymentStatus: string): string {
    if (paymentStatus === 'Achitat integral') return 'green';
    if (paymentStatus === 'Avans achitat') return 'gold';
    return 'default';
  }

  logout(): void {
    this.authService.logout();
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !isBrowser) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 150;
        canvas.height = 150;
        ctx?.drawImage(img, 0, 0, 150, 150);

        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);
        this.profileImageUrl.set(compressedBase64);
        localStorage.setItem(`avatar_${this.currentUserEmail}`, compressedBase64);
        this.message.success('Poza de profil a fost actualizată.');
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  }
}
