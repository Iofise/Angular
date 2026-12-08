import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

import { ADMIN } from './e2e/accounts';

const PORT = 4300;

// Bază de date nouă la fiecare rulare. Procesele-copil moștenesc calea din mediul procesului principal,
// deci configurația nu creează un alt folder când e citită din nou de ele.
process.env['E2E_DB'] ??= join(mkdtempSync(join(tmpdir(), 'bookingcabins-e2e-')), 'e2e.db');

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Chrome-ul instalat pe calculator (și pe runnerele GitHub): nu descărcăm alt browser
    channel: 'chrome',
    // Pe ecran îngust, antetul lipicios al calendarului acoperă celulele
    viewport: { width: 1280, height: 900 },
    // Intro-ul se arată la fiecare încărcare a paginii principale; cookie-ul `skip-intro` îl oprește pentru testele care nu-l verifică (intro.spec.ts îl cere explicit)
    storageState: { cookies: [{ name: 'skip-intro', value: '1', domain: 'localhost', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && node dist/BookingCabins/server/server.mjs',
    url: `http://localhost:${PORT}/api/availability`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      // Angular randează pe server doar pentru hosturile listate (vezi security.allowedHosts în angular.json)
      NG_ALLOWED_HOSTS: 'localhost',
      APP_URL: `http://localhost:${PORT}`,
      DATABASE_PATH: process.env['E2E_DB'],
      ADMIN_EMAIL: ADMIN.email,
      ADMIN_PASSWORD: ADMIN.password,
      SIMULATE_PAYMENTS: 'true',
      // Goale, ca un .env local să nu încaseze sau să trimită ceva prin conturile tale
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      // Gol, ca un .env local să nu trimită emailuri de test prin SMTP-ul tău
      SMTP_URL: '',
      // Linkurile iCal de export au nevoie de cheie; fără importuri, ca un .env local să nu citească calendarele tale reale
      // Limitele de încercări sunt pe IP: fiecare fișier de test se prezintă cu alt IP (X-Forwarded-For), ca să nu se adune între ele
      TRUST_PROXY: '1',
      ICAL_SECRET: 'cheie-e2e-pentru-ical',
      ICAL_IMPORT_CABANA_1: '',
      ICAL_IMPORT_CABANA_2: '',
      ICAL_IMPORT_CABANA_3: '',
    },
  },
});
