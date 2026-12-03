import { Component, computed, inject, signal, OnInit, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ReservationService, Reservation, DEPOSIT_RATE } from '../../services/reservation';
import { PaymentService, PaymentKind } from '../../services/payment.service';
import { AuthService } from '../../services/auth.service';
import { strongPassword } from '../../validators/password';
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

/** Gardă SSR: pe server nu există localStorage. */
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

  currentUserEmail = this.authService.getCurrentUserEmail() || 'Client';
  currentUserName = this.authService.getCurrentUserName() || 'Client';
  firstName = this.currentUserName.split(' ')[0];

  profileImageUrl = signal<string | null>(null);
  activeTab = signal<'rezervare' | 'cont'>('rezervare');

  selection = signal<RangeSelection | null>(null);
  guests = signal(2);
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

  myReservations = computed(() => {
    const emailLower = this.currentUserEmail.toLowerCase();
    const nameLower = this.currentUserName.toLowerCase();
    return this.reservationService.reservationsSignal().filter(res =>
      res.clientEmail
        ? res.clientEmail === emailLower
        // Rezervările mai vechi n-au email salvat: rămân asociate după nume
        : res.clientName.toLowerCase() === emailLower || res.clientName.toLowerCase() === nameLower
    );
  });

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      this.activeTab.set(params['tab'] === 'cont' ? 'cont' : 'rezervare');
    });

    const usersDB = this.authService.getUsersDB();
    const myUserData: any = usersDB.find((u: any) => u.email === this.currentUserEmail) || {};

    // Fără gardă, randarea pe server ar arunca „localStorage is not defined"
    if (isBrowser) {
      const avatar = localStorage.getItem(`avatar_${this.currentUserEmail}`);
      if (avatar) this.profileImageUrl.set(avatar);
    }

    this.accountForm = this.fb.group({
      firstName: [myUserData.firstName || this.firstName, Validators.required],
      lastName: [myUserData.lastName || '', Validators.required],
      email: [{ value: this.currentUserEmail, disabled: true }],
      // Gol intenționat: parola nu se preîncarcă în câmp
      password: ['', strongPassword()]
    });
  }

  /** Esc închide fereastra de plată. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isPayOpen()) this.closePayment();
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
  submitBooking(): void {
    const sel = this.selection();
    if (!sel) return;

    if (this.guests() > sel.maxGuests) {
      this.message.error(`${sel.cabin} primește maximum ${sel.maxGuests} oaspeți.`);
      return;
    }

    if (!this.reservationService.checkAvailability(sel.cabin, sel.checkIn, sel.checkOut)) {
      this.message.error(`${sel.cabin} tocmai a fost ocupată în perioada aleasă.`);
      this.selection.set(null);
      return;
    }

    const created = this.reservationService.addReservation({
      clientName: this.currentUserName,
      clientEmail: this.currentUserEmail.toLowerCase(),
      cabinType: sel.cabin,
      checkIn: sel.checkIn,
      checkOut: sel.checkOut,
      guests: this.guests(),
      price: sel.total,
      status: 'În Așteptare'
    });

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
    const result = await this.paymentService.pay(res.id, this.payAmount(), this.payKind());
    this.isPaying.set(false);

    if (!result.success) {
      this.message.error('Plata nu a putut fi procesată. Încearcă din nou.');
      return;
    }

    this.reservationService.registerPayment(res.id, this.payAmount(), result.reference);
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
  updateAccount(): void {
    if (!this.accountForm.valid) return;

    const usersDB = this.authService.getUsersDB();
    const userIndex = usersDB.findIndex((u: any) => u.email === this.currentUserEmail);
    if (userIndex === -1) return;

    usersDB[userIndex].firstName = this.accountForm.value.firstName;
    usersDB[userIndex].lastName = this.accountForm.value.lastName;

    // Parola se schimbă doar dacă a fost completată
    const newPassword = (this.accountForm.value.password || '').trim();
    if (newPassword) usersDB[userIndex].password = newPassword;

    this.authService.saveUsersDB(usersDB);

    const newFullName = `${this.accountForm.value.firstName} ${this.accountForm.value.lastName}`;
    if (isBrowser) localStorage.setItem('currentUserName', newFullName);

    this.currentUserName = newFullName;
    this.firstName = this.accountForm.value.firstName;
    this.accountForm.patchValue({ password: '' });

    this.message.success('Datele contului au fost actualizate.');
  }

  deleteMyReservation(id: number, status: string): void {
    if (status === 'În Așteptare') {
      this.reservationService.deleteReservation(id);
      this.message.success('Cererea a fost anulată.');
    } else {
      this.message.error('Rezervările deja procesate nu pot fi anulate din cont.');
    }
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
