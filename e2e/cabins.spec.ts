import { expect, test, type Page } from '@playwright/test';

import { ADMIN } from './accounts';
import { iso } from './helpers';

// Login-ul administratorului din test are limita lui de încercări, pe IP
test.use({ extraHTTPHeaders: { 'X-Forwarded-For': '10.0.0.4' } });

/** Pagina de aterizare: mișcarea la derulare (doar cu suport, fără mișcare redusă și nu pe telefon), odometrul, dotările la hover, scena „Despre”. */

/** Elementele care se mișcă la derulare, cu animația așteptată pe fiecare. */
const MOTION: Record<string, [selector: string, keyframes: string]> = {
  card: ['.cabin-card', 'open'],
  chip: ['.rooms button', 'chip'],
  specs: ['.cabin-specs div', 'slide-in'],
  photo: ['.slide img', 'pan'],
  titleCabins: ['#preturi .section-head h2 span', 'lift'],
  titleAmenities: ['#dotari .section-head h2 span', 'lift'],
  titleAbout: ['#despre .section-head h2 span', 'lift'],
  titleFaq: ['#intrebari .section-head h2 span', 'lift'],
  titleContact: ['#contact .section-head h2 span', 'lift'],
  ridge: ['.cabins-head .ridge path', 'draw'],
  picker: ['.stay-picker', 'tilt-up'],
  amenityPhoto: ['.amenity-visual', 'open-frame'],
  rules: ['.rules', 'tilt-up'],
  rule: ['.rules-grid > div', 'deal-in'],
  fan: ['.fan-card', 'fan-a'],
  caption: ['.fan-captions li', 'cap-a'],
  progress: ['.fan-progress i', 'fill'],
  chapter: ['.chapter', 'cap-a'],
  faqRow: ['.faq details', 'slide-r'],
  faqHelp: ['.faq-help', 'slide-l'],
  contactItem: ['.contact-item', 'slide-r'],
  contactIcon: ['.contact-item dt svg path', 'draw'],
  map: ['.map-card', 'tilt-up'],
  footerNav: ['.footer-nav button', 'deal-in'],
};

const names = (page: Page) => page.evaluate((all) => Object.fromEntries(
  Object.entries(all).map(([key, [sel]]) => [key, getComputedStyle(document.querySelector(sel)!).animationName]),
), MOTION);

test('pagina: fiecare secțiune are mișcare la derulare pe desktop, cu cheile animațiilor prefixate (și în build-ul de producție)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  const found = await names(page);
  // Prefixul componentei lipsește când `animation` e prima declarație din regulă și build-ul minifică: atunci animația nu pornește
  for (const [key, [, keyframes]] of Object.entries(MOTION)) {
    expect(found[key], key).toMatch(new RegExp(`^_ngcontent-[\\w-]+_${keyframes}$`));
  }

  // Cardul pornește închis în crestătură și se deschide pe măsură ce intră în ecran
  const card = page.locator('.cabin-card');
  await card.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 650, behavior: 'instant' }));
  await expect.poll(() => card.evaluate(el => getComputedStyle(el).clipPath)).toMatch(/^inset\(/);
  await card.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 120, behavior: 'instant' }));
  await expect.poll(() => card.evaluate(el => getComputedStyle(el).clipPath)).toBe('none');
});

test('despre: scena rămâne fixată cât derulezi, iar legenda și linia de progres urmează fotografiile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  // Cât derulezi cu scena fixată: înălțimea secțiunii minus un ecran
  const [top, distance] = await page.locator('#despre').evaluate(el => [el.getBoundingClientRect().top + window.scrollY, el.offsetHeight - window.innerHeight]);
  const goTo = (progress: number) => page.evaluate(([t, d, p]) => window.scrollTo({ top: t + p * d, behavior: 'instant' }), [top, distance, progress]);
  const stageTop = () => page.locator('.about-stage').evaluate(el => Math.round(el.getBoundingClientRect().top));
  const caption = () => page.evaluate(() => {
    const box = document.querySelector('.fan-captions')!.getBoundingClientRect();
    return [...document.querySelectorAll('.fan-captions li')]
      .find(li => { const r = li.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; })?.textContent?.trim();
  });
  // Paragraful de lângă poze: același schimb ca la legendă
  const chapter = () => page.evaluate(() => {
    const box = document.querySelector('.chapters')!.getBoundingClientRect();
    return [...document.querySelectorAll('.chapter')]
      .find(p => { const r = p.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; })?.textContent?.trim().slice(0, 12);
  });
  // Fotografia din față (z-index cel mai mare) trece pe rând de la prima la a treia
  const front = () => page.evaluate(() => {
    const z = [...document.querySelectorAll('.fan-card')].map(el => Number(getComputedStyle(el).zIndex));
    return z.indexOf(Math.max(...z)) + 1;
  });
  const filled = () => page.evaluate(() => {
    const bar = document.querySelector('.fan-progress i')!.getBoundingClientRect().width;
    return bar / document.querySelector('.fan-progress')!.getBoundingClientRect().width;
  });

  await goTo(0.04);
  expect(await stageTop()).toBe(0);
  await expect.poll(caption).toBe('Cabana, văzută dinspre potecă');
  await expect.poll(chapter).toBe('Afară, la po');
  await expect.poll(front).toBe(1);

  await goTo(0.5);
  expect(await stageTop()).toBe(0);
  await expect.poll(caption).toBe('Zona de zi, deschisă spre balcon');
  await expect.poll(chapter).toBe('Înăuntru, le');
  await expect.poll(front).toBe(2);
  await expect.poll(async () => Math.round((await filled()) * 10)).toBe(5);

  await goTo(0.96);
  await expect.poll(caption).toBe('Fațada de sticlă, seara');
  await expect.poll(chapter).toBe('Seara, lumin');
  await expect.poll(front).toBe(3);
  // Tot textul încape în ecran cât timp scena e fixată
  const fits = await page.evaluate(() => [...document.querySelectorAll('.about-text > *')]
    .every(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }));
  expect(fits).toBe(true);
  await expect.poll(async () => (await filled()) > 0.9).toBe(true);
});

