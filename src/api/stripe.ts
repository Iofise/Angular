import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Stripe Checkout fără pachetul `stripe`: două apeluri HTTP și o verificare de semnătură.
 * Cheia secretă stă doar în mediul serverului (STRIPE_SECRET_KEY), niciodată în aplicația Angular.
 */
export interface StripeConfig {
  secretKey: string;
  /** Secretul endpoint-ului de webhook (whsec_...), din Stripe Dashboard → Developers → Webhooks. */
  webhookSecret: string;
  /** Doar pentru teste: înlocuiește apelul către api.stripe.com. */
  fetch?: typeof fetch;
}

export interface CheckoutParams {
  reservationId: string;
  kind: 'deposit' | 'full';
  /** În lei întregi; Stripe primește bani (x100). */
  amount: number;
  productName: string;
  customerEmail: string | null;
  successUrl: string;
  cancelUrl: string;
  /** Limba paginii Stripe Checkout. */
  locale: 'ro' | 'en';
  /** Cât rămâne deschisă pagina de plată (Stripe cere cel puțin 30 de minute); fără el, 24 de ore. */
  expiresInMinutes?: number;
}

/** Creează o sesiune Checkout și întoarce adresa paginii de plată Stripe. */
export async function createCheckoutSession(cfg: StripeConfig, p: CheckoutParams): Promise<string> {
  const form = new URLSearchParams({
    mode: 'payment',
    locale: p.locale,
    client_reference_id: p.reservationId,
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    'metadata[reservationId]': p.reservationId,
    'metadata[kind]': p.kind,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'ron',
    'line_items[0][price_data][unit_amount]': String(p.amount * 100),
    'line_items[0][price_data][product_data][name]': p.productName,
  });
  if (p.customerEmail) form.set('customer_email', p.customerEmail);
  if (p.expiresInMinutes) form.set('expires_at', String(Math.floor(Date.now() / 1000) + p.expiresInMinutes * 60));

  const res = await (cfg.fetch ?? fetch)('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { url?: unknown; error?: { message?: string } };
  if (!res.ok || typeof data.url !== 'string') {
    throw new Error(`Stripe a răspuns ${res.status}: ${data.error?.message ?? 'fără adresă de plată'}`);
  }
  return data.url;
}

const TOLERANCE_SECONDS = 300;

/**
 * Antetul `Stripe-Signature` are forma `t=<timp>,v1=<hmac>`; hmac = HMAC-SHA256(secret, "<timp>.<corpul exact primit>").
 * Se verifică pe octeții primiți, înainte de orice parsare JSON, iar timpul trebuie să fie recent (fără reluarea unui mesaj vechi).
 */
export function verifyStripeSignature(rawBody: Buffer, header: string | undefined, secret: string, nowMs = Date.now()): boolean {
  if (!header) return false;
  const parts = header.split(',').map(part => part.trim().split('=') as [string, string | undefined]);
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
  return parts
    .filter(([key]) => key === 'v1')
    .some(([, signature]) => {
      const given = Buffer.from(signature ?? '', 'hex');
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
}
