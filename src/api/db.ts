import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync as Database } from 'node:sqlite';

// Bundlerul Angular rescrie `import 'node:sqlite'` în `'sqlite'`, care nu există; încărcarea la rulare scapă de rescriere
const { DatabaseSync } = process.getBuiltinModule('node:sqlite');

/**
 * Baza de date a site-ului: un fișier SQLite (DATABASE_PATH), ignorat de git.
 * Coloanele au aceleași nume ca în interfețele din Angular, ca `SELECT *` să întoarcă direct forma folosită în pagini.
 */
export function openDb(path: string): Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id              TEXT PRIMARY KEY,
      email           TEXT NOT NULL UNIQUE,
      firstName       TEXT NOT NULL,
      lastName        TEXT NOT NULL,
      passwordHash    TEXT NOT NULL,
      role            TEXT NOT NULL CHECK (role IN ('admin', 'client')),
      emailVerifiedAt TEXT,
      createdAt       TEXT NOT NULL
    );

    -- Doar hash-ul tokenului: o copie a bazei nu permite preluarea sesiunilor
    CREATE TABLE IF NOT EXISTS sessions (
      tokenHash TEXT PRIMARY KEY,
      userId    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expiresAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emailTokens (
      tokenHash TEXT PRIMARY KEY,
      userId    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose   TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
      expiresAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id            TEXT PRIMARY KEY,
      clientName    TEXT NOT NULL,
      clientEmail   TEXT,
      cabinType     TEXT NOT NULL,
      checkIn       TEXT NOT NULL,
      checkOut      TEXT NOT NULL,
      guests        INTEGER NOT NULL,
      price         INTEGER NOT NULL,
      status        TEXT NOT NULL,
      paymentStatus TEXT NOT NULL,
      amountPaid    INTEGER NOT NULL DEFAULT 0,
      paidAt        TEXT,
      paymentRef    TEXT,
      phone         TEXT,
      createdAt     TEXT NOT NULL
    );

    -- O plată Stripe se înregistrează o singură dată, chiar dacă webhook-ul ajunge de mai multe ori
    CREATE TABLE IF NOT EXISTS payments (
      sessionId     TEXT PRIMARY KEY,
      reservationId TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
      amount        INTEGER NOT NULL,
      createdAt     TEXT NOT NULL
    );

    -- Zilele ocupate pe Airbnb, Booking.com etc. (citite din calendarele lor iCal); se înlocuiesc la fiecare sincronizare
    CREATE TABLE IF NOT EXISTS externalBlocks (
      sourceId  TEXT NOT NULL,
      cabinType TEXT NOT NULL,
      checkIn   TEXT NOT NULL,
      checkOut  TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS externalBlocks_by_cabin ON externalBlocks (cabinType, checkIn);
    CREATE INDEX IF NOT EXISTS reservations_by_email ON reservations (clientEmail);
    CREATE INDEX IF NOT EXISTS reservations_by_cabin ON reservations (cabinType, checkIn);
  `);

  // Bazele create înainte de câmpul „phone": CREATE TABLE IF NOT EXISTS nu adaugă coloane noi
  const columns = db.prepare('PRAGMA table_info(reservations)').all() as { name: string }[];
  if (!columns.some(c => c.name === 'phone')) db.exec('ALTER TABLE reservations ADD COLUMN phone TEXT');
  // Rezervările fără cont: hash-ul linkului din email (tokenul însuși nu se păstrează)
  if (!columns.some(c => c.name === 'accessTokenHash')) db.exec('ALTER TABLE reservations ADD COLUMN accessTokenHash TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS reservations_by_token ON reservations (accessTokenHash)');
  // Până când o cerere fără cont își ține zilele blocate fără avans; goală la rezervările din cont
  if (!columns.some(c => c.name === 'holdUntil')) db.exec('ALTER TABLE reservations ADD COLUMN holdUntil TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS reservations_by_hold ON reservations (holdUntil) WHERE holdUntil IS NOT NULL');

  return db;
}
