import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import { Reservation } from './reservation';
import { request } from './request';

export type PaymentKind = 'deposit' | 'full';

export interface PaymentResult {
  success: boolean;
  reference: string;
  message: string;
  /** Rezervarea așa cum a salvat-o serverul după plată. */
  reservation?: Reservation;
}

/**
 * ============================================================
 * PROCESAREA PLĂȚILOR
 * ============================================================
 *
 * Această implementare NU încasează bani reali și NU cere date
 * de card. Serverul (POST /api/reservations/:id/pay) simulează
 * răspunsul unui procesator: el calculează suma (avans sau rest),
 * refuză plata dublă și marchează rezervarea. Browserul nu poate
 * trimite nici suma, nici starea plății.
 *
 * DE CE nu există câmpuri pentru numărul cardului:
 * datele de card nu au voie să treacă prin codul propriu decât
 * dacă ești certificat PCI-DSS. Soluția corectă — și cea folosită
 * de toată lumea — e să redirecționezi utilizatorul către pagina
 * securizată a procesatorului, care îți întoarce doar un rezultat.
 *
 * ------------------------------------------------------------
 * CUM CONECTEZI PLĂȚI REALE (Stripe Checkout)
 * ------------------------------------------------------------
 * 1. Backendul există deja (src/api/api.ts). Cheia secretă
 *    Stripe stă în .env pe server, NICIODATĂ în aplicația
 *    Angular, pentru că oricine poate citi codul din browser.
 *
 * 2. Adaugi în src/api/api.ts un endpoint care creează sesiunea
 *    (suma o calculează serverul, ca acum în /pay):
 *
 *      POST /api/payments/create-session
 *      body: { reservationId, kind }
 *      → răspuns: { checkoutUrl }
 *
 * 3. Înlocuiești corpul metodei `pay()` de mai jos cu:
 *
 *      const res = await fetch('/api/payments/create-session', {
 *        method: 'POST',
 *        headers: { 'Content-Type': 'application/json' },
 *        body: JSON.stringify({ reservationId, kind })
 *      });
 *      const { checkoutUrl } = await res.json();
 *      window.location.href = checkoutUrl;
 *
 * 4. Stripe întoarce utilizatorul pe o rută de succes, iar
 *    confirmarea reală a plății o primești pe webhook, pe server.
 *    Abia acolo marchezi rezervarea ca plătită — niciodată doar
 *    pe baza redirectului, care poate fi falsificat.
 * ============================================================
 */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private http = inject(HttpClient);

  /** Cere serverului să înregistreze plata. Suma o stabilește serverul, nu pagina. */
  async pay(reservationId: string, kind: PaymentKind): Promise<PaymentResult> {
    const res = await request(this.http.post<{ reservation: Reservation; reference: string; message: string }>(
      `/api/reservations/${encodeURIComponent(reservationId)}/pay`, { kind }
    ));

    return res.success
      ? { success: true, ...res.data }
      : { success: false, reference: '', message: res.message };
  }
}
