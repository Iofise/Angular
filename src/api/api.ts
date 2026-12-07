import express, { type NextFunction, type Request, type Response } from 'express';
import { argon2, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

import { CABIN_BY_NAME, CABINS, DEPOSIT_RATE, MIN_NIGHTS } from '../app/data/cabins';
import { EN } from '../app/i18n/en';
import { isStrongPassword, PASSWORD_RULE } from '../app/validators/password';
import { normalizePhone } from '../app/validators/phone';
import { buildFeed, createIcalSync, feedKey, type IcalConfig, validFeedKey } from './ical';
import type { SendMail } from './mail';
import { createCheckoutSession, type StripeConfig, verifyStripeSignature } from './stripe';

/**
 * API-ul site-ului, montat de src/server.ts sub /api.
 * Tot ce ține de cont, rol și rezervări se decide aici; browserul doar afișează.
 */
export interface ApiOptions {
  db: DatabaseSync;
  sendMail: SendMail;
  /** Adresa publică a site-ului, pentru linkurile din emailuri. Niciodată din antetul Host (ar permite linkuri otrăvite). */
  appUrl: string;
  /** Plăți reale prin Stripe Checkout. Rezervarea se marchează plătită doar din webhook-ul semnat. */
  stripe?: StripeConfig;
  /** Plată simulată (nu se încasează nimic): doar pentru dezvoltare și teste, niciodată în producție. */
  simulatePayments?: boolean;
  /** Calendare iCal: linkurile de export (au nevoie de `secret`) și calendarele din platforme de citit. */
  ical?: IcalConfig;
}

type Role = 'admin' | 'client';

interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
}

interface UserRow extends SessionUser {
  passwordHash: string;
  emailVerifiedAt: string | null;
}

interface ReservationRow {
  id: string;
  clientName: string;
  clientEmail: string | null;
  cabinType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  price: number;
  status: string;
  paymentStatus: string;
  amountPaid: number;
  phone: string | null;
  holdUntil: string | null;
}

/** Cât își ține o cerere fără cont zilele blocate cât timp nu are avans și nu e confirmată. */
const HOLD_MS = 60 * 60_000;
/** Cât se mai ține după ce omul a pornit plata cu cardul: sesiunea Stripe durează cel puțin 30 de minute. */
const PAYING_HOLD_MS = 35 * 60_000;

/** Tot rândul, fără hash-ul linkului de oaspete: asta pleacă spre browser. */
const ROW = 'id, clientName, clientEmail, cabinType, checkIn, checkOut, guests, price, status, paymentStatus, amountPaid, paidAt, paymentRef, phone, holdUntil, createdAt';

/** Partea din obiectul „Checkout Session" al Stripe pe care o folosim; tot ce vine din webhook se verifică la folosire. */
interface StripeSession {
  id?: unknown;
  payment_status?: unknown;
  amount_total?: unknown;
  currency?: unknown;
  metadata?: { reservationId?: unknown; kind?: unknown };
}

const COOKIE = 'sid';
const DAY = 86_400_000;
const SESSION_SHORT = DAY / 2;
const SESSION_REMEMBER = 30 * DAY;
const VERIFY_TTL = DAY;
const RESET_TTL = 60 * 60_000;
const STATUSES = ['Confirmat', 'În Așteptare', 'Anulat'];

// ==========================================
// PAROLE (argon2id, inclus în Node 24.7+)
// ==========================================
const ARGON = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };

function argon(message: string, nonce: Buffer, params = ARGON): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    argon2('argon2id', { message, nonce, ...params }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

const b64 = (buf: Buffer) => buf.toString('base64').replace(/=+$/, '');

/** Format PHC standard, verificabil și de pachetul npm `argon2` dacă schimbi vreodată implementarea. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await argon(password, salt);
  return `$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$${b64(salt)}$${b64(key)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, alg, , params, salt, hash] = stored.split('$');
  const p = /^m=(\d+),t=(\d+),p=(\d+)$/.exec(params ?? '');
  if (alg !== 'argon2id' || !p || !salt || !hash) return false;

  const expected = Buffer.from(hash, 'base64');
  const key = await argon(password, Buffer.from(salt, 'base64'), {
    memory: +p[1], passes: +p[2], parallelism: +p[3], tagLength: expected.length,
  });
  return timingSafeEqual(key, expected);
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

// ==========================================
// VALIDARE (tot ce vine din browser e suspect)
// ==========================================
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

function email(value: unknown): string | null {
  const v = text(value, 254)?.toLowerCase();
  return v && EMAIL_RE.test(v) ? v : null;
}

/** Cutia poștală în care ajunge adresa (deja cu litere mici): fără „+etichetă” și, la Gmail, fără puncte. */
export function mailbox(addr: string): string {
  const at = addr.lastIndexOf('@');
  const domain = addr.slice(at + 1);
  const gmail = domain === 'gmail.com' || domain === 'googlemail.com';
  const local = addr.slice(0, at).split('+')[0];
  return gmail ? `${local.replaceAll('.', '')}@gmail.com` : `${local}@${domain}`;
}

function isoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().startsWith(value) ? value : null;
}

