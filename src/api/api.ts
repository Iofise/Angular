import express, { type NextFunction, type Request, type Response } from 'express';
import { argon2, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

import { CABIN_BY_NAME, DEPOSIT_RATE, MIN_NIGHTS } from '../app/data/cabins';
import { isStrongPassword, PASSWORD_RULE } from '../app/validators/password';
import { normalizePhone } from '../app/validators/phone';
import type { SendMail } from './mail';

/**
 * API-ul site-ului, montat de src/server.ts sub /api.
 * Tot ce ține de cont, rol și rezervări se decide aici; browserul doar afișează.
 */
export interface ApiOptions {
  db: DatabaseSync;
  sendMail: SendMail;
  /** Adresa publică a site-ului, pentru linkurile din emailuri. Niciodată din antetul Host (ar permite linkuri otrăvite). */
  appUrl: string;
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

const fail = (res: Response, status: number, message: string): void => {
  res.status(status).json({ message });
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

export function createApi({ db, sendMail, appUrl }: ApiOptions) {
  const api = express.Router();
  const appOrigin = new URL(appUrl).origin;
  // Comparăm și parolele conturilor inexistente, ca timpul de răspuns să nu arate ce emailuri au cont
  const dummyHash = hashPassword(newToken());

  const publicUser = (u: SessionUser) => ({ email: u.email, firstName: u.firstName, lastName: u.lastName, role: u.role });
  const userByEmail = (mail: string) => db.prepare('SELECT * FROM users WHERE email = ?').get(mail) as UserRow | undefined;
  const reservationById = (id: string) => db.prepare('SELECT * FROM reservations WHERE id = ?').get(id) as ReservationRow | undefined;
  const ownReservation = (id: string, user: SessionUser) =>
    db.prepare('SELECT * FROM reservations WHERE id = ? AND clientEmail = ?').get(id, user.email) as ReservationRow | undefined;

  const conflictWith = (stay: Stay, ignoreId: string) =>
    db.prepare(
      `SELECT clientName, checkIn, checkOut FROM reservations
       WHERE cabinType = ? AND status != 'Anulat' AND id != ? AND checkIn < ? AND checkOut > ? LIMIT 1`,
    ).get(stay.cabinType, ignoreId, stay.checkOut, stay.checkIn) as { clientName: string; checkIn: string; checkOut: string } | undefined;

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
      `Bună, ${user.firstName}!\n\nConfirmă contul BookingCabins deschizând linkul de mai jos (valabil 24 de ore):\n` +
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

  /** Clientul află când rezervarea lui devine „Confirmat" sau „Anulat"; la celelalte stări nu primește nimic. */
  function notifyStatus(r: ReservationRow): void {
    if (!r.clientEmail || (r.status !== 'Confirmat' && r.status !== 'Anulat')) return;

    const confirmed = r.status === 'Confirmat';
    const lines = confirmed
      ? [
          'Rezervarea ta a fost confirmată.', '',
          stayLine(r),
          `Total: ${r.price} lei, achitat: ${r.amountPaid} lei, rest de plată: ${Math.max(0, r.price - r.amountPaid)} lei.`, '',
          'Check-in de la 15:00, check-out până la 11:00.',
        ]
      : [
          'Rezervarea ta a fost anulată.', '',
          stayLine(r), '',
          'Pentru întrebări despre rezervare sau despre sumele deja achitate, contactează-ne.',
        ];

    notify(
      r.clientEmail,
      confirmed ? 'Rezervarea ta este confirmată' : 'Rezervarea ta a fost anulată',
      [`Bună, ${r.clientName}!`, '', ...lines, '', `Rezervările tale: ${appOrigin}/client`].join('\n'),
    );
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

    // Cookie-ul e SameSite=Strict; în plus, refuzăm cererile care modifică date venite de pe alt site
    const origin = req.get('origin');
    if (origin && req.method !== 'GET' && req.method !== 'HEAD') {
      let sameSite = origin === appOrigin;
      try { sameSite ||= new URL(origin).host === req.get('host'); } catch { /* Origin invalid */ }
      if (!sameSite) return fail(res, 403, 'Cerere refuzată.');
    }
    next();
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
    res.status(201).json({ message: `Cont creat. Ți-am trimis pe ${mail} un link de confirmare.` });
  });

  api.post('/auth/verify-email', rateLimit(20, 60 * 60_000), (req, res) => {
    const userId = consumeEmailToken(body(req)['token'], 'verify');
    if (!userId) return fail(res, 400, 'Linkul de confirmare a expirat sau a fost deja folosit.');

    db.prepare('UPDATE users SET emailVerifiedAt = COALESCE(emailVerifiedAt, ?) WHERE id = ?').run(new Date().toISOString(), userId);
    res.json({ message: 'Adresa de email a fost confirmată. Te poți autentifica.' });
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
      message: user.role === 'admin' ? 'Autentificare reușită.' : `Bine ai venit, ${user.firstName}!`,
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

  api.patch('/auth/me', requireUser, async (req, res) => {
    const b = body(req);
    const user = currentUser(res);
    const firstName = text(b['firstName'], 60);
    const lastName = text(b['lastName'], 60);
    const password = typeof b['password'] === 'string' ? b['password'].trim() : '';

    if (!firstName || !lastName) return fail(res, 400, 'Completează prenumele și numele.');
    if (password && !isStrongPassword(password)) return fail(res, 400, PASSWORD_RULE);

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

    res.json({ message: 'Dacă adresa are un cont, ți-am trimis un link de resetare. Linkul e valabil 60 de minute.' });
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
    res.json({ message: 'Parola a fost schimbată. Te poți autentifica.' });
  });

  // ==========================================
  // DISPONIBILITATE (publică, fără date despre clienți)
  // ==========================================
  api.get('/availability', (req, res) => {
    res.json(
      db.prepare(`SELECT cabinType, checkIn, checkOut FROM reservations WHERE status != 'Anulat' AND checkOut >= ?`).all(today()),
    );
  });

  // ==========================================
  // REZERVĂRILE CLIENTULUI (doar ale contului din sesiune)
  // ==========================================
  api.get('/reservations', requireUser, (req, res) => {
    res.json(db.prepare('SELECT * FROM reservations WHERE clientEmail = ? ORDER BY checkIn').all(currentUser(res).email));
  });

  api.post('/reservations', requireUser, (req, res) => {
    const user = currentUser(res);
    const b = body(req);
    const stay = readStay(b, { minNights: MIN_NIGHTS, allowPast: false });
    if (typeof stay === 'string') return fail(res, 400, stay);

    const phone = normalizePhone(b['phone']);
    if (!phone) return fail(res, 400, 'Introdu un număr de telefon valid, de exemplu 0722 123 456.');

    // Verificarea și scrierea rulează fără pauză între ele (SQLite sincron), deci două cereri nu pot lua aceeași perioadă
    if (conflictWith(stay, '')) return fail(res, 409, `${stay.cabinType} tocmai a fost ocupată în perioada aleasă.`);

    const id = randomUUID();
    db.prepare(
      `INSERT INTO reservations (id, clientName, clientEmail, phone, cabinType, checkIn, checkOut, guests, price, status, paymentStatus, amountPaid, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'În Așteptare', 'Neachitat', 0, ?)`,
    ).run(id, `${user.firstName} ${user.lastName}`, user.email, phone, stay.cabinType, stay.checkIn, stay.checkOut,
      stay.guests, stay.nights * stay.pricePerNight, new Date().toISOString());

    const created = reservationById(id) as ReservationRow;
    notifyNewRequest(created);
    res.status(201).json(created);
  });

  /** Clientul își anulează doar cererile neprocesate. Rândul rămâne, ca plățile făcute să nu dispară. */
  api.delete('/reservations/:id', requireUser, (req, res) => {
    const r = ownReservation(req.params['id'] as string, currentUser(res));
    if (!r) return fail(res, 404, 'Rezervarea nu există.');
    if (r.status !== 'În Așteptare') return fail(res, 409, 'Rezervările deja procesate nu pot fi anulate din cont.');

    db.prepare(`UPDATE reservations SET status = 'Anulat' WHERE id = ?`).run(r.id);
    res.json(reservationById(r.id));
  });

  /**
   * shortcut: plata e încă simulată (nu se încasează bani), dar suma și starea le decide serverul;
   * când conectezi Stripe Checkout, rezervarea se marchează plătită doar din webhook-ul semnat (vezi payment.service.ts).
   */
  api.post('/reservations/:id/pay', requireUser, (req, res) => {
    const kind = body(req)['kind'];
    if (kind !== 'deposit' && kind !== 'full') return fail(res, 400, 'Tip de plată necunoscut.');

    const r = ownReservation(req.params['id'] as string, currentUser(res));
    if (!r) return fail(res, 404, 'Rezervarea nu există.');
    if (r.status === 'Anulat') return fail(res, 409, 'Rezervarea este anulată.');

    const remaining = r.price - r.amountPaid;
    if (remaining <= 0) return fail(res, 409, 'Rezervarea este deja achitată integral.');
    if (kind === 'deposit' && r.amountPaid > 0) return fail(res, 409, 'Avansul a fost deja achitat.');

    const amount = kind === 'deposit' ? Math.min(Math.round(r.price * DEPOSIT_RATE), remaining) : remaining;
    const paid = r.amountPaid + amount;
    const reference = `${kind === 'deposit' ? 'AV' : 'PL'}-${randomBytes(5).toString('hex').toUpperCase()}`;

    db.prepare('UPDATE reservations SET amountPaid = ?, paymentStatus = ?, paidAt = ?, paymentRef = ? WHERE id = ?')
      .run(paid, paymentStatusFor(r.price, paid), new Date().toISOString(), reference, r.id);

    res.json({
      reservation: reservationById(r.id),
      reference,
      message: kind === 'deposit' ? `Avans de ${amount} lei înregistrat.` : `Plată integrală de ${amount} lei înregistrată.`,
    });
  });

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

  const overlapMessage = (c: { clientName: string; checkIn: string; checkOut: string }) =>
    `Suprapunere cu rezervarea lui ${c.clientName} (${c.checkIn} → ${c.checkOut}).`;

  admin.get('/reservations', (req, res) => {
    res.json(db.prepare('SELECT * FROM reservations ORDER BY checkIn').all());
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

  return api;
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
