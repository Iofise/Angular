import { expect, test } from '@playwright/test';

import { ADMIN } from './accounts';
import { audit, iso, signUpClient } from './helpers';

test.use({ extraHTTPHeaders: { 'X-Forwarded-For': '10.0.0.2' } });

/** Traducerile lipsă se anunță în consolă (`[i18n] lipsește traducerea`): testul urmărește asta pe paginile vizitate. */
function collectMissing(page: import('@playwright/test').Page): string[] {
  const missing: string[] = [];
  page.on('console', msg => { if (msg.text().includes('[i18n]')) missing.push(msg.text()); });
  return missing;
}

test('landing în engleză: limba, prețurile în euro, alegerea se păstrează și pagina trece de axe', async ({ page }) => {
  const missing = collectMissing(page);
  await page.goto('/landing');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');

  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Three cabins at the edge of the forest, in the Carpathians');
  await expect(page.locator('.hero-facts')).toContainText(/from 640 RON \(≈ €128\)/);
  await expect(page.locator('app-cabin-card').first()).toContainText('Book');
  await audit(page, 'landing EN');

  // Alegerea e în cookie: rămâne după reîncărcare și o vede și serverul
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Three cabins at the edge of the forest, in the Carpathians');

  await page.getByRole('button', { name: 'Română' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trei cabane la marginea pădurii, în Carpați');
  expect(missing).toEqual([]);
});

test('paginile de cont în engleză, mesajele serverului în engleză, panoul de administrare rămâne în română', async ({ page }) => {
  const missing = collectMissing(page);
  await page.goto('/landing');
  await page.getByRole('button', { name: 'English' }).click();

  for (const [path, heading] of [['/login', 'Welcome back'], ['/register', 'Create your account'], ['/forgot-password', 'Forgot your password?'], ['/nu-exista', 'Page not found']]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await audit(page, `${path} EN`);
  }

  // Eroarea vine de la server, în engleză
  await page.goto('/login');
  await page.locator('[formcontrolname=email]').fill('nimeni@bookingcabins.test');
  await page.locator('[formcontrolname=password]').fill('Gresita#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Incorrect email or password.')).toBeVisible();

  // Contul clientului: rezervare, stări, fereastra de plată
  await signUpClient(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome, Ana');
  const booked = await page.request.post('/api/reservations', {
    data: { cabinType: 'Tiny House', checkIn: iso(60), checkOut: iso(62), guests: 2, phone: '0722 123 456' },
  });
  expect(booked.status()).toBe(201);
  const tooShort = await page.request.post('/api/reservations', {
    data: { cabinType: 'Tiny House', checkIn: iso(70), checkOut: iso(71), guests: 2, phone: '0722 123 456' },
  });
  expect((await tooShort.json()).message).toBe('The minimum stay is 2 nights.');

  await page.goto('/client');
  const row = page.locator('tr.ant-table-row', { hasText: 'Tiny House' });
  await expect(row).toContainText('Pending');
  await expect(row).toContainText('Unpaid');
  await expect(row).toContainText(/RON \(≈ €/);
  await row.getByRole('button', { name: 'Deposit', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Pay the deposit');
  await expect(page.getByRole('dialog')).toContainText('euro amounts are approximate');
  await audit(page, 'payment dialog EN');
  await page.keyboard.press('Escape');

  // Alegerea perioadei din calendar: rezumatul și butoanele în engleză
  await page.goto('/client');
  await page.getByRole('button', { name: `Tiny House ${iso(10)}` }).click();
  await page.getByRole('button', { name: `Tiny House ${iso(12)}` }).click();
  await expect(page.locator('.summary-card')).toContainText(/3 nights/);
  await expect(page.locator('.summary-card')).toContainText('Pay on arrival');
  await expect(page.getByRole('button', { name: 'Continue to payment' })).toBeVisible();

  // Administratorul e un cont de lucru: panoul rămâne în română chiar dacă site-ul e în engleză
  await page.request.post('/api/auth/logout');
  await page.goto('/login');
  await page.locator('[formcontrolname=email]').fill(ADMIN.email);
  await page.locator('[formcontrolname=password]').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Toate rezervările' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');

  expect(missing).toEqual([]);
});

test('calendar iCal: linkul de export al unei cabane apare în panou și răspunde doar cu cheia corectă', async ({ page, request }) => {
  await page.goto('/login');
  await page.locator('[formcontrolname=email]').fill(ADMIN.email);
  await page.locator('[formcontrolname=password]').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  // Încărcare completă a panoului cu site-ul ales în engleză: panoul rămâne în română
  await page.context().addCookies([{ name: 'lang', value: 'en', url: page.url() }]);
  await page.goto('/admin?tab=calendar');
  await expect(page.getByText('Calendar extern')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
  await expect(page.locator('.cal-legend')).toContainText('Liber');
  await audit(page, 'admin calendar și calendar extern');

  const link = page.getByLabel('Tiny House', { exact: true });
  await expect(link).toBeVisible();
  const url = await link.inputValue();
  expect(url).toMatch(/\/api\/ical\/tiny-house\.ics\?key=[0-9a-f]{32}$/);

  const feed = await request.get(url);
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toContain('text/calendar');
  expect(await feed.text()).toMatch(/^BEGIN:VCALENDAR\r\n/);
  expect((await request.get(url.replace(/key=.*/, 'key=gresit'))).status()).toBe(404);
});

test('fără derulare pe orizontală la lățimi între telefon și tabletă, în ambele limbi', async ({ page }) => {
  await signUpClient(page);
  for (const lang of ['ro', 'en']) {
    await page.context().addCookies([{ name: 'lang', value: lang, url: page.url() }]);
    for (const width of [481, 560, 640, 768]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/landing', '/client']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await page.waitForLoadState('networkidle');
        const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        expect.soft(scroll, `${path} la ${width}px în ${lang}`).toBeLessThanOrEqual(client);
      }
    }
  }
});