function int(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Data de azi a serverului, în același format ca datele din calendar. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Stay {
  cabinType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  nights: number;
  pricePerNight: number;
}

/** Unitatea, perioada și oaspeții, verificate. Întoarce textul erorii dacă ceva nu e în regulă. */
function readStay(body: Record<string, unknown>, opts: { minNights: number; allowPast: boolean }): Stay | string {
  const name = body['cabinType'];
  if (typeof name !== 'string' || !Object.hasOwn(CABIN_BY_NAME, name)) return 'Alege o unitate existentă.';
  const cabin = CABIN_BY_NAME[name];

  const checkIn = isoDate(body['checkIn']);
  const checkOut = isoDate(body['checkOut']);
  if (!checkIn || !checkOut) return 'Datele sejurului nu sunt valide.';
  if (!opts.allowPast && checkIn < today()) return 'Data sosirii a trecut deja.';

  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY);
  if (nights < 1) return 'Data plecării trebuie să fie după data sosirii.';
  if (nights < opts.minNights) return `Sejurul minim este de ${opts.minNights} nopți.`;
  if (nights > 60) return 'Sejurul maxim este de 60 de nopți.';

  const guests = int(body['guests'], 1, cabin.maxGuests);
  if (!guests) return `${cabin.name} primește maximum ${cabin.maxGuests} oaspeți.`;

  return { cabinType: cabin.name, checkIn, checkOut, guests, nights, pricePerNight: cabin.price };
}

function paymentStatusFor(price: number, paid: number): string {
  if (paid <= 0) return 'Neachitat';
  return paid >= price ? 'Achitat integral' : 'Avans achitat';
}

const stayLine = (r: { cabinType: string; checkIn: string; checkOut: string; guests: number }) =>
  `${r.cabinType}, ${r.checkIn} → ${r.checkOut}, ${r.guests} oaspeți`;

const wantsEnglish = (req: Request | undefined): boolean => /(?:^|;\s*)lang=en(?:;|$)/.test(req?.headers.cookie ?? '');

/** Mesajele cu valori (`{0}`) se recunosc după formă: „Sejurul minim este de 2 nopți." → „The minimum stay is 2 nights." */
const EN_TEMPLATES = Object.keys(EN).filter(key => key.includes('{')).map(key => ({
  re: new RegExp('^' + key.split(/\{\d+\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$'),
  en: EN[key],
}));

/** Mesajele pentru vizitator urmează limba din cookie-ul `lang` (setat de comutatorul din pagini); ce nu are traducere rămâne în română. */
function localize(req: Request | undefined, text: string): string {
  if (!wantsEnglish(req)) return text;
  if (EN[text]) return EN[text];
  for (const { re, en } of EN_TEMPLATES) {
    const m = re.exec(text);
    if (m) return en.replace(/\{(\d+)\}/g, (_, i) => m[+i + 1]);
  }
  return text;
}

const fail = (res: Response, status: number, message: string): void => {
  res.status(status).json({ message: localize(res.req, message) });
};

/**
 * shortcut: contoare în memoria procesului, se resetează la repornire și nu se împart între instanțe;
 * trece pe un depozit comun (Redis) când rulezi mai multe instanțe ale serverului.
 */
function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);

    const key = req.ip ?? 'necunoscut';
    let hit = hits.get(key);
    if (!hit || hit.reset <= now) hits.set(key, (hit = { count: 0, reset: now + windowMs }));

    if (++hit.count > max) {
      res.set('Retry-After', String(Math.ceil((hit.reset - now) / 1000)));
      fail(res, 429, 'Prea multe încercări. Încearcă din nou mai târziu.');
      return;
    }
    next();
  };
}

