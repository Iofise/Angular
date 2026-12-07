import { expect, test } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';

import { ADMIN, CLIENT_PASSWORD } from './accounts';
import { signUpClient } from './helpers';

test.use({ extraHTTPHeaders: { 'X-Forwarded-For': '10.0.0.3' } });

/** Data de peste `days` zile, în formatul folosit de calendar (ora locală). */
function iso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('client: înregistrare, rezervare cu telefon, avans; admin: vede rezervarea; rol falsificat: refuzat', async ({ page }) => {
  const email = `ana-${Date.now()}@bookingcabins.test`;

  // Înregistrare
  await page.goto('/register');
  await page.locator('[formcontrolname=firstName]').fill('Ana');
  await page.locator('[formcontrolname=lastName]').fill('Booking');
  await page.locator('[formcontrolname=email]').fill(email);
  await page.locator('[formcontrolname=password]').fill(CLIENT_PASSWORD);
  await page.locator('[formcontrolname=confirmPassword]').fill(CLIENT_PASSWORD);
  await page.getByRole('button', { name: 'Creează contul' }).click();
  await expect(page).toHaveURL(/\/login$/);

  // Linkul din email e acoperit de testele API; aici marcăm adresa drept confirmată direct în baza de test
  const db = new DatabaseSync(process.env['E2E_DB']!);
  db.prepare('UPDATE users SET emailVerifiedAt = ? WHERE email = ?').run(new Date().toISOString(), email);
  db.close();

  // Autentificare
  await page.locator('[formcontrolname=email]').fill(email);
  await page.locator('[formcontrolname=password]').fill(CLIENT_PASSWORD);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/client$/);

  // Rezervare: două nopți în calendar, telefon, plata la sosire
  await page.getByRole('button', { name: `Cabana A-frame ${iso(3)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana A-frame ${iso(4)}`, exact: true }).click();
  await page.getByLabel('Telefon').fill('0722 123 456');
  await page.getByRole('button', { name: /Plata la sosire/ }).click();
  await page.getByRole('button', { name: 'Trimite cererea' }).click();

  // Rândul din istoric arată cabana primită (prima liberă), nu tipul ales în calendar
  const row = page.locator('tr.ant-table-row', { hasText: /Cabana [123]/ });
  await expect(row).toContainText('În Așteptare');

  // Avansul: suma o stabilește serverul
  await row.getByRole('button', { name: 'Avans', exact: true }).click();
  await page.getByRole('button', { name: /^Plătește/ }).click();
  await expect(page.getByText(/Avans de \d+ lei înregistrat/)).toBeVisible();
  await expect(row).toContainText('Avans achitat');

  // Un rol și un token falsificate în browser nu deschid nimic: decide serverul
  await page.evaluate(() => {
    localStorage.setItem('userRole', 'admin');
    localStorage.setItem('token', 'token-master-admin');
  });
  expect(await page.evaluate(async () => (await fetch('/api/admin/reservations')).status)).toBe(403);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/client$/);

  // Adminul vede rezervarea, cu telefonul clientului
  await page.getByRole('button', { name: 'Deconectare' }).click();
  await expect(page).toHaveURL(/\/landing$/);

  await page.goto('/login');
  await page.locator('[formcontrolname=email]').fill(ADMIN.email);
  await page.locator('[formcontrolname=password]').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const adminRow = page.locator('tr.ant-table-row', { hasText: 'Ana Booking' });
  await expect(adminRow).toContainText(/Cabana [123]/);
  await expect(adminRow.getByRole('link', { name: '0722123456' })).toBeVisible();
  await expect(adminRow).toContainText('Avans achitat');
});

test('vizitator: vede zilele libere și prețul fără cont, iar dacă intră în cont perioada e deja aleasă', async ({ page }) => {
  await page.goto('/landing');
  await page.getByRole('button', { name: `Cabana A-frame ${iso(8)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana A-frame ${iso(9)}`, exact: true }).click();
  await expect(page.locator('.stay-total')).toContainText('2.000 lei');

  // Fără cont rezervarea continuă direct; de acolo se poate intra în cont cu aceeași perioadă
  await page.getByRole('button', { name: 'Continuă rezervarea' }).click();
  await expect(page).toHaveURL(/\/rezervare$/);
  await expect(page.locator('.summary-total')).toContainText('2.000 lei');
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/login/);
  await signUpClient(page);

  // Calendarul contului pornește cu aceleași nopți și același total
  await expect(page.locator('.summary-total')).toContainText('2.000 lei');
  await expect(page.getByRole('button', { name: `Cabana A-frame ${iso(8)}`, exact: true })).toHaveClass(/state-start/);
});

