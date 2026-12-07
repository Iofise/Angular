import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import { Reservation } from './reservation';
import { request } from './request';

export type PaymentKind = 'deposit' | 'full';

/** stripe: plată reală pe pagina Stripe; simulated: doar în dezvoltare, fără bani; off: plata online e oprită. */
export type PaymentMode = 'stripe' | 'simulated' | 'off';

export interface PaymentResult {
  success: boolean;
  reference: string;
  message: string;
  /** Rezervarea așa cum a salvat-o serverul (doar la plata simulată). */
  reservation?: Reservation;
  /** Pagina de plată Stripe; browserul trebuie dus acolo. */
  checkoutUrl?: string;
}

/**
 * ============================================================
 * PLĂȚILE
 * ============================================================
 * Browserul nu trimite niciodată suma, starea plății sau date de card.
 *
 * - Cu Stripe configurat pe server (STRIPE_SECRET_KEY și STRIPE_WEBHOOK_SECRET în .env), POST /api/reservations/:id/pay
 *   calculează suma și întoarce adresa paginii securizate Stripe Checkout. Clientul plătește acolo, iar rezervarea
 *   devine plătită abia când webhook-ul semnat al Stripe ajunge pe server (POST /api/stripe/webhook): redirectul
 *   înapoi pe site poate fi falsificat, webhook-ul nu.
 * - Fără Stripe, cu SIMULATE_PAYMENTS=true (doar în dezvoltare), serverul marchează plata pe loc, fără să încaseze nimic.
 * - Fără niciuna, plata online e oprită (modul „off").
 *
 * Datele de card nu au voie să treacă prin codul propriu decât cu certificare PCI-DSS; de aceea nu există câmpuri de card.
 * ============================================================
 */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private http = inject(HttpClient);

  /** Necunoscut (null) până răspunde serverul; pagina presupune atunci că plata merge, iar serverul decide oricum. */
  readonly mode = signal<PaymentMode | null>(null);

  async loadMode(): Promise<void> {
    const res = await request(this.http.get<{ mode: PaymentMode }>('/api/payments/mode'));
    if (res.success) this.mode.set(res.data.mode);
  }

  /** Cere serverului să pornească sau să înregistreze plata. Suma o stabilește serverul, nu pagina. */
  pay(reservationId: string, kind: PaymentKind): Promise<PaymentResult> {
    return this.start(`/api/reservations/${encodeURIComponent(reservationId)}/pay`, kind);
  }

  /** Plata rezervării fără cont, prin linkul ei; Stripe o aduce înapoi pe aceeași pagină. */
  payBooking(token: string, kind: PaymentKind): Promise<PaymentResult> {
    return this.start(`/api/bookings/${encodeURIComponent(token)}/pay`, kind);
  }

  private async start(url: string, kind: PaymentKind): Promise<PaymentResult> {
    const res = await request(this.http.post<{ checkoutUrl?: string; reservation?: Reservation; reference?: string; message?: string }>(url, { kind }));

    if (!res.success) return { success: false, reference: '', message: res.message };
    const { checkoutUrl, reservation, reference, message } = res.data;
    return { success: true, reference: reference ?? '', message: message ?? '', reservation, checkoutUrl };
  }
}