test('despre: pe 1024×768 titlul, poza și textul încap în scena fixată', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/landing');
  const [top, distance] = await page.locator('#despre').evaluate(el => [el.getBoundingClientRect().top + window.scrollY, el.offsetHeight - window.innerHeight]);
  for (const progress of [0.1, 0.5, 0.9]) {
    await page.evaluate(([t, d, p]) => window.scrollTo({ top: t + p * d, behavior: 'instant' }), [top, distance, progress]);
    const inside = await page.evaluate(() => ['.section-head h2', '.about-fan', '.fan-captions', '.about-text > *']
      .flatMap(sel => [...document.querySelectorAll('#despre ' + sel)])
      .every(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }));
    expect(inside, `la ${progress}`).toBe(true);
  }
});

test('pagina: cu mișcare redusă și pe telefon nu se mișcă nimic la derulare, iar scena „Despre” nu mai stă fixată', async ({ page }) => {
  // Pe telefon evantaiul din „Despre” își păstrează mișcarea lui, legată de poziția lui pe ecran (nu și cu mișcare redusă)
  const motionless = async (keepFan = false) => Object.entries(await names(page)).filter(([key]) => !(keepFan && key === 'fan')).map(([, name]) => name);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  expect(new Set(await motionless())).toEqual(new Set(['none']));
  expect(await page.locator('.about-stage').evaluate(el => getComputedStyle(el).position)).toBe('static');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(new Set(await motionless(true))).toEqual(new Set(['none']));
  expect(await page.locator('.about-stage').evaluate(el => getComputedStyle(el).position)).toBe('static');
});

test('perioada aleasă: totalul rămâne text citibil, iar cifrele sunt doar decor', async ({ page }) => {
  await page.goto('/landing');
  await page.getByRole('button', { name: `Cabana ${iso(8)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana ${iso(11)}`, exact: true }).click();
  const total = page.locator('.stay-total');
  await expect(total).toContainText('2.394 lei');
  // Coloanele cu cifre nu se citesc cu cititorul de ecran
  expect(await total.locator('app-odometer .odo').getAttribute('aria-hidden')).toBe('true');
  await expect(total.locator('app-odometer .sr-only')).toHaveText('2.394');
});

test('dotări: un grup se deschide când cursorul se oprește pe el, și la clic sau tastatură', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  const rows = page.locator('.amenity-row');
  await rows.first().scrollIntoViewIfNeeded();
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true');

  await rows.nth(2).hover();
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.nth(2).getByText('Grătar și masă afară')).toBeVisible();
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'false');

  // Cursorul trecut în grabă peste rândul din mijloc nu-l deschide
  await rows.first().hover();
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true');
  await rows.nth(3).click();
  await expect(rows.nth(3)).toHaveAttribute('aria-expanded', 'true');

  // Rândul pe care e cursorul rămâne sub el când se deschide: înălțimea listei nu se schimbă
  const heights = [];
  for (const i of [0, 2, 4]) {
    await rows.nth(i).hover();
    await expect(rows.nth(i)).toHaveAttribute('aria-expanded', 'true');
    heights.push(await page.locator('.amenity-list').evaluate(el => Math.round(el.getBoundingClientRect().height)));
  }
  expect(new Set(heights).size).toBe(1);
});

test('întrebări: răspunsul se deschide, iar „Mergi la contact” duce la secțiunea de contact', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  const first = page.locator('.faq details').first();
  await first.locator('summary').click();
  await expect(first).toHaveAttribute('open', '');
  await expect(first.locator('p').first()).toBeVisible();
  // Răspunsurile sunt mai lungi, pe paragrafe, iar lista are șase întrebări
  expect(await first.locator('p').count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.faq details')).toHaveCount(6);
  await expect(page.getByText('Pot rezerva fără cont?')).toBeVisible();

  await page.getByRole('button', { name: 'Mergi la contact' }).click();
  await expect.poll(() => page.locator('#contact .section-head').evaluate(el => Math.round(el.getBoundingClientRect().top))).toBeLessThan(200);
});

