import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { CABIN_TYPE, CABINS, DEPOSIT_RATE } from '../data/cabins';
import { Result, request } from './request';

export { DEPOSIT_RATE };

/** Perioada aleasă pe pagina principală, înainte de cont. */
export interface PendingStay {
  checkIn: string;
  checkOut: string;
}

const PENDING_STAY_KEY = 'pendingStay';
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export type ReservationStatus = 'Confirmat' | 'În Așteptare' | 'Anulat';
export type PaymentStatus = 'Neachitat' | 'Avans achitat' | 'Achitat integral';

export interface Reservation {
  /** UUID generat de server. */
  id: string;
  clientName: string;
  /** Contul care a făcut rezervarea. Lipsește la rezervările create de admin. */
  clientEmail?: string | null;
  phone?: string | null;
  cabinType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  price: number;
  status: ReservationStatus;

  paymentStatus: PaymentStatus;
  amountPaid: number;
  paidAt?: string | null;
  paymentRef?: string | null;
  /** Doar la cererile fără cont: până când își ține zilele fără avans sau confirmare. */
  holdUntil?: string | null;
}

/** O perioadă ocupată, fără date despre client: tot ce vede calendarul public. */
export interface BusyRange {
  cabinType: string;
  checkIn: string;
  checkOut: string;
}

/** Ce trimite clientul: unitatea, perioada, oaspeții și telefonul. Prețul, emailul și starea le stabilește serverul. */
export interface StayRequest {
  cabinType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  /** Obligatoriu pentru client; adminul îl poate lăsa gol. */
  phone?: string | null;
}

/** Rezervarea fără cont: în plus numele și emailul unde pleacă linkul. */
export type GuestRequest = StayRequest & { name: string; email: string };

/** Linkul privat al rezervării fără cont: `/rezervare/<token>`. */
export interface GuestBooking {
  reservation: Reservation;
  token: string;
}

/** Ce poate seta adminul din formular. */
export type AdminReservation = StayRequest & Pick<Reservation, 'clientName' | 'price' | 'status'>;

/**
 * Rezervările vin de pe server. Clientul primește doar rezervările contului lui, adminul pe toate;
 * filtrarea o face serverul, nu pagina.
 */
@Injectable({ providedIn: 'root' })
export class ReservationService {
  private http = inject(HttpClient);

  reservationsSignal = signal<Reservation[]>([]);
  busySignal = signal<BusyRange[]>([]);

  /** Cât timp serverul n-a răspuns, listele nu afișează „nu ai nicio rezervare". */
  listState = signal<'loading' | 'ready' | 'error'>('loading');
  listError = signal('');
  /** Dacă disponibilitatea nu s-a încărcat, calendarul ar arăta totul liber: pagina trebuie să spună asta. */
  availabilityFailed = signal(false);

  /** Perioada aleasă fără cont trece prin înregistrare și confirmarea emailului, care se poate deschide în alt tab. */
  rememberStay(stay: PendingStay): void {
    localStorage.setItem(PENDING_STAY_KEY, JSON.stringify({ checkIn: stay.checkIn, checkOut: stay.checkOut }));
  }

  /**
   * Perioada păstrată, o singură dată (cheia se șterge la citire). Oricine poate scrie în localStorage, așa că aici se
   * verifică doar forma; zilele trecute, sejurul minim și zilele ocupate le verifică calendarul, iar la trimitere serverul.
   */
  takeStay(): PendingStay | null {
    const raw = localStorage.getItem(PENDING_STAY_KEY);
    localStorage.removeItem(PENDING_STAY_KEY);
    try {
      const s = JSON.parse(raw ?? 'null') as Partial<PendingStay> | null;
      const day = (v: unknown): v is string => typeof v === 'string' && ISO_DAY.test(v);
      return s && day(s.checkIn) && day(s.checkOut) && s.checkIn < s.checkOut ? { checkIn: s.checkIn, checkOut: s.checkOut } : null;
    } catch {
      return null;
    }
  }

  depositFor(total: number): number {
    return Math.round(total * DEPOSIT_RATE);
  }

  remainingFor(res: Reservation): number {
    return Math.max(0, res.price - (res.amountPaid ?? 0));
  }

  // ==========================================
  // ÎNCĂRCARE
  // ==========================================
  async loadAvailability(): Promise<void> {
    const res = await request(this.http.get<BusyRange[]>('/api/availability'));
    this.availabilityFailed.set(!res.success);
    if (res.success) this.busySignal.set(res.data);
  }

  /** La deconectare sau sesiune expirată nu rămân în memorie rezervările contului anterior. */
  clear(): void {
    this.reservationsSignal.set([]);
    this.listState.set('loading');
  }

