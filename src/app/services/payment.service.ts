import { Injectable } from '@angular/core';

export type PaymentKind = 'deposit' | 'full';

export interface PaymentResult {
  success: boolean;
  reference: string;
  message: string;
}

/**
 * ============================================================
 * PROCESAREA PLĂȚILOR
 * ============================================================
 *
 * Această implementare NU încasează bani reali și NU cere date
 * de card. Simulează răspunsul unui procesator, ca fluxul din
 * interfață să fie complet și testabil.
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
 * 1. Ai nevoie de un backend (Node/.NET/PHP — orice). Cheia
 *    secretă Stripe NU poate sta în aplicația Angular, pentru că
 *    oricine poate citi codul din browser.
 *
 * 2. Backendul expune un endpoint care creează sesiunea:
 *
 *      POST /api/payments/create-session
 *      body: { reservationId, amount, currency: 'ron' }
 *      → răspuns: { checkoutUrl }
 *
 * 3. Înlocuiești corpul metodei `pay()` de mai jos cu:
 *
 *      const res = await fetch('/api/payments/create-session', {
 *        method: 'POST',
 *        headers: { 'Content-Type': 'application/json' },
 *        body: JSON.stringify({ reservationId, amount })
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

  /** Simulează procesarea. Întoarce o referință ca un procesator real. */
  async pay(reservationId: number, amount: number, kind: PaymentKind): Promise<PaymentResult> {
    await this.delay(1400);

    const reference = this.buildReference(kind);

    return {
      success: true,
      reference,
      message: kind === 'deposit'
        ? `Avans de ${amount} lei înregistrat.`
        : `Plată integrală de ${amount} lei înregistrată.`
    };
  }

  private buildReference(kind: PaymentKind): string {
    const prefix = kind === 'deposit' ? 'AV' : 'PL';
    const stamp = Date.now().toString(36).toUpperCase().slice(-6);
    const rand = Math.random().toString(36).toUpperCase().slice(2, 6);
    return `${prefix}-${stamp}-${rand}`;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
