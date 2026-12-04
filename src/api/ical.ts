import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/**
 * Sincronizare de calendar cu Airbnb, Booking.com etc. prin iCal (fișiere .ics), în ambele sensuri:
 * - export: fiecare cabană are un link secret pe care îl lipești în platformă ca să vadă zilele ocupate;
 * - import: linkurile din platforme (ICAL_IMPORT_*) se citesc din când în când, iar zilele lor devin blocate și aici.
 * Platformele își citesc linkul o dată la câteva ore, deci rămâne o fereastră scurtă de suprapunere.
 */
export interface IcalImport {
  cabinType: string;
  url: string;
}

export interface IcalConfig {
  /** Cheia din care se derivă linkurile de export. Fără ea, exportul e oprit. */
  secret?: string;
  imports: IcalImport[];
  /** Doar pentru teste: înlocuiește apelul HTTP. */
  fetch?: typeof fetch;
}

export interface SyncStatus {
  cabinType: string;
  host: string;
  ok: boolean;
  count: number;
  at: string;
  error?: string;
}

const MAX_BODY = 2_000_000;
const MAX_EVENTS = 2000;
const DAY = 86_400_000;

/** Cheia unui link de export: fără ea nu se poate afla ocuparea unei cabane și nu se poate ghici linkul altei cabane. */
export const feedKey = (secret: string, slug: string): string =>
  createHmac('sha256', secret).update(`ical:${slug}`).digest('hex').slice(0, 32);

export function validFeedKey(secret: string | undefined, slug: string, given: unknown): boolean {
  if (!secret || typeof given !== 'string') return false;
  const expected = Buffer.from(feedKey(secret, slug));
  const actual = Buffer.from(given);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Doar zilele ocupate, fără nume, email sau telefon: linkul ajunge la terți.
 * Liniile sunt sub 75 de octeți (UID are lungime fixă), deci nu e nevoie de împăturire.
 */
export function buildFeed(cabinName: string, stays: { id: string; checkIn: string; checkOut: string }[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const day = (iso: string) => iso.replaceAll('-', '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BookingCabins//RO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${cabinName}`];
  for (const s of stays) {
    // DTEND e exclusiv în iCal, exact ca ziua plecării
    lines.push('BEGIN:VEVENT', `UID:${s.id}@bookingcabins`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(s.checkIn)}`, `DTEND;VALUE=DATE:${day(s.checkOut)}`, 'SUMMARY:Not available', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `20261210` sau `20261210T150000Z` → zi calendaristică validă. */
function parseDay(value: string | undefined): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value ?? '');
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  return Number.isNaN(Date.parse(iso)) || toIso(Date.parse(iso)) !== iso ? null : iso;
}

/**
 * Întoarce zilele blocate ale unui calendar iCal, sau null dacă textul nu e un calendar
 * (o pagină de eroare HTML servită cu statusul 200 nu trebuie să șteargă blocările bune).
 * shortcut: orele se ignoră (se ia doar data) și RRULE nu se extinde; platformele trimit zile întregi (VALUE=DATE), nu serii.
 */
export function parseIcal(text: string, today: string): { checkIn: string; checkOut: string }[] | null {
  if (!/^BEGIN:VCALENDAR/m.test(text)) return null;
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out: { checkIn: string; checkOut: string }[] = [];

  let ev: { start?: string | null; end?: string | null; cancelled?: boolean } | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT' && ev) {
      if (ev.start && !ev.cancelled) {
        // Fără DTEND, sau cu un DTEND care nu e după început, evenimentul ocupă o zi: o zi blocată în plus costă mai puțin decât o suprapunere
        const end = ev.end && ev.end > ev.start ? ev.end : toIso(Date.parse(ev.start) + DAY);
        if (end >= today) out.push({ checkIn: ev.start, checkOut: end });
      }
      ev = null;
      if (out.length >= MAX_EVENTS) break;
    } else if (ev) {
      const colon = line.indexOf(':');
      const name = line.slice(0, colon).split(';')[0].toUpperCase();
      const value = line.slice(colon + 1).trim();
      if (name === 'DTSTART') ev.start = parseDay(value);
      else if (name === 'DTEND') ev.end = parseDay(value);
      else if (name === 'STATUS' && value.toUpperCase() === 'CANCELLED') ev.cancelled = true;
    }
  }
  return out;
}

export function createIcalSync(db: DatabaseSync, cfg: IcalConfig, today: () => string) {
  const status = new Map<string, SyncStatus>();

  async function syncOne(imp: IcalImport): Promise<void> {
    const url = new URL(imp.url);
    const sourceId = createHash('sha256').update(imp.cabinType + imp.url).digest('hex').slice(0, 16);
    const result: SyncStatus = { cabinType: imp.cabinType, host: url.host, ok: false, count: 0, at: new Date().toISOString() };
    status.set(sourceId, result);

    try {
      if (url.protocol !== 'https:') throw new Error('doar adrese https');
      const res = await (cfg.fetch ?? fetch)(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: 'text/calendar' } });
      if (!res.ok) throw new Error(`răspuns ${res.status}`);
      // shortcut: corpul se citește întreg înainte de verificare; sursele sunt linkurile puse de administrator, nu ale vizitatorilor
      const text = await res.text();
      if (text.length > MAX_BODY) throw new Error('calendar prea mare');
      const blocks = parseIcal(text, today());
      if (!blocks) throw new Error('răspunsul nu este un calendar iCal');

      // Blocările vechi se înlocuiesc dintr-o mișcare; la orice eșec de mai sus rămân cele de dinainte (zilele deja vândute nu se eliberează)
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM externalBlocks WHERE sourceId = ?').run(sourceId);
        const insert = db.prepare('INSERT INTO externalBlocks (sourceId, cabinType, checkIn, checkOut) VALUES (?, ?, ?, ?)');
        for (const b of blocks) insert.run(sourceId, imp.cabinType, b.checkIn, b.checkOut);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      result.ok = true;
      result.count = blocks.length;
    } catch (err) {
      result.error = err instanceof Error ? err.message : String(err);
      console.error(`[ical] ${imp.cabinType} din ${url.host}: ${result.error}`);
    }
  }

  const run = async (): Promise<void> => {
    for (const imp of cfg.imports) await syncOne(imp);
  };

  return {
    run,
    status: (): SyncStatus[] => [...status.values()],
    /** La pornire și apoi la 15 minute. Nu se apelează la import, ca prerender-ul să nu pornească cereri. */
    start(): void {
      if (!cfg.imports.length) return;
      void run();
      setInterval(() => void run(), 15 * 60_000).unref();
    },
  };
}