export function createApi({ db, sendMail, appUrl, stripe, simulatePayments = false, ical }: ApiOptions) {
  const api = express.Router();
  const appOrigin = new URL(appUrl).origin;
  // Comparăm și parolele conturilor inexistente, ca timpul de răspuns să nu arate ce emailuri au cont
  const dummyHash = hashPassword(newToken());

  const publicUser = (u: SessionUser) => ({ email: u.email, firstName: u.firstName, lastName: u.lastName, role: u.role });
  const userByEmail = (mail: string) => db.prepare('SELECT * FROM users WHERE email = ?').get(mail) as UserRow | undefined;
  const reservationById = (id: string) => db.prepare(`SELECT ${ROW} FROM reservations WHERE id = ?`).get(id) as ReservationRow | undefined;
  const ownReservation = (id: string, user: SessionUser) =>
    db.prepare(`SELECT ${ROW} FROM reservations WHERE id = ? AND clientEmail = ? AND accessTokenHash IS NULL`).get(id, user.email) as ReservationRow | undefined;
  /** Rezervarea unui oaspete fără cont: linkul din email e cheia (în bază stă doar hash-ul lui). */
  const bookingByToken = (token: string) =>
    token.length <= 100 ? db.prepare(`SELECT ${ROW} FROM reservations WHERE accessTokenHash = ?`).get(sha256(token)) as ReservationRow | undefined : undefined;

  const icalSync = createIcalSync(db, ical ?? { imports: [] }, today);

  /** O rezervare a noastră sau o zi blocată din calendarul unei platforme (Airbnb, Booking.com). */
  const conflictWith = (stay: Stay, ignoreId: string) =>
    (db.prepare(
      `SELECT 'rezervarea lui ' || clientName AS who, checkIn, checkOut FROM reservations
       WHERE cabinType = ? AND status != 'Anulat' AND id != ? AND checkIn < ? AND checkOut > ? LIMIT 1`,
    ).get(stay.cabinType, ignoreId, stay.checkOut, stay.checkIn) ??
      db.prepare(
        `SELECT 'calendarul extern' AS who, checkIn, checkOut FROM externalBlocks
         WHERE cabinType = ? AND checkIn < ? AND checkOut > ? LIMIT 1`,
      ).get(stay.cabinType, stay.checkOut, stay.checkIn)) as { who: string; checkIn: string; checkOut: string } | undefined;

  function issueEmailToken(userId: string, purpose: 'verify' | 'reset', ttl: number): string {
    const token = newToken();
    db.prepare('DELETE FROM emailTokens WHERE userId = ? AND purpose = ?').run(userId, purpose);
    db.prepare('INSERT INTO emailTokens (tokenHash, userId, purpose, expiresAt) VALUES (?, ?, ?, ?)')
      .run(sha256(token), userId, purpose, Date.now() + ttl);
    return token;
  }

  /** Un token din email merge o singură dată și doar până expiră. */
  function consumeEmailToken(token: unknown, purpose: 'verify' | 'reset'): string | undefined {
    if (typeof token !== 'string' || token.length > 100) return undefined;
    const row = db.prepare('DELETE FROM emailTokens WHERE tokenHash = ? AND purpose = ? RETURNING userId, expiresAt')
      .get(sha256(token), purpose) as { userId: string; expiresAt: number } | undefined;
    return row && row.expiresAt > Date.now() ? row.userId : undefined;
  }

  function sendVerification(user: Pick<UserRow, 'id' | 'email' | 'firstName'>): Promise<void> {
    const token = issueEmailToken(user.id, 'verify', VERIFY_TTL);
    return sendMail(
      user.email,
      'Confirmă adresa de email',
      `Bună, ${user.firstName}!\n\nConfirmă contul Hai la Munte deschizând linkul de mai jos (valabil 24 de ore):\n` +
        `${appOrigin}/login?verify=${token}\n\nDacă nu tu ai creat contul, ignoră acest mesaj.`,
    );
  }

  /** Un email care nu pleacă (furnizor SMTP căzut) nu oprește cererea care l-a declanșat. */
  const notify = (to: string, subject: string, text: string): void => {
    sendMail(to, subject, text).catch(err => console.error('[mail] Emailul nu a plecat:', err));
  };

  /** Cerere nouă de la un client: ajunge la toate conturile de admin. */
  function notifyNewRequest(r: ReservationRow): void {
    const admins = db.prepare(`SELECT email FROM users WHERE role = 'admin'`).all() as { email: string }[];
    const text = [
      'Cerere nouă de rezervare.', '',
      `Client: ${r.clientName} (${r.clientEmail})`,
      `Telefon: ${r.phone}`,
      stayLine(r),
      `Total: ${r.price} lei`, '',
      `O confirmi sau o anulezi din ${appOrigin}/admin`,
    ].join('\n');
    for (const a of admins) notify(a.email, 'Cerere nouă de rezervare', text);
  }

  const isGuestBooking = (id: string) => !!db.prepare('SELECT 1 FROM reservations WHERE id = ? AND accessTokenHash IS NOT NULL').get(id);
  const whereToSee = (r: ReservationRow): string =>
    r.clientEmail && !isGuestBooking(r.id) && userByEmail(r.clientEmail)
      ? `Rezervările tale: ${appOrigin}/client`
      : 'Rezervarea o vezi oricând la linkul din emailul în care ți-am confirmat cererea.';

  /**
   * Oaspetele fără cont primește linkul rezervării: singurul drum înapoi la ea.
   * Adresa nu e verificată, deci emailul nu conține nimic scris de vizitator (numele ar putea fi un mesaj pentru altcineva).
   */
  function sendBookingLink(r: ReservationRow, token: string): void {
    notify(r.clientEmail as string, 'Am primit cererea ta de rezervare', [
      'Bună!', '',
      'Am primit cererea ta de rezervare.', '',
      stayLine(r),
      `Total: ${r.price} lei`, '',
      `O vezi, o plătești sau o anulezi aici: ${appOrigin}/rezervare/${token}`, '',
      'Păstrează emailul: linkul e cheia rezervării tale.',
    ].join('\n'));
  }

  /** Clientul află când rezervarea lui devine „Confirmat" sau „Anulat"; la celelalte stări nu primește nimic. */
  function notifyStatus(r: ReservationRow): void {
    if (!r.clientEmail || (r.status !== 'Confirmat' && r.status !== 'Anulat')) return;

    const confirmed = r.status === 'Confirmat';
    const lines = confirmed
      ? [
          'Rezervarea ta a fost confirmată.', '',
          stayLine(r),
          `Total: ${r.price} lei, achitat: ${r.amountPaid} lei, rest de plată: ${Math.max(0, r.price - r.amountPaid)} lei.`, '',
          'Check-in de la 13:00, check-out până la 11:00.',
        ]
      : [
          'Rezervarea ta a fost anulată.', '',
          stayLine(r), '',
          'Pentru întrebări despre rezervare sau despre sumele deja achitate, contactează-ne.',
        ];

    notify(
      r.clientEmail,
      confirmed ? 'Rezervarea ta este confirmată' : 'Rezervarea ta a fost anulată',
      [`Bună, ${r.clientName}!`, '', ...lines, '', whereToSee(r)].join('\n'),
    );
  }

  /** O plată înregistrată: clientul primește confirmarea, adminii află că a intrat suma. */
  function notifyPaid(r: ReservationRow, amount: number): void {
    const summary = [
      stayLine(r),
      `Sumă primită: ${amount} lei. Achitat în total: ${r.amountPaid} lei din ${r.price} lei.`,
    ];
    if (r.clientEmail) {
      notify(r.clientEmail, 'Am primit plata ta', [`Bună, ${r.clientName}!`, '', 'Am primit plata ta.', '', ...summary, '', whereToSee(r)].join('\n'));
    }
    const admins = db.prepare(`SELECT email FROM users WHERE role = 'admin'`).all() as { email: string }[];
    const text = [`Plată primită de la ${r.clientName}.`, '', ...summary, '', `Rezervări: ${appOrigin}/admin`].join('\n');
    for (const a of admins) notify(a.email, 'Plată primită', text);
  }

  function startSession(res: Response, userId: string, remember: boolean): void {
    const token = newToken();
    const ttl = remember ? SESSION_REMEMBER : SESSION_SHORT;
    db.prepare('INSERT INTO sessions (tokenHash, userId, expiresAt) VALUES (?, ?, ?)').run(sha256(token), userId, Date.now() + ttl);
    // Fără maxAge, cookie-ul dispare la închiderea browserului
    res.cookie(COOKIE, token, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', ...(remember ? { maxAge: ttl } : {}) });
  }

  // ==========================================
  // PENTRU FIECARE CERERE
  // ==========================================
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');

    // Cererile fără cont, fără avans și neconfirmate, își pierd zilele după o oră; se face aici, înainte de orice citire
    db.prepare(`UPDATE reservations SET status = 'Anulat' WHERE status = 'În Așteptare' AND amountPaid = 0 AND holdUntil < ?`)
      .run(new Date().toISOString());

    // Cookie-ul e SameSite=Strict; în plus, refuzăm cererile care modifică date venite de pe alt site
    const origin = req.get('origin');
    if (origin && req.method !== 'GET' && req.method !== 'HEAD') {
      let sameSite = origin === appOrigin;
      try { sameSite ||= new URL(origin).host === req.get('host'); } catch { /* Origin invalid */ }
      if (!sameSite) return fail(res, 403, 'Cerere refuzată.');
    }
    next();
  });

  /**
   * Webhook-ul Stripe: singurul loc unde o rezervare devine plătită prin Stripe. Primește corpul brut (semnătura se
   * calculează pe octeții exacți), nu are nevoie de sesiune și nu trimite Origin, deci stă înaintea parserului JSON.
   */
  api.post('/stripe/webhook', express.raw({ type: () => true, limit: '100kb' }), (req, res) => {
    if (!stripe) return fail(res, 404, 'Ruta nu există.');
    const raw: unknown = req.body;
    if (!Buffer.isBuffer(raw) || !verifyStripeSignature(raw, req.get('stripe-signature'), stripe.webhookSecret)) {
      return fail(res, 400, 'Semnătură invalidă.');
    }

    let event: { type?: unknown; data?: { object?: StripeSession } };
    try { event = JSON.parse(raw.toString('utf8')); } catch { return fail(res, 400, 'Cererea nu a putut fi citită.'); }

    // `async_payment_succeeded`: metodele cu confirmare întârziată (ex. transfer) plătesc după `completed`
    const paidEvent = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded';
    const session = event.data?.object;
    if (paidEvent && session?.payment_status === 'paid') recordStripePayment(session);

    res.json({ received: true });
  });

  api.use(express.json({ limit: '10kb' }));

  // Sesiunea și rolul se citesc din bază la fiecare cerere, nu din ce trimite browserul
  api.use((req, res, next) => {
    const token = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (token) {
      const tokenHash = sha256(token);
      res.locals['user'] = db.prepare(
        `SELECT u.id, u.email, u.firstName, u.lastName, u.role FROM sessions s JOIN users u ON u.id = s.userId
         WHERE s.tokenHash = ? AND s.expiresAt > ?`,
      ).get(tokenHash, Date.now());
      res.locals['tokenHash'] = tokenHash;
    }
    next();
  });

  const currentUser = (res: Response) => res.locals['user'] as SessionUser;

  const requireUser = (req: Request, res: Response, next: NextFunction) =>
    res.locals['user'] ? next() : fail(res, 401, 'Autentifică-te ca să continui.');

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!res.locals['user']) return fail(res, 401, 'Autentifică-te ca să continui.');
    if (currentUser(res).role !== 'admin') return fail(res, 403, 'Nu ai acces la această secțiune.');
    next();
  };

  const body = (req: Request): Record<string, unknown> =>
    req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

  // ==========================================
  // CONT
  // ==========================================
  api.post('/auth/register', rateLimit(5, 60 * 60_000), async (req, res) => {
    const b = body(req);
    const firstName = text(b['firstName'], 60);
    const lastName = text(b['lastName'], 60);
    const mail = email(b['email']);
    const password = b['password'];

    if (!firstName || !lastName || !mail) return fail(res, 400, 'Completează corect numele și adresa de email.');
    if (typeof password !== 'string' || !isStrongPassword(password)) return fail(res, 400, PASSWORD_RULE);

    const passwordHash = await hashPassword(password);
    if (userByEmail(mail)) return fail(res, 409, 'Acest email este deja asociat unui cont.');

    const user = { id: randomUUID(), email: mail, firstName };
    db.prepare(
      `INSERT INTO users (id, email, firstName, lastName, passwordHash, role, createdAt)
       VALUES (?, ?, ?, ?, ?, 'client', ?)`,
    ).run(user.id, mail, firstName, lastName, passwordHash, new Date().toISOString());

    await sendVerification(user);
    res.status(201).json({ message: localize(req, `Cont creat. Ți-am trimis pe ${mail} un link de confirmare.`) });
  });

  api.post('/auth/verify-email', rateLimit(20, 60 * 60_000), (req, res) => {
    const userId = consumeEmailToken(body(req)['token'], 'verify');
    if (!userId) return fail(res, 400, 'Linkul de confirmare a expirat sau a fost deja folosit.');

    db.prepare('UPDATE users SET emailVerifiedAt = COALESCE(emailVerifiedAt, ?) WHERE id = ?').run(new Date().toISOString(), userId);
    res.json({ message: localize(req, 'Adresa de email a fost confirmată. Te poți autentifica.') });
  });

  api.post('/auth/login', rateLimit(10, 15 * 60_000), async (req, res) => {
    const b = body(req);
    const mail = email(b['email']);
    const password = typeof b['password'] === 'string' ? b['password'].slice(0, 128) : '';
    const user = mail ? userByEmail(mail) : undefined;

    const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    if (!user || !valid) return fail(res, 401, 'Email sau parolă incorectă.');

    if (!user.emailVerifiedAt) {
      await sendVerification(user);
      return fail(res, 403, 'Confirmă mai întâi adresa de email. Ți-am retrimis linkul de confirmare.');
    }

    db.prepare('DELETE FROM sessions WHERE expiresAt < ?').run(Date.now());
    startSession(res, user.id, b['remember'] === true);
    res.json({
      user: publicUser(user),
      message: localize(req, user.role === 'admin' ? 'Autentificare reușită.' : `Bine ai venit, ${user.firstName}!`),
    });
  });

  api.post('/auth/logout', (req, res) => {
    if (res.locals['tokenHash']) db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(res.locals['tokenHash']);
    res.clearCookie(COOKIE, { httpOnly: true, secure: true, sameSite: 'strict', path: '/' });
    res.status(204).end();
  });

  api.get('/auth/me', requireUser, (req, res) => {
    res.json(publicUser(currentUser(res)));
  });

  api.patch('/auth/me', requireUser, rateLimit(20, 15 * 60_000), async (req, res) => {
    const b = body(req);
    const user = currentUser(res);
    const firstName = text(b['firstName'], 60);
    const lastName = text(b['lastName'], 60);
    const password = typeof b['password'] === 'string' ? b['password'].trim() : '';

    if (!firstName || !lastName) return fail(res, 400, 'Completează prenumele și numele.');
    if (password && !isStrongPassword(password)) return fail(res, 400, PASSWORD_RULE);

    // O sesiune lăsată deschisă nu ajunge să schimbe parola fără parola curentă
    if (password) {
      const current = typeof b['currentPassword'] === 'string' ? b['currentPassword'] : '';
      const row = db.prepare('SELECT passwordHash FROM users WHERE id = ?').get(user.id) as { passwordHash: string };
      if (!current || !(await verifyPassword(current, row.passwordHash))) return fail(res, 403, 'Parola curentă nu este corectă.');
    }

    db.prepare('UPDATE users SET firstName = ?, lastName = ? WHERE id = ?').run(firstName, lastName, user.id);

    if (password) {
      db.prepare('UPDATE users SET passwordHash = ? WHERE id = ?').run(await hashPassword(password), user.id);
      // Parola nouă scoate din cont celelalte dispozitive; sesiunea curentă rămâne
      db.prepare('DELETE FROM sessions WHERE userId = ? AND tokenHash != ?').run(user.id, res.locals['tokenHash']);
    }

    res.json(publicUser({ ...user, firstName, lastName }));
  });

  api.post('/auth/forgot-password', rateLimit(5, 60 * 60_000), (req, res) => {
    const mail = email(body(req)['email']);
    const user = mail ? userByEmail(mail) : undefined;

    if (user) {
      const token = issueEmailToken(user.id, 'reset', RESET_TTL);
      // Nu așteptăm trimiterea: răspunsul vine la fel de repede și pentru adresele fără cont
      notify(
        user.email,
        'Resetarea parolei',
        `Bună, ${user.firstName}!\n\nAlege o parolă nouă deschizând linkul de mai jos (valabil 60 de minute):\n` +
          `${appOrigin}/forgot-password?token=${token}\n\nDacă nu tu ai cerut resetarea, ignoră acest mesaj; parola rămâne aceeași.`,
      );
    }

    res.json({ message: localize(req, 'Dacă adresa are un cont, ți-am trimis un link de resetare. Linkul e valabil 60 de minute.') });
  });

  api.post('/auth/reset-password', rateLimit(10, 60 * 60_000), async (req, res) => {
    const b = body(req);
    const password = b['password'];
    if (typeof password !== 'string' || !isStrongPassword(password)) return fail(res, 400, PASSWORD_RULE);

    const passwordHash = await hashPassword(password);
    const userId = consumeEmailToken(b['token'], 'reset');
    if (!userId) return fail(res, 400, 'Linkul de resetare a expirat sau a fost deja folosit. Cere unul nou.');

    // Linkul a ajuns în căsuța de email, deci adresa e confirmată
    db.prepare('UPDATE users SET passwordHash = ?, emailVerifiedAt = COALESCE(emailVerifiedAt, ?) WHERE id = ?')
      .run(passwordHash, new Date().toISOString(), userId);
    db.prepare('DELETE FROM sessions WHERE userId = ?').run(userId);
    res.json({ message: localize(req, 'Parola a fost schimbată. Te poți autentifica.') });
  });

  // ==========================================
  // DISPONIBILITATE (publică, fără date despre clienți)
  // ==========================================
  api.get('/availability', (req, res) => {
    const now = today();
    res.json(
      db.prepare(
        `SELECT cabinType, checkIn, checkOut FROM reservations WHERE status != 'Anulat' AND checkOut >= ?
         UNION ALL SELECT cabinType, checkIn, checkOut FROM externalBlocks WHERE checkOut >= ?`,
      ).all(now, now),
    );
  });

  /**
   * Calendarul unei cabane pentru Airbnb, Booking.com etc. Linkul e secret (cheia se deduce din ICAL_SECRET), iar fișierul
   * are doar zile ocupate. Zilele luate din alte platforme nu se retrimit: fiecare platformă și-ar primi propriile rezervări înapoi.
   */
  api.get('/ical/:file', rateLimit(120, 15 * 60_000), (req, res) => {
    const slug = (req.params['file'] as string).replace(/\.ics$/, '');
    const cabin = CABINS.find(c => c.slug === slug);
    if (!cabin || !validFeedKey(ical?.secret, slug, req.query['key'])) return fail(res, 404, 'Ruta nu există.');

    const stays = db.prepare(
      `SELECT id, checkIn, checkOut FROM reservations WHERE cabinType = ? AND status != 'Anulat' AND checkOut >= ? ORDER BY checkIn`,
    ).all(cabin.name, today()) as { id: string; checkIn: string; checkOut: string }[];
    res.type('text/calendar; charset=utf-8').send(buildFeed(cabin.name, stays));
  });

  // ==========================================
  // REZERVĂRILE CLIENTULUI (doar ale contului din sesiune)
  // ==========================================
  api.get('/reservations', requireUser, (req, res) => {
    // Cererile fără cont nu intră în cont: oricine poate scrie orice adresă în formularul de oaspete
    res.json(db.prepare(`SELECT ${ROW} FROM reservations WHERE clientEmail = ? AND accessTokenHash IS NULL ORDER BY checkIn`).all(currentUser(res).email));
  });

  /**
   * O cerere nouă, de la un cont sau de la un oaspete fără cont: perioada și oaspeții verificați, prima cabană liberă,
   * prețul calculat aici. Întoarce rândul creat sau [cod, mesaj].
   */
  function createRequest(b: Record<string, unknown>, who: { name: string; email: string }, accessTokenHash: string | null): ReservationRow | [number, string] {
    // Cabanele sunt la fel: oaspetele alege doar perioada, așa că unitatea trimisă de browser nu contează
    const picked = readStay({ ...b, cabinType: CABINS[0].name }, { minNights: MIN_NIGHTS, allowPast: false });
    if (typeof picked === 'string') return [400, picked];

    const phone = normalizePhone(b['phone']);
    if (!phone) return [400, 'Introdu un număr de telefon valid, de exemplu 0722 123 456.'];

    // Prima cabană liberă pe tot sejurul. Căutarea și scrierea rulează fără pauză între ele (SQLite sincron),
    // deci două cereri nu pot lua aceeași cabană în aceeași perioadă
    const cabin = CABINS.find(c => !conflictWith({ ...picked, cabinType: c.name }, ''));
    if (!cabin) return [409, 'Toate cabanele sunt ocupate în perioada aleasă.'];

    const id = randomUUID();
    db.prepare(
      `INSERT INTO reservations (id, clientName, clientEmail, phone, cabinType, checkIn, checkOut, guests, price, status, paymentStatus, amountPaid, accessTokenHash, holdUntil, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'În Așteptare', 'Neachitat', 0, ?, ?, ?)`,
    ).run(id, who.name, who.email, phone, cabin.name, picked.checkIn, picked.checkOut,
      picked.guests, picked.nights * picked.pricePerNight, accessTokenHash,
      accessTokenHash ? new Date(Date.now() + HOLD_MS).toISOString() : null, new Date().toISOString());

    const created = reservationById(id) as ReservationRow;
    notifyNewRequest(created);
    return created;
  }

  api.post('/reservations', requireUser, (req, res) => {
    const user = currentUser(res);
    const created = createRequest(body(req), { name: `${user.firstName} ${user.lastName}`, email: user.email }, null);
    if (Array.isArray(created)) return fail(res, ...created);
    res.status(201).json(created);
  });

  /** Clientul își anulează doar cererile neprocesate. Rândul rămâne, ca plățile făcute să nu dispară. */
  function cancelRequest(res: Response, r: ReservationRow | undefined): void {
    if (!r) return fail(res, 404, 'Rezervarea nu există.');
    if (r.status !== 'În Așteptare') return fail(res, 409, 'Rezervările deja procesate nu pot fi anulate din cont.');

    db.prepare(`UPDATE reservations SET status = 'Anulat' WHERE id = ?`).run(r.id);
    res.json(reservationById(r.id));
  }

  api.delete('/reservations/:id', requireUser, (req, res) => {
    cancelRequest(res, ownReservation(req.params['id'] as string, currentUser(res)));
  });

  /** Pagina știe dacă are ce butoane de plată să arate (public: nu conține nimic secret). */
  api.get('/payments/mode', (req, res) => {
    res.json({ mode: stripe ? 'stripe' : simulatePayments ? 'simulated' : 'off' });
  });

  /**
   * Cu Stripe configurat: întoarce adresa paginii de plată; banii se înregistrează abia din webhook-ul semnat, nu din redirect.
   * Fără Stripe, doar în dezvoltare, plata se simulează pe loc (suma și starea le decide tot serverul).
   * În producție, fără Stripe, plata online e oprită: altfel oricine ar putea marca o rezervare drept plătită.
   */
  api.post('/reservations/:id/pay', requireUser, rateLimit(30, 15 * 60_000), (req, res) =>
    startPayment(req, res, ownReservation(req.params['id'] as string, currentUser(res)), '/client?'),
  );

  /** `back`: pagina unde se întoarce omul de pe Stripe, gata de `paid=1` / `paid=0`. */
  async function startPayment(req: Request, res: Response, r: ReservationRow | undefined, back: string): Promise<void> {
    const kind = body(req)['kind'];
    if (kind !== 'deposit' && kind !== 'full') return fail(res, 400, 'Tip de plată necunoscut.');
    if (!r) return fail(res, 404, 'Rezervarea nu există.');
    if (r.status === 'Anulat') return fail(res, 409, 'Rezervarea este anulată.');

    const remaining = r.price - r.amountPaid;
    if (remaining <= 0) return fail(res, 409, 'Rezervarea este deja achitată integral.');
    if (kind === 'deposit' && r.amountPaid > 0) return fail(res, 409, 'Avansul a fost deja achitat.');

    const amount = kind === 'deposit' ? Math.min(Math.round(r.price * DEPOSIT_RATE), remaining) : remaining;

    if (stripe) {
      // Cine a pornit plata nu-și pierde zilele cât timp pagina Stripe e deschisă; sesiunea expiră înainte de sfârșitul acestui interval
      if (r.holdUntil) {
        db.prepare('UPDATE reservations SET holdUntil = ? WHERE id = ? AND holdUntil < ?')
          .run(new Date(Date.now() + PAYING_HOLD_MS).toISOString(), r.id, new Date(Date.now() + PAYING_HOLD_MS).toISOString());
      }
      try {
        const checkoutUrl = await createCheckoutSession(stripe, {
          reservationId: r.id,
          kind,
          amount,
          productName: `${kind === 'deposit' ? 'Avans' : 'Plată'}: ${stayLine(r)}`,
          customerEmail: r.clientEmail,
          successUrl: `${appOrigin}${back}paid=1`,
          cancelUrl: `${appOrigin}${back}paid=0`,
          locale: wantsEnglish(req) ? 'en' : 'ro',
          ...(r.holdUntil ? { expiresInMinutes: 31 } : {}),
        });
        res.json({ checkoutUrl });
      } catch (err) {
        console.error('[stripe] Sesiunea de plată nu a putut fi creată:', err);
        fail(res, 502, 'Nu am putut porni plata. Încearcă din nou în câteva minute.');
      }
      return;
    }

    if (!simulatePayments) {
      return fail(res, 503, 'Plata online nu este disponibilă momentan. Poți plăti la sosire sau ne poți contacta.');
    }

    const paid = r.amountPaid + amount;
    const reference = `${kind === 'deposit' ? 'AV' : 'PL'}-${randomBytes(5).toString('hex').toUpperCase()}`;

    db.prepare('UPDATE reservations SET amountPaid = ?, paymentStatus = ?, paidAt = ?, paymentRef = ? WHERE id = ?')
      .run(paid, paymentStatusFor(r.price, paid), new Date().toISOString(), reference, r.id);

    res.json({
      reservation: reservationById(r.id),
      reference,
      message: localize(req, kind === 'deposit' ? `Avans de ${amount} lei înregistrat.` : `Plată integrală de ${amount} lei înregistrată.`),
    });
  }

  // ==========================================
  // REZERVARE FĂRĂ CONT (linkul din email e cheia)
  // ==========================================
  /**
   * Oricine poate cere o rezervare cu nume, email și telefon. Cererea blochează zilele până o confirmă sau o anulează
   * adminul, așa că limita pe IP e strânsă. Tokenul se întoarce o singură dată (și pleacă pe email); în bază rămâne hash-ul.
   */
  api.post('/bookings', rateLimit(10, 60 * 60_000), (req, res) => {
    const b = body(req);
    const name = text(b['name'], 120);
    const mail = email(b['email']);
    if (!name || !mail) return fail(res, 400, 'Completează corect numele și adresa de email.');
    // Câte emailuri primește o adresă străină dacă cineva o scrie în formular, oricâte IP-uri ar folosi
    const today = db.prepare('SELECT clientEmail FROM reservations WHERE accessTokenHash IS NOT NULL AND createdAt > ?')
      .all(new Date(Date.now() - DAY).toISOString()) as { clientEmail: string }[];
    if (today.filter(r => mailbox(r.clientEmail) === mailbox(mail)).length >= 3) return fail(res, 429, 'De pe această adresă s-au trimis deja trei cereri azi. Le găsești la linkurile din email sau ne poți contacta.');

    const token = newToken();
    const created = createRequest(b, { name, email: mail }, sha256(token));
    if (Array.isArray(created)) return fail(res, ...created);

    sendBookingLink(created, token);
    res.status(201).json({ reservation: created, token });
  });

  // Tokenul are 256 de biți; limita doar ține departe roboții care ar încerca la nesfârșit
  const tokenParam = (req: Request) => req.params['token'] as string;

  api.get('/bookings/:token', rateLimit(120, 15 * 60_000), (req, res) => {
    const r = bookingByToken(tokenParam(req));
    if (!r) return fail(res, 404, 'Rezervarea nu există.');
    res.json(r);
  });

  api.delete('/bookings/:token', rateLimit(30, 15 * 60_000), (req, res) => {
    cancelRequest(res, bookingByToken(tokenParam(req)));
  });

  api.post('/bookings/:token/pay', rateLimit(30, 15 * 60_000), (req, res) =>
    startPayment(req, res, bookingByToken(tokenParam(req)), `/rezervare/${encodeURIComponent(tokenParam(req))}?`),
  );

  /** Înregistrează o plată confirmată de Stripe; aceeași sesiune se numără o singură dată. */
  function recordStripePayment(session: StripeSession): void {
    const id = typeof session.id === 'string' && session.id.length <= 255 ? session.id : null;
    const reservationId = session.metadata?.reservationId;
    const total = session.amount_total;
    const r = typeof reservationId === 'string' ? reservationById(reservationId) : undefined;

    if (!id || !r || session.currency !== 'ron' || typeof total !== 'number' || !Number.isInteger(total) || total <= 0 || total % 100) {
      console.error('[stripe] Plată ignorată: sesiune neașteptată', id, reservationId);
      return;
    }

    const amount = total / 100;
    const now = new Date().toISOString();
    let recorded: ReservationRow;
    if (r.status === 'Anulat') console.warn(`[stripe] Rezervarea ${r.id} e anulată, dar a primit ${amount} lei: de returnat din Stripe.`);

    db.exec('BEGIN');
    try {
      const { changes } = db.prepare('INSERT OR IGNORE INTO payments (sessionId, reservationId, amount, createdAt) VALUES (?, ?, ?, ?)')
        .run(id, r.id, amount, now);
      if (!changes) { db.exec('ROLLBACK'); return; }

      const paid = Math.min(r.price, r.amountPaid + amount);
      if (r.amountPaid + amount > r.price) console.warn(`[stripe] Rezervarea ${r.id} a primit ${r.amountPaid + amount - r.price} lei peste total: de returnat din Stripe.`);
      const reference = `${session.metadata?.kind === 'deposit' ? 'AV' : 'PL'}-${sha256(id).slice(0, 10).toUpperCase()}`;
      db.prepare('UPDATE reservations SET amountPaid = ?, paymentStatus = ?, paidAt = ?, paymentRef = ? WHERE id = ?')
        .run(paid, paymentStatusFor(r.price, paid), now, reference, r.id);
      db.exec('COMMIT');
      recorded = reservationById(r.id) as ReservationRow;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err; // Stripe retrimite webhook-ul
    }

    notifyPaid(recorded, amount);
  }

  // ==========================================
  // ADMINISTRARE (doar rolul admin, verificat aici)
  // ==========================================
  const admin = express.Router();
  admin.use(requireAdmin);

  /** Câmpurile pe care le poate seta adminul; restul (plăți, id, email) nu se iau din cerere. */
  function readAdminReservation(b: Record<string, unknown>) {
    const stay = readStay(b, { minNights: 1, allowPast: true });
    if (typeof stay === 'string') return stay;
    const clientName = text(b['clientName'], 120);
    const price = int(b['price'], 0, 10_000_000);
    const status = b['status'];
    if (!clientName) return 'Completează numele clientului.';
    if (price === null) return 'Prețul trebuie să fie un număr întreg de lei.';
    if (typeof status !== 'string' || !STATUSES.includes(status)) return 'Starea rezervării nu e validă.';

    // Telefonul e opțional pentru admin (o rezervare luată pe loc poate să nu aibă unul)
    const rawPhone = b['phone'];
    const hasPhone = rawPhone != null && rawPhone !== '';
    const phone = hasPhone ? normalizePhone(rawPhone) : null;
    if (hasPhone && !phone) return 'Numărul de telefon nu e valid.';

    return { ...stay, clientName, price, status, phone };
  }

  const overlapMessage = (c: { who: string; checkIn: string; checkOut: string }) =>
    `Suprapunere cu ${c.who} (${c.checkIn} → ${c.checkOut}).`;

  /** Linkurile de export pe care administratorul le lipește în platforme și starea ultimei citiri a calendarelor lor. */
  admin.get('/ical', (req, res) => {
    const secret = ical?.secret;
    res.json({
      enabled: !!secret,
      feeds: secret ? CABINS.map(c => ({ cabinType: c.name, url: `${appOrigin}/api/ical/${c.slug}.ics?key=${feedKey(secret, c.slug)}` })) : [],
      imports: icalSync.status(),
    });
  });

  admin.get('/reservations', (req, res) => {
    res.json(db.prepare(`SELECT ${ROW} FROM reservations ORDER BY checkIn`).all());
  });

  admin.post('/reservations', (req, res) => {
    const r = readAdminReservation(body(req));
    if (typeof r === 'string') return fail(res, 400, r);

    const conflict = r.status !== 'Anulat' && conflictWith(r, '');
    if (conflict) return fail(res, 409, overlapMessage(conflict));

    const id = randomUUID();
    db.prepare(
      `INSERT INTO reservations (id, clientName, phone, cabinType, checkIn, checkOut, guests, price, status, paymentStatus, amountPaid, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Neachitat', 0, ?)`,
    ).run(id, r.clientName, r.phone, r.cabinType, r.checkIn, r.checkOut, r.guests, r.price, r.status, new Date().toISOString());

    res.status(201).json(reservationById(id));
  });

  admin.put('/reservations/:id', (req, res) => {
    const existing = reservationById(req.params['id'] as string);
    if (!existing) return fail(res, 404, 'Rezervarea nu există.');

    const r = readAdminReservation(body(req));
    if (typeof r === 'string') return fail(res, 400, r);

    const conflict = r.status !== 'Anulat' && conflictWith(r, existing.id);
    if (conflict) return fail(res, 409, overlapMessage(conflict));

    db.prepare(
      `UPDATE reservations SET clientName = ?, phone = ?, cabinType = ?, checkIn = ?, checkOut = ?, guests = ?, price = ?, status = ?, paymentStatus = ?
       WHERE id = ?`,
    ).run(r.clientName, r.phone, r.cabinType, r.checkIn, r.checkOut, r.guests, r.price, r.status,
      paymentStatusFor(r.price, existing.amountPaid), existing.id);

    const updated = reservationById(existing.id) as ReservationRow;
    if (updated.status !== existing.status) notifyStatus(updated);
    res.json(updated);
  });

  admin.delete('/reservations/:id', (req, res) => {
    const { changes } = db.prepare('DELETE FROM reservations WHERE id = ?').run(req.params['id'] as string);
    if (!changes) return fail(res, 404, 'Rezervarea nu există.');
    res.status(204).end();
  });

  api.use('/admin', admin);

  // Rutele /api necunoscute nu ajung la randarea Angular
  api.use((req, res) => fail(res, 404, 'Ruta nu există.'));

  // Niciun stack trace în răspuns; detaliile rămân în jurnalul serverului
  api.use((err: { type?: string; status?: number }, req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      return fail(res, err.status ?? 400, 'Cererea nu a putut fi citită.');
    }
    console.error(err);
    fail(res, 500, 'A apărut o eroare pe server. Încearcă din nou.');
  });

  return Object.assign(api, { icalSync });
}

/**
 * Creează contul de administrator din ADMIN_EMAIL și ADMIN_PASSWORD, doar dacă nu există deja.
 * Nu suprascrie niciodată parola schimbată ulterior din panou.
 */
export async function ensureAdmin(db: DatabaseSync, adminEmail: string, password: string): Promise<boolean> {
  const mail = email(adminEmail);
  if (!mail) throw new Error('ADMIN_EMAIL nu e o adresă validă.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(mail)) return false;
  if (!isStrongPassword(password)) throw new Error(`ADMIN_PASSWORD nu respectă regula: ${PASSWORD_RULE}`);

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, email, firstName, lastName, passwordHash, role, emailVerifiedAt, createdAt)
     VALUES (?, ?, 'Administrator', 'Platformă', ?, 'admin', ?, ?)`,
  ).run(randomUUID(), mail, await hashPassword(password), now, now);
  return true;
}
