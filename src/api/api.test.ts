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
import { after, before, describe, test } from 'node:test';
import express from 'express';

import { createApi, ensureAdmin } from './api';
import { openDb } from './db';

const PASSWORD = 'Munte#2026';
const ADMIN = { email: 'admin@bookingcabins.test', password: 'Admin#2026x' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface Mail { to: string; subject: string; text: string }

function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function startServer() {
  const db = openDb(':memory:');
  const mails: Mail[] = [];
  await ensureAdmin(db, ADMIN.email, ADMIN.password);

  const app = express();
  app.use('/api', createApi({
    db,
    appUrl: 'http://localhost:4200',
    sendMail: async (to, subject, text) => { mails.push({ to, subject, text }); },
  }));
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
    return { status: res.status, text, body: text ? JSON.parse(text) : null, setCookie: res.headers.getSetCookie() };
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
      body: { cabinType: 'Cabana Modernă', checkIn: daysFromNow(from), checkOut: daysFromNow(from + nights), guests: 2, phone: '0722 123 456', ...extra },
    });

  return { db, mails, call, login, signUp, book, linkToken, close: () => new Promise(resolve => server.close(resolve)) };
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
      body: { clientName: 'Ion Pop', cabinType: 'Tiny House', checkIn: daysFromNow(3), checkOut: daysFromNow(5), guests: 2, price: 900, status: 'Confirmat' },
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
    assert.equal(anaReservation.price, 2 * 1650);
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

  test('perioada ocupată nu poate fi rezervată din nou', async () => {
    assert.equal((await s.book(bob, 11, 2)).status, 409);
  });

  test('date invalide, sejur prea scurt și prea mulți oaspeți sunt refuzate', async () => {
    assert.equal((await s.book(bob, -5, 2)).status, 400);
    assert.equal((await s.book(bob, 30, 1)).status, 400);
    assert.equal((await s.book(bob, 30, 2, { guests: 7 })).status, 400);
    assert.equal((await s.book(bob, 30, 2, { cabinType: '__proto__' })).status, 400);
    assert.equal((await s.book(bob, 30, 2, { checkIn: '2026-02-30' })).status, 400);
  });

  test('plata: suma o calculează serverul și nu se poate plăti de două ori', async () => {
    const deposit = await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'deposit', amount: 1 } });
    assert.equal(deposit.status, 200, deposit.text);
    assert.equal(deposit.body.reservation.amountPaid, Math.round(3300 * 0.3));
    assert.equal((await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'deposit' } })).status, 409);

    const full = await s.call('POST', `/reservations/${anaReservation.id}/pay`, { cookie: ana, body: { kind: 'full' } });
    assert.equal(full.body.reservation.amountPaid, 3300);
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
      body: { clientName: 'Walk-in', cabinType: 'Cabana Modernă', checkIn: daysFromNow(10), checkOut: daysFromNow(12), guests: 2, price: 100, status: 'Confirmat' },
    });
    assert.equal(overlap.status, 409);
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
    const body = { clientName: 'Ion Pop', cabinType: 'Tiny House', checkIn: daysFromNow(40), checkOut: daysFromNow(42), guests: 2, price: 900, status: 'Confirmat' };

    const created = await s.call('POST', '/admin/reservations', { cookie: admin, body });
    assert.equal(created.status, 201);
    assert.equal(created.body.phone, null);
    assert.equal((await s.call('PUT', `/admin/reservations/${created.body.id}`, { cookie: admin, body: { ...body, status: 'Anulat' } })).status, 200);
    assert.equal(s.mails.length, before);
  });

  test('telefonul adminului e opțional, dar dacă e dat trebuie să fie valid', async () => {
    const body = { clientName: 'Ion Pop', cabinType: 'Tiny House', checkIn: daysFromNow(50), checkOut: daysFromNow(52), guests: 2, price: 900, status: 'Confirmat' };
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