  /** Rezervările contului autentificat. */
  loadMine(quiet = false): Promise<Result<Reservation[]>> {
    return this.load('/api/reservations', quiet);
  }

  /** Toate rezervările (doar pentru admin; serverul refuză restul). */
  loadAll(): Promise<Result<Reservation[]>> {
    return this.load('/api/admin/reservations');
  }

  /** `quiet`: reîncărcare a aceleiași liste (ex. după o plată); lista rămâne pe ecran în loc de schelet. */
  private async load(url: string, quiet = false): Promise<Result<Reservation[]>> {
    if (!quiet) {
      // Golim lista întâi, ca un cont nou să nu vadă nici măcar o clipă datele contului anterior
      this.reservationsSignal.set([]);
      this.listState.set('loading');
    }
    const res = await request(this.http.get<Reservation[]>(url));
    if (res.success) {
      this.reservationsSignal.set(res.data);
      this.listState.set('ready');
    } else if (!quiet) {
      this.listError.set(res.message);
      this.listState.set('error');
    }
    return res;
  }

  // ==========================================
  // VERIFICĂRI ÎN PAGINĂ (serverul le reface oricum)
  // ==========================================
  /** Pentru tipul de cabană ajunge ca una dintre cabane să fie liberă pe tot sejurul, ca la server. */
  checkAvailability(cabinType: string, checkIn: string, checkOut: string): boolean {
    if (cabinType === CABIN_TYPE.name) return CABINS.some(c => this.checkAvailability(c.name, checkIn, checkOut));
    return !this.busySignal().some(r => r.cabinType === cabinType && checkIn < r.checkOut && checkOut > r.checkIn);
  }

  /** Rezervarea care se suprapune peste interval, din lista adminului. */
  findConflict(cabinType: string, checkIn: string, checkOut: string, ignoreId?: string | null): Reservation | undefined {
    return this.reservationsSignal().find(r =>
      r.cabinType === cabinType &&
      r.status !== 'Anulat' &&
      (ignoreId == null || r.id !== ignoreId) &&
      (checkIn < r.checkOut && checkOut > r.checkIn)
    );
  }

  // ==========================================
  // CLIENT
  // ==========================================
  addReservation(stay: StayRequest): Promise<Result<Reservation>> {
    return this.save(this.http.post<Reservation>('/api/reservations', stay));
  }

  cancelReservation(id: string): Promise<Result<Reservation>> {
    return this.save(this.http.delete<Reservation>(`/api/reservations/${encodeURIComponent(id)}`));
  }

  // ==========================================
  // FĂRĂ CONT (linkul privat e cheia)
  // ==========================================
  async bookAsGuest(stay: GuestRequest): Promise<Result<GuestBooking>> {
    const res = await request(this.http.post<GuestBooking>('/api/bookings', stay));
    if (res.success) void this.loadAvailability();
    return res;
  }

  getBooking(token: string): Promise<Result<Reservation>> {
    return request(this.http.get<Reservation>(`/api/bookings/${encodeURIComponent(token)}`));
  }

  cancelBooking(token: string): Promise<Result<Reservation>> {
    return request(this.http.delete<Reservation>(`/api/bookings/${encodeURIComponent(token)}`));
  }

  // ==========================================
  // ADMIN
  // ==========================================
  saveAsAdmin(data: AdminReservation, id: string | null): Promise<Result<Reservation>> {
    const body: AdminReservation = {
      clientName: data.clientName, cabinType: data.cabinType, checkIn: data.checkIn, checkOut: data.checkOut,
      guests: data.guests, price: data.price, status: data.status, phone: data.phone,
    };
    return this.save(id
      ? this.http.put<Reservation>(`/api/admin/reservations/${encodeURIComponent(id)}`, body)
      : this.http.post<Reservation>('/api/admin/reservations', body));
  }

  async deleteAsAdmin(id: string): Promise<Result<null>> {
    const res = await request(this.http.delete<null>(`/api/admin/reservations/${encodeURIComponent(id)}`));
    if (res.success) {
      this.reservationsSignal.update(list => list.filter(r => r.id !== id));
      void this.loadAvailability();
    }
    return res;
  }

  /** Pune în listă rezervarea întoarsă de server (nouă sau modificată). */
  upsert(saved: Reservation): void {
    this.reservationsSignal.update(list =>
      list.some(r => r.id === saved.id) ? list.map(r => (r.id === saved.id ? saved : r)) : [...list, saved]
    );
  }

  private async save(call: Observable<Reservation>): Promise<Result<Reservation>> {
    const res = await request(call);
    if (res.success) {
      this.upsert(res.data);
      void this.loadAvailability();
    }
    return res;
  }
}