test('dotări: fiecare grup are pictogramă, fără număr, fără legendă pe poză și fără link spre galerie; regulile au pictograme', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  const rows = page.locator('.amenity-row');
  await expect(rows).toHaveCount(5);
  for (let i = 0; i < 5; i++) {
    await expect(rows.nth(i).locator('.row-icon')).toBeVisible();
    await rows.nth(i).hover();
    await expect(rows.nth(i).locator('.row-items li').first()).toBeVisible();
  }
  await expect(page.locator('.row-count, .visual-name, .visual-link')).toHaveCount(0);
  await expect(page.locator('.rules-grid > div svg')).toHaveCount(6);
  await expect(page.locator('.amenity-visual').getByRole('link')).toHaveCount(0);
});

test('calendar: arată ca un calendar, cu luni, zile ale săptămânii, azi, bandă pentru perioada aleasă și răsfoire pe luni', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/landing');
  const picker = page.locator('#perioada');
  const cell = (days: number) => picker.getByRole('button', { name: `Cabana ${iso(days)}`, exact: true });

  await expect(picker.locator('.month')).toHaveCount(2);
  await expect(picker.locator('.month-title').first()).toHaveText(/^\p{Lu}\p{L}+ \d{4}$/u);
  await expect(picker.locator('thead th').first()).toContainText('luni');
  await expect(picker.locator('.month').first().locator('thead th')).toHaveCount(7);
  await expect(picker.locator('.cell.is-today')).toHaveAttribute('aria-label', `Cabana ${iso(0)}`);
  await expect(picker.locator('.cell.is-today')).toHaveAttribute('aria-current', 'date');
  // Zilele trecute nu se pot alege (în afară de azi, care e în ziua curentă)
  await expect(cell(0)).toBeEnabled();

  // Prima noapte, apoi ultima: banda se întinde între ele
  await cell(8).click();
  await cell(10).click();
  await expect(cell(8)).toHaveClass(/state-start/);
  await expect(cell(9)).toHaveClass(/state-mid/);
  await expect(cell(10)).toHaveClass(/state-end/);
  await expect(cell(8)).toHaveAttribute('aria-pressed', 'true');

  // Pe luni: înapoi nu se poate de la luna curentă; înainte arată luna următoare ca primă
  const firstTitle = () => picker.locator('.month-title').first().textContent();
  const before = await firstTitle();
  await expect(picker.getByRole('button', { name: 'Luna anterioară' })).toBeDisabled();
  await picker.getByRole('button', { name: 'Luna următoare' }).click();
  await expect.poll(firstTitle).not.toBe(before);
  await expect(picker.getByRole('button', { name: 'Luna anterioară' })).toBeEnabled();
  await picker.getByRole('button', { name: 'Luna anterioară' }).click();
  await expect.poll(firstTitle).toBe(before);
  // Perioada aleasă a rămas
  await expect(cell(9)).toHaveClass(/state-mid/);
});

test('calendar: pe telefon se vede o singură lună, cu aceleași săgeți', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/landing');
  const picker = page.locator('#perioada');
  await expect(picker.locator('.month:visible')).toHaveCount(1);
  await expect(picker.getByRole('button', { name: 'Luna anterioară' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Luna următoare' })).toBeVisible();
  // Celulele au înălțimea de 44px
  const height = await picker.locator('.cell:not([disabled])').first().evaluate(el => el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(44);
});

test('calendar: a doua zi aleasă e ziua plecării, deci 24 → 26 sunt două nopți, iar noaptea de 26 rămâne liberă', async ({ page, request }) => {
  await page.goto('/landing');
  const picker = page.locator('#perioada');
  const cell = (days: number) => picker.getByRole('button', { name: `Cabana ${iso(days)}`, exact: true });

  await cell(8).click();
  await expect(page.locator('.cal-lead')).toContainText('ziua plecării');
  // O singură noapte nu ajunge (minim 2): ziua de după sosire reia selecția de la ea
  await cell(9).click();
  await cell(11).click();
  await expect(page.locator('.stay-total')).toContainText('1.596 lei');
  await expect(cell(9)).toHaveClass(/state-start/);
  await expect(cell(10)).toHaveClass(/state-mid/);
  await expect(cell(11)).toHaveClass(/state-end/);

  // Pe ziua plecării începe alt sejur (cele trei cabane ocupate din 20 în 22): se poate pleca pe 20, dar nu mai departe
  await request.post('/api/auth/login', { data: { email: ADMIN.email, password: ADMIN.password } });
  for (const n of [1, 2, 3]) {
    const blocked = await request.post('/api/admin/reservations', {
      data: { clientName: 'Telefon', cabinType: `Cabana ${n}`, checkIn: iso(20), checkOut: iso(22), guests: 2, price: 1, status: 'Confirmat' },
    });
    expect(blocked.status()).toBe(201);
  }
  await page.reload();
  await cell(18).click();
  await expect(cell(20)).toHaveClass(/state-busy/);
  await expect(cell(20)).toBeEnabled();
  await expect(cell(21)).toBeDisabled();
  await cell(20).click();
  await expect(page.locator('.stay-total')).toContainText('1.596 lei');
  await expect(cell(20)).toHaveClass(/state-end/);
});
