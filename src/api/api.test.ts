/**
 * Testele rutelor sensibile. Rulează cu `npm run test:api` (bază SQLite în memorie, emailuri capturate).
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { after, before, describe, mock, test } from 'node:test';
import express from 'express';

import { type ApiOptions, createApi, ensureAdmin, mailbox } from './api';
import { openDb } from './db';
import { buildFeed, parseIcal } from './ical';
import { createMailer } from './mail';

const PASSWORD = 'Munte#2026';
const ADMIN = { email: 'admin@bookingcabins.test', password: 'Admin#2026x' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface Mail { to: string; subject: string; text: string }

function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function startServer(extra: Partial<ApiOptions> = {}) {
  const db = openDb(':memory:');
  const mails: Mail[] = [];
  await ensureAdmin(db, ADMIN.email, ADMIN.password);

  const app = express();
  const router = createApi({
    db,
    appUrl: 'http://localhost:4200',
    sendMail: async (to, subject, text) => { mails.push({ to, subject, text }); },
    simulatePayments: true,
    ...extra,
  });
  app.use('/api', router);
  const server = app.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  async function call(method: string, path: string, opts: { body?: unknown; cookie?: string; headers?: Record<string, string>; raw?: string } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(opts.cookie ? { cookie: opts.cookie } : {}), ...opts.headers },
      body: method === 'GET' ? undefined : opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    });
    const text = await res.text();
    return { status: res.status, text, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null, setCookie: res.headers.getSetCookie() };
  }

  const linkToken = (mail: Mail | undefined, param: string): string => {
    assert.ok(mail, 'emailul nu a fost trimis');
    return new URL(/https?:\/\/\S+/.exec(mail.text)![0]).searchParams.get(param)!;
  };

  async function login(email: string, password: string): Promise<string> {
    const res = await call('POST', '/auth/login', { body: { email, password, remember: true } });
    assert.equal(res.status, 200, res.text);
    return res.setCookie[0].split(';')[0];
  }

  async function signUp(firstName: string, email: string): Promise<string> {
    const res = await call('POST', '/auth/register', { body: { firstName, lastName: 'Test', email, password: PASSWORD } });
    assert.equal(res.status, 201, res.text);
    const token = linkToken(mails.filter(m => m.to === email).at(-1), 'verify');
    assert.equal((await call('POST', '/auth/verify-email', { body: { token } })).status, 200);
    return login(email, PASSWORD);
  }

  const book = (cookie: string, from = 10, nights = 2, extra: Record<string, unknown> = {}) =>
    call('POST', '/reservations', {
      cookie,
      body: { checkIn: daysFromNow(from), checkOut: daysFromNow(from + nights), guests: 2, phone: '0722 123 456', ...extra },
    });

  return { db, mails, call, login, signUp, book, linkToken, icalSync: router.icalSync, close: () => new Promise(resolve => server.close(resolve)) };
}

type Server = Awaited<ReturnType<typeof startServer>>;

describe('fără sesiune', () => {
  let s: Server;
  before(async () => { s = await startServer(); });
  after(() => s.close());

  test('rutele protejate răspund 401', async () => {
    for (const [method, path] of [
      ['GET', '/auth/me'], ['PATCH', '/auth/me'], ['GET', '/reservations'], ['POST', '/reservations'],
      ['DELETE', '/reservations/x'], ['POST', '/reservations/x/pay'],
      ['GET', '/admin/reservations'], ['POST', '/admin/reservations'], ['PUT', '/admin/reservations/x'], ['DELETE', '/admin/reservations/x'],
    ]) {
      assert.equal((await s.call(method, path, { body: {} })).status, 401, `${method} ${path}`);
    }
  });

  test('un cookie inventat nu deschide sesiune', async () => {
    assert.equal((await s.call('GET', '/admin/reservations', { cookie: 'sid=token-master-admin' })).status, 401);
  });

  test('disponibilitatea e publică și nu conține date despre clienți', async () => {
    const admin = await s.login(ADMIN.email, ADMIN.password);
    await s.call('POST', '/admin/reservations', {
      cookie: admin,
      body: { clientName: 'Ion Pop', cabinType: 'Cabana 3', checkIn: daysFromNow(3), checkOut: daysFromNow(5), guests: 2, price: 900, status: 'Confirmat' },
    });
    const res = await s.call('GET', '/availability');
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body[0]).sort(), ['cabinType', 'checkIn', 'checkOut']);
  });
});

describe('rol greșit', () => {
  let s: Server;
  let client: string;
  before(async () => {
    s = await startServer();
    client = await s.signUp('Ana', 'ana@test.ro');
  });
  after(() => s.close());

  test('clientul primește 403 pe toate rutele de admin', async () => {
    for (const [method, path] of [
      ['GET', '/admin/reservations'], ['POST', '/admin/reservations'], ['PUT', '/admin/reservations/x'], ['DELETE', '/admin/reservations/x'],
    ]) {
      assert.equal((await s.call(method, path, { cookie: client, body: {} })).status, 403, `${method} ${path}`);
    }
  });

  test('înregistrarea nu poate cere rolul de admin', async () => {
    const res = await s.call('POST', '/auth/register', {
      body: { firstName: 'Eve', lastName: 'X', email: 'eve@test.ro', password: PASSWORD, role: 'admin' },
    });
    assert.equal(res.status, 201);
    assert.equal(s.db.prepare('SELECT role FROM users WHERE email = ?').get('eve@test.ro')?.['role'], 'client');
  });

  test('adminul are acces', async () => {
    const admin = await s.login(ADMIN.email, ADMIN.password);
    assert.equal((await s.call('GET', '/admin/reservations', { cookie: admin })).status, 200);
    assert.equal((await s.call('GET', '/auth/me', { cookie: admin })).body.role, 'admin');
  });
});

describe('rezervarea altui client', () => {
  let s: Server;
  let ana: string;
  let bob: string;
  let anaReservation: { id: string; price: number; clientEmail: string; status: string };
  before(async () => {
    s = await startServer();
    ana = await s.signUp('Ana', 'ana@test.ro');
    bob = await s.signUp('Bob', 'bob@test.ro');
    const res = await s.book(ana, 10, 2, { price: 1, clientEmail: 'bob@test.ro', status: 'Confirmat', amountPaid: 99999 });
    assert.equal(res.status, 201, res.text);
    anaReservation = res.body;
  });
  after(() => s.close());

  test('serverul ignoră prețul, emailul, starea și plata trimise de browser', () => {
    assert.match(anaReservation.id, UUID);
    assert.equal(anaReservation.price, 2 * 1000);
    assert.equal(anaReservation.clientEmail, 'ana@test.ro');
    assert.equal(anaReservation.status, 'În Așteptare');
    assert.equal((anaReservation as unknown as { amountPaid: number }).amountPaid, 0);
  });

  test('Bob nu vede rezervarea Anei', async () => {
    const res = await s.call('GET', '/reservations', { cookie: bob });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
    assert.equal((await s.call('GET', '/reservations', { cookie: ana })).body.length, 1);
  });

  test('Bob nu poate anula sau plăti rezervarea Anei', async () => {
    assert.equal((await s.call('DELETE', `/reservations/${anaReservation.id}`, { cookie: bob })).status, 404);
    assert.equal((await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: bob, body: { kind: 'full' } })).status, 404);
    const [row] = (await s.call('GET', '/reservations', { cookie: ana })).body;
    assert.equal(row.status, 'În Așteptare');
    assert.equal(row.amountPaid, 0);
  });

  test('trei rezervări în aceleași nopți primesc cabane diferite, a patra e refuzată', async () => {
    const second = await s.book(bob, 11, 2, { cabinType: 'Cabana 1' });
    const third = await s.book(bob, 10, 2);
    assert.deepEqual([anaReservation, second.body, third.body].map(r => (r as { cabinType: string }).cabinType), ['Cabana 1', 'Cabana 2', 'Cabana 3']);
    const fourth = await s.book(bob, 11, 2);
    assert.equal(fourth.status, 409);
    assert.match(fourth.body.message, /Toate cabanele sunt ocupate/);
  });

  test('o cabană liberă doar pe bucăți nu ajunge: oaspetele stă tot sejurul în aceeași cabană', async () => {
    const admin = await s.login(ADMIN.email, ADMIN.password);
    const block = (cabinType: string, from: number, to: number) => s.call('POST', '/admin/reservations', {
      cookie: admin,
      body: { clientName: 'Telefon', cabinType, checkIn: daysFromNow(from), checkOut: daysFromNow(to), guests: 2, price: 1, status: 'Confirmat' },
    });
    assert.equal((await block('Cabana 1', 60, 63)).status, 201);
    assert.equal((await block('Cabana 2', 63, 66)).status, 201);
    assert.equal((await block('Cabana 3', 60, 66)).status, 201);
    // Fiecare noapte are o cabană liberă, dar niciuna nu e liberă de pe 61 până pe 65
    assert.equal((await s.book(bob, 61, 4)).status, 409);
    const fits = await s.book(bob, 63, 2);
    assert.equal(fits.status, 201);
    assert.equal(fits.body.cabinType, 'Cabana 1');
  });

  test('date invalide, sejur prea scurt și prea mulți oaspeți sunt refuzate', async () => {
    assert.equal((await s.book(bob, -5, 2)).status, 400);
    assert.equal((await s.book(bob, 30, 1)).status, 400);
    assert.equal((await s.book(bob, 30, 2, { guests: 7 })).status, 400);
    assert.equal((await s.book(bob, 30, 2, { checkIn: '2026-02-30' })).status, 400);
  });

  test('plata: suma o calculează serverul și nu se poate plăti de două ori', async () => {
    const deposit = await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'deposit', amount: 1 } });
    assert.equal(deposit.status, 200, deposit.text);
    assert.equal(deposit.body.reservation.amountPaid, Math.round(2000 * 0.3));
    assert.equal((await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'deposit' } })).status, 409);

    const full = await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'full' } });
    assert.equal(full.body.reservation.amountPaid, 2000);
    assert.equal(full.body.reservation.paymentStatus, 'Achitat integral');
    assert.equal((await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'full' } })).status, 409);
  });

  test('anularea de către client păstrează rândul și plățile', async () => {
    const own = await s.book(ana, 20, 3);
    const res = await s.call('DELETE', `/reservations/${own.body.id}`, { cookie: ana });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'Anulat');
  });

  test('adminul vede rezervările tuturor și verifică suprapunerile', async () => {
    const admin = await s.login(ADMIN.email, ADMIN.password);
    const all = await s.call('GET', '/admin/reservations', { cookie: admin });
    assert.ok(all.body.some((r: { id: string }) => r.id === anaReservation.id));

    const overlap = await s.call('POST', '/admin/reservations', {
      cookie: admin,
      body: { clientName: 'Walk-in', cabinType: 'Cabana 1', checkIn: daysFromNow(10), checkOut: daysFromNow(12), guests: 2, price: 100, status: 'Confirmat' },
    });
    assert.equal(overlap.status, 409);

    const unknown = await s.call('POST', '/admin/reservations', {
      cookie: admin,
      body: { clientName: 'Walk-in', cabinType: '__proto__', checkIn: daysFromNow(80), checkOut: daysFromNow(82), guests: 2, price: 100, status: 'Confirmat' },
    });
    assert.equal(unknown.status, 400);
  });
});

describe('parole, sesiuni și emailuri', () => {
  let s: Server;
  before(async () => { s = await startServer(); });
  after(() => s.close());

  test('parola se salvează doar ca hash argon2id', async () => {
    await s.call('POST', '/auth/register', { body: { firstName: 'Dan', lastName: 'Test', email: 'dan@test.ro', password: PASSWORD } });
    const row = s.db.prepare('SELECT passwordHash FROM users WHERE email = ?').get('dan@test.ro') as { passwordHash: string };
    assert.match(row.passwordHash, /^\$argon2id\$v=19\$/);
    assert.ok(!row.passwordHash.includes(PASSWORD));
  });

  test('parola slabă e refuzată de server', async () => {
    const res = await s.call('POST', '/auth/register', { body: { firstName: 'X', lastName: 'Y', email: 'slab@test.ro', password: 'parola123' } });
    assert.equal(res.status, 400);
  });

  test('contul neconfirmat nu se poate autentifica; linkul îl confirmă', async () => {
    const before = s.mails.length;
    const res = await s.call('POST', '/auth/login', { body: { email: 'dan@test.ro', password: PASSWORD } });
    assert.equal(res.status, 403);
    assert.equal(res.setCookie.length, 0);
    assert.equal(s.mails.length, before + 1, 'linkul de confirmare se retrimite');

    const token = s.linkToken(s.mails.at(-1), 'verify');
    assert.equal((await s.call('POST', '/auth/verify-email', { body: { token } })).status, 200);
    assert.equal((await s.call('POST', '/auth/verify-email', { body: { token } })).status, 400, 'linkul merge o singură dată');
  });

  test('cookie-ul de sesiune e httpOnly, Secure și SameSite=Strict, iar răspunsul nu conține parola', async () => {
    const res = await s.call('POST', '/auth/login', { body: { email: 'dan@test.ro', password: PASSWORD, remember: false } });
    assert.equal(res.status, 200);
    const cookie = res.setCookie[0];
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /SameSite=Strict/);
    assert.doesNotMatch(cookie, /Max-Age|Expires/, 'fără „ține-mă minte" cookie-ul ține cât sesiunea browserului');
    assert.ok(!res.text.includes('argon2') && !res.text.includes('passwordHash'));
  });

  test('deconectarea invalidează sesiunea pe server', async () => {
    const cookie = await s.login('dan@test.ro', PASSWORD);
    await s.call('POST', '/auth/logout', { cookie });
    assert.equal((await s.call('GET', '/auth/me', { cookie })).status, 401);
  });

  test('resetarea: același răspuns pentru orice adresă, token de unică folosință, sesiunile vechi închise', async () => {
    const oldSession = await s.login('dan@test.ro', PASSWORD);
    const mailsBefore = s.mails.length;

    const unknown = await s.call('POST', '/auth/forgot-password', { body: { email: 'nimeni@test.ro' } });
    const known = await s.call('POST', '/auth/forgot-password', { body: { email: 'dan@test.ro' } });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.text, known.text);
    assert.equal(s.mails.length, mailsBefore + 1, 'email doar pentru contul existent');

    const token = s.linkToken(s.mails.at(-1), 'token');
    const newPassword = 'Brad!2027x';
    assert.equal((await s.call('POST', '/auth/reset-password', { body: { token, password: 'slaba' } })).status, 400);
    assert.equal((await s.call('POST', '/auth/reset-password', { body: { token, password: newPassword } })).status, 200);
    assert.equal((await s.call('POST', '/auth/reset-password', { body: { token, password: newPassword } })).status, 400);

    assert.equal((await s.call('GET', '/auth/me', { cookie: oldSession })).status, 401);
    assert.equal((await s.call('POST', '/auth/login', { body: { email: 'dan@test.ro', password: PASSWORD } })).status, 401);
    await s.login('dan@test.ro', newPassword);
  });

  test('tokenul de resetare expiră', async () => {
    await s.call('POST', '/auth/forgot-password', { body: { email: 'dan@test.ro' } });
    const token = s.linkToken(s.mails.at(-1), 'token');
    s.db.prepare(`UPDATE emailTokens SET expiresAt = 0 WHERE purpose = 'reset'`).run();
    assert.equal((await s.call('POST', '/auth/reset-password', { body: { token, password: 'Alt#Brad2028' } })).status, 400);
  });
});

describe('protecții generale', () => {
  let s: Server;
  before(async () => { s = await startServer(); });
  after(() => s.close());

  test('cererile de pe alt site sunt refuzate', async () => {
    const res = await s.call('POST', '/auth/login', {
      headers: { origin: 'https://site-strain.example' },
      body: { email: ADMIN.email, password: ADMIN.password },
    });
    assert.equal(res.status, 403);
  });

  test('JSON stricat: 400 fără stack trace', async () => {
    const res = await s.call('POST', '/auth/login', { raw: '{"email":' });
    assert.equal(res.status, 400);
    assert.doesNotMatch(res.text, /at |node_modules|SyntaxError/);
  });

  test('rută /api necunoscută: 404 JSON', async () => {
    const res = await s.call('GET', '/nu-exista');
    assert.equal(res.status, 404);
    assert.ok(res.body.message);
  });

  test('prea multe încercări de autentificare: 429', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await s.call('POST', '/auth/login', { body: { email: ADMIN.email, password: `gresit${i}` } })).status);
    }
    assert.deepEqual(statuses.slice(0, 9), Array(9).fill(401));
    assert.equal(statuses.at(-1), 429);
  });
});

describe('rezervare fără cont (oaspete)', () => {
  let s: Server;
  let admin: string;
  const guest = (from: number, extra: Record<string, unknown> = {}) =>
    s.call('POST', '/bookings', {
      body: { name: 'Ioana Pop', email: `ioana-${from}@test.ro`, phone: '0722 123 456', checkIn: daysFromNow(from), checkOut: daysFromNow(from + 2), guests: 2, ...extra },
    });

  before(async () => {
    s = await startServer();
    admin = await s.login(ADMIN.email, ADMIN.password);
  });
  after(() => s.close());

  test('cererea fără cont: prețul și starea le stabilește serverul, linkul pleacă pe email, în bază rămâne doar hash-ul', async () => {
    const out = await guest(10, { price: 1, status: 'Confirmat', amountPaid: 2000, accessTokenHash: 'x' });
    assert.equal(out.status, 201, out.text);
    const { reservation, token } = out.body;
    assert.equal(reservation.price, 2000);
    assert.equal(reservation.status, 'În Așteptare');
    assert.equal(reservation.amountPaid, 0);
    assert.equal(reservation.clientEmail, 'ioana-10@test.ro');
    assert.ok(!('accessTokenHash' in reservation));
    assert.match(token, /^[\w-]{43}$/);

    const mail = s.mails.filter(m => m.to === 'ioana-10@test.ro').at(-1);
    assert.ok(mail?.text.includes(`http://localhost:4200/rezervare/${token}`));
    // Adresa nu e verificată: emailul nu poartă textul scris de vizitator
    assert.ok(!mail?.text.includes('Ioana Pop'));
    assert.ok(s.mails.some(m => m.to === ADMIN.email && m.text.includes('Ioana Pop')));

    const row = s.db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservation.id) as Record<string, unknown>;
    assert.ok(row['accessTokenHash'] && row['accessTokenHash'] !== token);
    assert.ok(!Object.values(row).includes(token));
  });

  test('linkul deschide rezervarea; un token greșit nu deschide nimic, iar lista contului rămâne închisă', async () => {
    const { token, reservation } = (await guest(20)).body;
    const seen = await s.call('GET', `/bookings/${token}`);
    assert.equal(seen.status, 200);
    assert.equal(seen.body.id, reservation.id);
    assert.ok(!('accessTokenHash' in seen.body));

    assert.equal((await s.call('GET', '/bookings/gresit')).status, 404);
    assert.equal((await s.call('GET', `/bookings/${reservation.id}`)).status, 404);
    assert.equal((await s.call('GET', '/reservations')).status, 401);
    assert.ok(!(await s.call('GET', '/admin/reservations', { cookie: admin })).text.includes('accessTokenHash'));
  });

  test('plata prin link: suma o calculează serverul', async () => {
    const { token } = (await guest(30)).body;
    const out = await s.call('POST', `/bookings/${token}/pay`, { body: { kind: 'deposit', amount: 1 } });
    assert.equal(out.status, 200, out.text);
    assert.equal(out.body.reservation.amountPaid, 600);
    assert.equal((await s.call('POST', '/bookings/gresit/pay', { body: { kind: 'full' } })).status, 404);
  });

  test('anularea prin link merge doar cât timp cererea e în așteptare', async () => {
    const first = (await guest(40)).body;
    const cancelled = await s.call('DELETE', `/bookings/${first.token}`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, 'Anulat');
    assert.equal((await s.call('DELETE', `/bookings/${first.token}`)).status, 409);

    const second = (await guest(50)).body;
    const r = second.reservation;
    const confirm = await s.call('PUT', `/admin/reservations/${r.id}`, {
      cookie: admin, body: { clientName: r.clientName, cabinType: r.cabinType, checkIn: r.checkIn, checkOut: r.checkOut, guests: r.guests, price: r.price, status: 'Confirmat' },
    });
    assert.equal(confirm.status, 200, confirm.text);
    assert.equal((await s.call('DELETE', `/bookings/${second.token}`)).status, 409);
  });

  test('o cerere fără cont pe adresa unui cont nu apare în cont și nu se anulează de acolo', async () => {
    const ana = await s.signUp('Ana', 'ana-oaspete@test.ro');
    const { reservation } = (await guest(60, { email: 'ana-oaspete@test.ro' })).body;
    assert.deepEqual((await s.call('GET', '/reservations', { cookie: ana })).body, []);
    assert.equal((await s.call('DELETE', `/reservations/${reservation.id}`, { cookie: ana })).status, 404);
    assert.equal((await s.call('POST', `/reservations/${reservation.id}/pay`, { cookie: ana, body: { kind: 'full' } })).status, 404);
  });

  test('o cutie poștală primește cel mult trei cereri pe zi, și cu +etichetă sau puncte la Gmail', async () => {
    const sent = ['victima@test.ro', 'Victima+a@test.ro', 'victima+b@test.ro'];
    for (const [i, email] of sent.entries()) assert.equal((await guest(70 + i * 10, { email })).status, 201);
    assert.equal((await guest(100, { email: 'victima+c@test.ro' })).status, 429);
    assert.equal(s.mails.filter(m => m.to.startsWith('victima')).length, 3);

    assert.equal(mailbox('v.ict.ima+x@googlemail.com'), 'victima@gmail.com');
    assert.equal(mailbox('v.ima+x@test.ro'), 'v.ima@test.ro');
  });
});

describe('rezervare fără cont: expirarea după o oră', () => {
  let s: Server;
  let admin: string;
  const guest = (extra: Record<string, unknown> = {}) =>
    s.call('POST', '/bookings', {
      body: { name: 'Ioana Pop', phone: '0722 123 456', checkIn: daysFromNow(10), checkOut: daysFromNow(12), guests: 2, ...extra },
    });

  before(async () => {
    s = await startServer();
    admin = await s.login(ADMIN.email, ADMIN.password);
  });
  after(() => s.close());

  test('după o oră fără avans cererea expiră și zilele se eliberează; cu avans plătit sau confirmată, nu', async () => {
    const expire = (id: string) => s.db.prepare('UPDATE reservations SET holdUntil = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), id);

    // Un sejur ținut de trei cereri: a patra nu are loc
    const held = await Promise.all([0, 1, 2].map(i => guest({ email: `tinut-${i}@test.ro` })));
    assert.ok(held.every(h => h.status === 201));
    const first = held[0].body;
    assert.ok(Math.abs(Date.parse(first.reservation.holdUntil) - (Date.now() + 3600_000)) < 60_000);
    assert.equal((await guest({ email: 'tinut-3@test.ro' })).status, 409);

    // Cererea 1 are avans plătit, cererea 2 e confirmată de admin, cererea 0 rămâne neplătită
    const [, paid, confirmed] = held.map(h => h.body);
    assert.equal((await s.call('POST', `/bookings/${paid.token}/pay`, { body: { kind: 'deposit' } })).status, 200);
    const r = confirmed.reservation;
    const confirm = await s.call('PUT', `/admin/reservations/${r.id}`, {
      cookie: admin, body: { clientName: r.clientName, cabinType: r.cabinType, checkIn: r.checkIn, checkOut: r.checkOut, guests: r.guests, price: r.price, status: 'Confirmat' },
    });
    assert.equal(confirm.status, 200, confirm.text);

    for (const h of held) expire(h.body.reservation.id);

    // Doar cea neplătită și neconfirmată s-a anulat
    assert.equal((await s.call('GET', `/bookings/${first.token}`)).body.status, 'Anulat');
    assert.equal((await s.call('GET', `/bookings/${paid.token}`)).body.status, 'În Așteptare');
    assert.equal((await s.call('GET', `/bookings/${confirmed.token}`)).body.status, 'Confirmat');

    // O plată nu se mai poate porni pe cererea expirată, iar zilele ei s-au eliberat
    assert.equal((await s.call('POST', `/bookings/${first.token}/pay`, { body: { kind: 'full' } })).status, 409);
    assert.equal((await guest({ email: 'tinut-4@test.ro' })).status, 201);
  });

});

describe('rezervare fără cont: date greșite și zile ocupate', () => {
  let s: Server;
  before(async () => { s = await startServer(); });
  after(() => s.close());

  let n = 0;
  const guest = (extra: Record<string, unknown> = {}) =>
    s.call('POST', '/bookings', {
      body: { name: 'Ioana Pop', email: `ioana-${n++}@test.ro`, phone: '0722 123 456', checkIn: daysFromNow(10), checkOut: daysFromNow(12), guests: 2, ...extra },
    });

  test('fără nume, cu email sau telefon greșit: refuzată', async () => {
    assert.equal((await guest({ name: '  ' })).status, 400);
    assert.equal((await guest({ email: 'nu-e-email' })).status, 400);
    assert.equal((await guest({ phone: '12' })).status, 400);
  });

  test('trei cereri iau cele trei cabane, a patra e refuzată', async () => {
    for (let i = 0; i < 3; i++) assert.equal((await guest()).status, 201);
    assert.equal((await guest()).status, 409);
  });
});

describe('telefon și emailuri de stare', () => {
  let s: Server;
  let ana: string;
  let admin: string;
  const mailsTo = (to: string) => s.mails.filter(m => m.to === to);

  before(async () => {
    s = await startServer();
    ana = await s.signUp('Ana', 'ana@test.ro');
    admin = await s.login(ADMIN.email, ADMIN.password);
  });
  after(() => s.close());

  test('clientul trebuie să dea un telefon valid, iar serverul îl curăță', async () => {
    assert.equal((await s.book(ana, 10, 2, { phone: undefined })).status, 400);
    assert.equal((await s.book(ana, 10, 2, { phone: 'abc' })).status, 400);
    assert.equal((await s.book(ana, 10, 2, { phone: '12345' })).status, 400);

    const ok = await s.book(ana, 10, 2, { phone: '+40 (722) 123.456' });
    assert.equal(ok.status, 201, ok.text);
    assert.equal(ok.body.phone, '+40722123456');
  });

  test('cererea nouă ajunge la admin, cu telefonul clientului', () => {
    const [mail] = mailsTo(ADMIN.email);
    assert.equal(mailsTo(ADMIN.email).length, 1);
    assert.equal(mail.subject, 'Cerere nouă de rezervare');
    assert.match(mail.text, /Ana Test/);
    assert.match(mail.text, /\+40722123456/);
    assert.match(mail.text, /\/admin/);
  });

  test('clientul primește email doar când starea devine Confirmat sau Anulat', async () => {
    const [row] = (await s.call('GET', '/reservations', { cookie: ana })).body;
    const edit = (changes: Record<string, unknown>) =>
      s.call('PUT', `/admin/reservations/${row.id}`, {
        cookie: admin,
        body: { clientName: row.clientName, cabinType: row.cabinType, checkIn: row.checkIn, checkOut: row.checkOut, guests: row.guests, price: row.price, status: row.status, phone: row.phone, ...changes },
      });
    const sent = () => mailsTo('ana@test.ro').length;
    const baseline = sent();

    assert.equal((await edit({ price: row.price + 100 })).status, 200);
    assert.equal(sent(), baseline, 'aceeași stare: fără email');

    assert.equal((await edit({ status: 'Confirmat' })).status, 200);
    assert.equal(sent(), baseline + 1);
    assert.equal(mailsTo('ana@test.ro').at(-1)?.subject, 'Rezervarea ta este confirmată');

    assert.equal((await edit({ status: 'Confirmat', price: row.price })).status, 200);
    assert.equal(sent(), baseline + 1, 'Confirmat repetat: fără email nou');

    assert.equal((await edit({ status: 'Anulat' })).status, 200);
    assert.equal(sent(), baseline + 2);
    assert.equal(mailsTo('ana@test.ro').at(-1)?.subject, 'Rezervarea ta a fost anulată');

    assert.equal((await edit({ status: 'În Așteptare' })).status, 200);
    assert.equal(sent(), baseline + 2, 'revenirea în așteptare: fără email');
  });

  test('rezervarea adăugată de admin, fără cont de client, nu trimite emailuri', async () => {
    const before = s.mails.length;
    const body = { clientName: 'Ion Pop', cabinType: 'Cabana 3', checkIn: daysFromNow(40), checkOut: daysFromNow(42), guests: 2, price: 900, status: 'Confirmat' };

    const created = await s.call('POST', '/admin/reservations', { cookie: admin, body });
    assert.equal(created.status, 201);
    assert.equal(created.body.phone, null);
    assert.equal((await s.call('PUT', `/admin/reservations/${created.body.id}`, { cookie: admin, body: { ...body, status: 'Anulat' } })).status, 200);
    assert.equal(s.mails.length, before);
  });

  test('telefonul adminului e opțional, dar dacă e dat trebuie să fie valid', async () => {
    const body = { clientName: 'Ion Pop', cabinType: 'Cabana 3', checkIn: daysFromNow(50), checkOut: daysFromNow(52), guests: 2, price: 900, status: 'Confirmat' };
    assert.equal((await s.call('POST', '/admin/reservations', { cookie: admin, body: { ...body, phone: 'abc' } })).status, 400);
    const ok = await s.call('POST', '/admin/reservations', { cookie: admin, body: { ...body, phone: '0733 111 222' } });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.phone, '0733111222');
  });
});

describe('baza de date', () => {
  test('o bază creată înainte de câmpul phone îl primește, fără să piardă rezervările', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'bc-')), 'old.db');
    const old = new DatabaseSync(file);
    old.exec(`
      CREATE TABLE reservations (
        id TEXT PRIMARY KEY, clientName TEXT NOT NULL, clientEmail TEXT, cabinType TEXT NOT NULL,
        checkIn TEXT NOT NULL, checkOut TEXT NOT NULL, guests INTEGER NOT NULL, price INTEGER NOT NULL,
        status TEXT NOT NULL, paymentStatus TEXT NOT NULL, amountPaid INTEGER NOT NULL DEFAULT 0,
        paidAt TEXT, paymentRef TEXT, createdAt TEXT NOT NULL
      );
      INSERT INTO reservations VALUES ('r1', 'Ion', 'ion@x.ro', 'Tiny House', '2027-01-10', '2027-01-12', 2, 1280, 'Confirmat', 'Neachitat', 0, NULL, NULL, '2026-12-01');
    `);
    old.close();

    openDb(file).close();
    const db = openDb(file); // a doua deschidere nu mai adaugă nimic
    const row = db.prepare('SELECT clientName, phone FROM reservations WHERE id = ?').get('r1') as { clientName: string; phone: string | null };
    assert.equal(row.clientName, 'Ion');
    assert.equal(row.phone, null);
  });
});

describe('parola curentă la schimbarea parolei', () => {
  let s: Server;
  let ana: string;
  before(async () => { s = await startServer(); ana = await s.signUp('Ana', 'ana@test.ro'); });
  after(() => s.close());

  test('fără parola curentă sau cu una greșită, parola nu se schimbă; numele se schimbă fără ea', async () => {
    const NEW = 'Brad#2027x';
    const base = { firstName: 'Ana', lastName: 'Nouă' };
    assert.equal((await s.call('PATCH', '/auth/me', { cookie: ana, body: { ...base, password: NEW } })).status, 403);
    assert.equal((await s.call('PATCH', '/auth/me', { cookie: ana, body: { ...base, password: NEW, currentPassword: 'Gresita#2026' } })).status, 403);
    assert.equal((await s.call('POST', '/auth/login', { body: { email: 'ana@test.ro', password: NEW } })).status, 401);

    assert.equal((await s.call('PATCH', '/auth/me', { cookie: ana, body: base })).body.lastName, 'Nouă');

    const ok = await s.call('PATCH', '/auth/me', { cookie: ana, body: { ...base, password: NEW, currentPassword: PASSWORD } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal((await s.call('POST', '/auth/login', { body: { email: 'ana@test.ro', password: NEW } })).status, 200);
  });
});

describe('plata cu cardul (Stripe)', () => {
  const SECRET = 'whsec_test_secret';
  const sessions: { url: string; headers: Record<string, string>; form: URLSearchParams }[] = [];
  let fetchStatus = 200;
  // Stripe fals: păstrează cererea primită și întoarce o adresă de plată
  const fakeFetch = (async (url: string, init: RequestInit) => {
    sessions.push({ url, headers: init.headers as Record<string, string>, form: new URLSearchParams(String(init.body)) });
    return Response.json(fetchStatus === 200 ? { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' } : { error: { message: 'cheie invalidă' } }, { status: fetchStatus });
  }) as unknown as typeof fetch;

  const sign = (payload: string, secret = SECRET, t = Math.floor(Date.now() / 1000)) =>
    `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;
  const event = (type: string, session: Record<string, unknown>) => JSON.stringify({ id: 'evt_1', type, data: { object: session } });

  let s: Server;
  let ana: string;
  let res: { id: string; price: number };
  const webhook = (payload: string, signature?: string) =>
    s.call('POST', '/stripe/webhook', { raw: payload, headers: signature ? { 'stripe-signature': signature } : {} });
  const paidSession = (id: string, amountLei: number, extra: Record<string, unknown> = {}) => ({
    id, payment_status: 'paid', amount_total: amountLei * 100, currency: 'ron', metadata: { reservationId: res.id, kind: 'deposit' }, ...extra,
  });
  const reservation = async () => (await s.call('GET', '/reservations', { cookie: ana })).body[0];

  before(async () => {
    s = await startServer({ simulatePayments: false, stripe: { secretKey: 'sk_test_x', webhookSecret: SECRET, fetch: fakeFetch } });
    ana = await s.signUp('Ana', 'ana@test.ro');
    res = (await s.book(ana, 10, 2)).body; // 2000 lei
  });
  after(() => s.close());

  test('/pay întoarce adresa Stripe, cu suma calculată de server, și nu înregistrează nimic', async () => {
    const out = await s.call('POST', `/reservations/${res.id}/pay`, { cookie: ana, body: { kind: 'deposit', amount: 1, price: 1 } });
    assert.equal(out.status, 200, out.text);
    assert.equal(out.body.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_test_1');
    assert.ok(!out.text.includes('sk_test_x'));

    const sent = sessions.at(-1)!;
    assert.equal(sent.url, 'https://api.stripe.com/v1/checkout/sessions');
    assert.equal(sent.headers['Authorization'], 'Bearer sk_test_x');
    assert.equal(sent.form.get('line_items[0][price_data][unit_amount]'), String(600 * 100));
    assert.equal(sent.form.get('line_items[0][price_data][currency]'), 'ron');
    assert.equal(sent.form.get('metadata[reservationId]'), res.id);
    assert.equal(sent.form.get('success_url'), 'http://localhost:4200/client?paid=1');
    assert.equal(sent.form.get('customer_email'), 'ana@test.ro');

    const row = await reservation();
    assert.equal(row.amountPaid, 0);
    assert.equal(row.paymentStatus, 'Neachitat');
  });

  test('oaspetele fără cont se întoarce de pe Stripe pe pagina rezervării lui', async () => {
    const booked = await s.call('POST', '/bookings', {
      body: { name: 'Ioana Pop', email: 'ioana@test.ro', phone: '0722 123 456', checkIn: daysFromNow(30), checkOut: daysFromNow(32), guests: 2 },
    });
    const out = await s.call('POST', `/bookings/${booked.body.token}/pay`, { body: { kind: 'full' } });
    assert.equal(out.status, 200, out.text);
    assert.equal(sessions.at(-1)!.form.get('success_url'), `http://localhost:4200/rezervare/${booked.body.token}?paid=1`);
    assert.equal(sessions.at(-1)!.form.get('line_items[0][price_data][unit_amount]'), String(2000 * 100));

    // Pagina de plată expiră cu puțin peste 30 de minute, iar cererea își ține zilele cel puțin cât ține pagina
    const expires = Number(sessions.at(-1)!.form.get('expires_at'));
    assert.ok(Math.abs(expires - (Date.now() / 1000 + 31 * 60)) < 60);
    const row = s.db.prepare('SELECT holdUntil FROM reservations WHERE id = ?').get(booked.body.reservation.id) as { holdUntil: string };
    assert.ok(Date.parse(row.holdUntil) >= expires * 1000);
  });

  test('rezervarea din cont nu are expirare: sesiunea Stripe rămâne cu durata implicită', async () => {
    await s.call('POST', `/reservations/${res.id}/pay`, { cookie: ana, body: { kind: 'full' } });
    assert.equal(sessions.at(-1)!.form.has('expires_at'), false);
  });

  test('o eroare Stripe devine 502 fără detalii interne', async () => {
    fetchStatus = 500;
    mock.method(console, 'error', () => {});
    const out = await s.call('POST', `/reservations/${res.id}/pay`, { cookie: ana, body: { kind: 'deposit' } });
    mock.restoreAll();
    fetchStatus = 200;
    assert.equal(out.status, 502);
    assert.ok(!out.text.includes('cheie invalidă'));
  });

  test('webhook cu semnătură lipsă, greșită, veche sau pe alt corp e refuzat', async () => {
    const payload = event('checkout.session.completed', paidSession('cs_a', 600));
    assert.equal((await webhook(payload)).status, 400);
    assert.equal((await webhook(payload, sign(payload, 'whsec_altul'))).status, 400);
    assert.equal((await webhook(payload, sign(payload, SECRET, Math.floor(Date.now() / 1000) - 3600))).status, 400);
    assert.equal((await webhook(payload + ' ', sign(payload))).status, 400);
    assert.equal((await webhook(payload, 't=abc,v1=00')).status, 400);
    assert.equal((await reservation()).amountPaid, 0);
  });

  test('plata confirmată se înregistrează o singură dată, chiar dacă webhook-ul vine de mai multe ori', async () => {
    const payload = event('checkout.session.completed', paidSession('cs_dep', 600));
    assert.equal((await webhook(payload, sign(payload))).status, 200);
    assert.equal((await webhook(payload, sign(payload))).status, 200);
    const later = event('checkout.session.async_payment_succeeded', paidSession('cs_dep', 600));
    assert.equal((await webhook(later, sign(later))).status, 200);

    const row = await reservation();
    assert.equal(row.amountPaid, 600);
    assert.equal(row.paymentStatus, 'Avans achitat');
    assert.match(row.paymentRef, /^AV-[0-9A-F]{10}$/);
    assert.equal(s.mails.filter(m => m.subject === 'Am primit plata ta' && m.to === 'ana@test.ro').length, 1);
    assert.equal(s.mails.filter(m => m.subject === 'Plată primită' && m.to === ADMIN.email).length, 1);
  });

  test('sesiuni neplătite, în altă monedă sau pentru o rezervare necunoscută sunt ignorate', async () => {
    mock.method(console, 'error', () => {});
    for (const session of [
      paidSession('cs_unpaid', 500, { payment_status: 'unpaid' }),
      paidSession('cs_eur', 500, { currency: 'eur' }),
      paidSession('cs_odd', 500, { amount_total: 12345 }),
      paidSession('cs_ghost', 500, { metadata: { reservationId: 'nu-exista' } }),
    ]) {
      const payload = event('checkout.session.completed', session);
      assert.equal((await webhook(payload, sign(payload))).status, 200);
    }
    const other = event('charge.refunded', paidSession('cs_other', 500));
    assert.equal((await webhook(other, sign(other))).status, 200);
    mock.restoreAll();
    assert.equal((await reservation()).amountPaid, 600);
  });

  test('restul plătit ulterior închide rezervarea, iar o plată în plus nu depășește totalul', async () => {
    const rest = event('checkout.session.completed', paidSession('cs_rest', 1400, { metadata: { reservationId: res.id, kind: 'full' } }));
    assert.equal((await webhook(rest, sign(rest))).status, 200);
    assert.equal((await reservation()).paymentStatus, 'Achitat integral');

    mock.method(console, 'warn', () => {});
    const extra = event('checkout.session.completed', paidSession('cs_extra', 100));
    assert.equal((await webhook(extra, sign(extra))).status, 200);
    mock.restoreAll();
    assert.equal((await reservation()).amountPaid, 2000);
    assert.equal((await s.call('POST', `/reservations/${res.id}/pay`, { cookie: ana, body: { kind: 'full' } })).status, 409);
  });
});

describe('fără Stripe și fără simulare (producție)', () => {
  let s: Server;
  before(async () => { s = await startServer({ simulatePayments: false }); });
  after(() => s.close());

  test('plata online e oprită, iar webhook-ul nu există', async () => {
    const ana = await s.signUp('Ana', 'ana@test.ro');
    const res = await s.book(ana);
    const pay = await s.call('POST', `/reservations/${res.body.id}/pay`, { cookie: ana, body: { kind: 'full' } });
    assert.equal(pay.status, 503);
    assert.equal((await s.call('GET', '/reservations', { cookie: ana })).body[0].amountPaid, 0);
    assert.equal((await s.call('POST', '/stripe/webhook', { raw: '{}' })).status, 404);
  });
});

describe('emailuri fără SMTP', () => {
  test('în producție, corpul emailului (linkuri cu token) nu ajunge în jurnal', async () => {
    const before = { smtp: process.env['SMTP_URL'], env: process.env['NODE_ENV'] };
    delete process.env['SMTP_URL'];
    process.env['NODE_ENV'] = 'production';
    const logged: string[] = [];
    const capture = (...args: unknown[]) => { logged.push(args.join(' ')); };
    mock.method(console, 'error', capture);
    mock.method(console, 'info', capture);
    mock.method(console, 'warn', capture);

    await createMailer()('ana@test.ro', 'Confirmă contul', 'https://site/login?verify=SECRET-TOKEN');

    mock.restoreAll();
    process.env['NODE_ENV'] = before.env;
    if (before.smtp !== undefined) process.env['SMTP_URL'] = before.smtp;
    assert.ok(logged.some(line => line.includes('Confirmă contul')));
    assert.ok(!logged.join('\n').includes('SECRET-TOKEN'));
  });
});

describe('calendar iCal (Airbnb, Booking.com)', () => {
  const SECRET = 'secret-de-test-pentru-ical';
  const AIRBNB = 'https://www.airbnb.com/calendar/ical/123.ics?s=privat';
  const ymd = (n: number) => daysFromNow(n).replaceAll('-', '');
  const calendar = (...events: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');
  const event = (start: number, end: number | null, extra = '') =>
    ['BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd(start)}`, ...(end === null ? [] : [`DTEND;VALUE=DATE:${ymd(end)}`]), extra, 'END:VEVENT'].filter(Boolean).join('\r\n');

  let s: Server;
  let remote = { status: 200, body: '' };
  before(async () => {
    s = await startServer({
      ical: {
        secret: SECRET,
        imports: [{ cabinType: 'Cabana 1', url: AIRBNB }],
        fetch: async () => new Response(remote.body, { status: remote.status }),
      },
    });
  });
  after(() => s.close());

  /** Calea și cheia unui link de export, exact cum le vede administratorul în panou. */
  async function feedPath(slug: string): Promise<string> {
    const admin = await s.login(ADMIN.email, ADMIN.password);
    const { body } = await s.call('GET', '/admin/ical', { cookie: admin });
    const url = new URL(body.feeds.find((f: { url: string }) => f.url.includes(`/${slug}.ics`)).url);
    return url.pathname.replace('/api', '') + url.search;
  }

  test('linkul de export arată doar zilele ocupate, fără date despre clienți, și nu include rezervările anulate', async () => {
    const ana = await s.signUp('Ana', 'ana@test.ro');
    const kept = (await s.book(ana, 10, 2)).body;
    const cancelled = (await s.book(ana, 30, 2)).body;
    assert.equal((await s.call('DELETE', `/reservations/${cancelled.id}`, { cookie: ana })).status, 200);

    const feed = await s.call('GET', await feedPath('cabana-1'));
    assert.equal(feed.status, 200);
    assert.match(feed.text, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
    assert.ok(feed.text.endsWith('END:VCALENDAR\r\n'));
    assert.ok(feed.text.includes(`UID:${kept.id}@bookingcabins`));
    assert.ok(feed.text.includes(`DTSTART;VALUE=DATE:${ymd(10)}\r\nDTEND;VALUE=DATE:${ymd(12)}`), 'DTEND e ziua plecării');
    assert.ok(!feed.text.includes(cancelled.id));
    for (const private_ of ['Ana', 'ana@test.ro', '0722', 'Test']) assert.ok(!feed.text.includes(private_), private_);
  });

  test('fără cheia corectă linkul nu există, iar cheia unei cabane nu deschide altă cabană', async () => {
    const path = await feedPath('cabana-1');
    const key = new URLSearchParams(path.split('?')[1]).get('key');
    assert.equal((await s.call('GET', '/ical/cabana-1.ics')).status, 404);
    assert.equal((await s.call('GET', '/ical/cabana-1.ics?key=gresit')).status, 404);
    assert.equal((await s.call('GET', `/ical/cabana-2.ics?key=${key}`)).status, 404);
    assert.equal((await s.call('GET', `/ical/nu-exista.ics?key=${key}`)).status, 404);
  });

  test('linkurile se văd doar în panoul de administrare', async () => {
    assert.equal((await s.call('GET', '/admin/ical')).status, 401);
    const ana = await s.signUp('Ioana', 'ioana@test.ro');
    assert.equal((await s.call('GET', '/admin/ical', { cookie: ana })).status, 403);
  });

  test('exportul e oprit cât timp ICAL_SECRET nu e setat', async () => {
    const off = await startServer();
    try {
      const admin = await off.login(ADMIN.email, ADMIN.password);
      const { body } = await off.call('GET', '/admin/ical', { cookie: admin });
      assert.deepEqual({ enabled: body.enabled, feeds: body.feeds }, { enabled: false, feeds: [] });
      assert.equal((await off.call('GET', '/ical/cabana-1.ics?key=')).status, 404);
      assert.equal((await off.call('GET', '/ical/cabana-1.ics?key=undefined')).status, 404);
    } finally {
      await off.close();
    }
  });

  test('citirea calendarului: linii împăturite, fără DTEND, anulate, trecute, cu oră; un text care nu e calendar dă null', () => {
    const now = daysFromNow(0);
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20991201', 'DTEND;VALUE=DATE:20991204', 'SUMMARY:Airbnb', ' (Not available)', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20991210', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART:20991220T150000Z', 'DTEND:20991222T110000Z', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20991230', 'DTEND;VALUE=DATE:20991231', 'STATUS:CANCELLED', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20200101', 'DTEND;VALUE=DATE:20200105', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20991340', 'DTEND;VALUE=DATE:20991341', 'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    assert.deepEqual(parseIcal(text, now), [
      { checkIn: '2099-12-01', checkOut: '2099-12-04' },
      { checkIn: '2099-12-10', checkOut: '2099-12-11' },
      { checkIn: '2099-12-20', checkOut: '2099-12-22' },
    ]);
    assert.equal(parseIcal('<html>Service unavailable</html>', now), null);
    assert.equal(buildFeed('X', []).includes('BEGIN:VEVENT'), false);
  });

  test('zilele din Airbnb apar ca ocupate, blochează rezervările peste ele și nu se retrimit în export', async () => {
    remote = { status: 200, body: calendar(event(20, 23), event(40, null)) };
    await s.icalSync.run();

    const busy = (await s.call('GET', '/availability')).body as { cabinType: string; checkIn: string; checkOut: string }[];
    assert.ok(busy.some(b => b.cabinType === 'Cabana 1' && b.checkIn === daysFromNow(20) && b.checkOut === daysFromNow(23)));
    assert.ok(busy.some(b => b.cabinType === 'Cabana 1' && b.checkIn === daysFromNow(40) && b.checkOut === daysFromNow(41)), 'fără DTEND: o zi');

    const ana = await s.signUp('Dana', 'dana@test.ro');
    const over = await s.book(ana, 21, 2);
    assert.equal(over.status, 201);
    assert.equal(over.body.cabinType, 'Cabana 2', 'cabana ocupată în Airbnb nu primește oaspeți peste zilele de acolo');
    assert.equal((await s.book(ana, 23, 2)).body.cabinType, 'Cabana 1', 'sosirea chiar în ziua plecării lor e liberă');

    const admin = await s.login(ADMIN.email, ADMIN.password);
    const manual = await s.call('POST', '/admin/reservations', {
      cookie: admin, body: { clientName: 'Telefon', cabinType: 'Cabana 1', checkIn: daysFromNow(19), checkOut: daysFromNow(21), guests: 2, price: 1000, status: 'Confirmat' },
    });
    assert.equal(manual.status, 409);
    assert.match(manual.body.message, /calendarul extern/);

    const feed = await s.call('GET', await feedPath('cabana-1'));
    assert.ok(!feed.text.includes(ymd(20)) && !feed.text.includes(ymd(40)), 'zilele din Airbnb nu se retrimit către Airbnb');

    const [status] = (await s.call('GET', '/admin/ical', { cookie: admin })).body.imports;
    assert.deepEqual({ host: status.host, ok: status.ok, count: status.count }, { host: 'www.airbnb.com', ok: true, count: 2 });
    assert.ok(!JSON.stringify(status).includes('privat'), 'adresa cu token din Airbnb nu se arată');
  });

  test('un calendar care nu se poate citi nu elibereaza zilele deja blocate; un calendar gol le eliberează', async () => {
    mock.method(console, 'error', () => {});
    const stillBlocked = async () =>
      ((await s.call('GET', '/availability')).body as { checkIn: string }[]).some(b => b.checkIn === daysFromNow(20));

    for (const bad of [{ status: 500, body: 'eroare' }, { status: 200, body: '<html>Please try again later</html>' }]) {
      remote = bad;
      await s.icalSync.run();
      assert.ok(await stillBlocked(), JSON.stringify(bad));
      assert.equal(s.icalSync.status()[0].ok, false);
    }

    remote = { status: 200, body: calendar() };
    await s.icalSync.run();
    mock.restoreAll();
    assert.ok(!(await stillBlocked()));
    assert.equal(s.icalSync.status()[0].ok, true);
  });
});