test('oaspete fără cont: cere, primește linkul, plătește avansul și anulează din link', async ({ page }) => {
  await page.goto('/landing');
  await page.getByRole('button', { name: `Cabana A-frame ${iso(11)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana A-frame ${iso(12)}`, exact: true }).click();
  await page.getByRole('button', { name: 'Continuă rezervarea' }).click();
  await expect(page).toHaveURL(/\/rezervare$/);

  // Fără nume, cardul nu trimite nimic și duce cursorul în câmp
  await page.getByRole('button', { name: /Plata la sosire/ }).click();
  await page.getByRole('button', { name: 'Trimite cererea' }).click();
  await expect(page.getByLabel('Nume')).toBeFocused();

  await page.getByLabel('Nume').fill('Ioana Oaspete');
  await page.getByLabel('Email').fill(`oaspete-${Date.now()}@bookingcabins.test`);
  await page.getByLabel('Telefon').fill('0722 123 456');
  await page.getByRole('button', { name: 'Trimite cererea' }).click();

  // Pagina din link: perioada, suma, starea; prețul l-a pus serverul
  await expect(page).toHaveURL(/\/rezervare\/[\w-]{43}$/);
  const link = page.url();
  await expect(page.getByText('În Așteptare')).toBeVisible();
  // Fără avans, cererea își ține zilele o oră și pagina spune până la ce oră
  await expect(page.getByText(/își ține zilele până la \d{2}:\d{2}/)).toBeVisible();
  await expect(page.locator('.money-due')).toContainText('2.000 lei');

  await page.getByRole('button', { name: /Plătește avansul/ }).click();
  await expect(page.getByText(/Avans de 600 lei înregistrat/)).toBeVisible();
  await expect(page.locator('.money-due')).toContainText('1.400 lei');

  // Linkul deschis din nou (ca din email) arată aceeași rezervare; un link greșit nu arată nimic
  await page.goto(link);
  await expect(page.locator('.money-due')).toContainText('1.400 lei');
  await page.getByRole('button', { name: 'Anulează cererea' }).click();
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('Anulat', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anulează cererea' })).toHaveCount(0);

  await page.goto('/rezervare/link-gresit');
  await expect(page.getByRole('heading', { name: 'Nu găsim rezervarea' })).toBeVisible();
});

test('oaspete fără cont, varianta implicită: avansul se plătește direct din formular și omul ajunge pe pagina rezervării', async ({ page }) => {
  await page.goto('/landing');
  await page.getByRole('button', { name: `Cabana A-frame ${iso(5)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana A-frame ${iso(6)}`, exact: true }).click();
  await page.getByRole('button', { name: 'Continuă rezervarea' }).click();
  await expect(page).toHaveURL(/\/rezervare$/);

  await page.getByLabel('Nume').fill('Mihai Oaspete');
  await page.getByLabel('Email').fill(`avans-${Date.now()}@bookingcabins.test`);
  await page.getByLabel('Telefon').fill('0722 123 456');
  await page.getByRole('button', { name: 'Continuă spre plată' }).click();

  await expect(page).toHaveURL(/\/rezervare\/[\w-]{43}$/);
  await expect(page.getByText(/Avans de 600 lei înregistrat/)).toBeVisible();
  await expect(page.locator('.money-due')).toContainText('1.400 lei');

  // Înapoi nu mai duce la formularul completat (cererea nu se poate trimite de două ori din greșeală)
  await page.goBack();
  await expect(page).toHaveURL(/\/landing/);
});

test('oaspete fără cont: după o oră fără avans cererea expiră, iar pagina ei o arată și duce la o cerere nouă', async ({ page }) => {
  await page.goto('/landing');
  await page.getByRole('button', { name: `Cabana A-frame ${iso(12)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana A-frame ${iso(13)}`, exact: true }).click();
  await page.getByRole('button', { name: 'Continuă rezervarea' }).click();
  await page.getByLabel('Nume').fill('Elena Oaspete');
  await page.getByLabel('Email').fill(`expira-${Date.now()}@bookingcabins.test`);
  await page.getByLabel('Telefon').fill('0722 123 456');
  await page.getByRole('button', { name: /Plata la sosire/ }).click();
  await page.getByRole('button', { name: 'Trimite cererea' }).click();
  await expect(page).toHaveURL(/\/rezervare\/[\w-]{43}$/);

  // A trecut ora: același lucru ca după 60 de minute, prin baza de test
  const db = new DatabaseSync(process.env['E2E_DB']!);
  db.prepare('UPDATE reservations SET holdUntil = ? WHERE clientName = ?').run(new Date(Date.now() - 1000).toISOString(), 'Elena Oaspete');
  db.close();

  await page.reload();
  await expect(page.getByText(/Cererea a expirat/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anulează cererea' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Cerere nouă' }).click();
  await expect(page).toHaveURL(/\/rezervare$/);
});
