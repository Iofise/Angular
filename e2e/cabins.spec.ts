import { expect, test, type Page } from '@playwright/test';

import { iso } from './helpers';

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
  more: ['.about-text .more', 'wipe'],
  faqRow: ['.faq details', 'slide-r'],
  faqHelp: ['.faq-help', 'slide-l'],
  contactItem: ['.contact-item', 'slide-r'],
  contactIcon: ['.contact-item dt svg path', 'draw'],
  map: ['.map-panel', 'open-frame'],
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
  const top = await page.locator('#despre').evaluate(el => el.getBoundingClientRect().top + window.scrollY);
  const goTo = (progress: number) => page.evaluate(([t, p]) => window.scrollTo({ top: t + p * 1120, behavior: 'instant' }), [top, progress]);
  const stageTop = () => page.locator('.about-stage').evaluate(el => Math.round(el.getBoundingClientRect().top));
  const caption = () => page.evaluate(() => {
    const box = document.querySelector('.fan-captions')!.getBoundingClientRect();
    return [...document.querySelectorAll('.fan-captions li')]
      .find(li => { const r = li.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; })?.textContent?.trim();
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
  await expect.poll(caption).toBe('Cabana A-frame, văzută dinspre potecă');
  await expect.poll(front).toBe(1);

  await goTo(0.5);
  expect(await stageTop()).toBe(0);
  await expect.poll(caption).toBe('Zona de zi, deschisă spre balcon');
  await expect.poll(front).toBe(2);
  await expect.poll(async () => Math.round((await filled()) * 10)).toBe(5);

  await goTo(0.96);
  await expect.poll(caption).toBe('Fațada de sticlă, seara');
  await expect.poll(front).toBe(3);
  await expect.poll(async () => (await filled()) > 0.9).toBe(true);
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
  await page.getByRole('button', { name: `Cabana A-frame ${iso(8)}`, exact: true }).click();
  await page.getByRole('button', { name: `Cabana A-frame ${iso(10)}`, exact: true }).click();
  const total = page.locator('.stay-total');
  await expect(total).toContainText('3.000 lei');
  // Coloanele cu cifre nu se citesc cu cititorul de ecran
  expect(await total.locator('app-odometer .odo').getAttribute('aria-hidden')).toBe('true');
  await expect(total.locator('app-odometer .sr-only')).toHaveText('3.000');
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
  await expect(first.locator('p')).toBeVisible();

  await page.getByRole('button', { name: 'Mergi la contact' }).click();
  await expect.poll(() => page.locator('#contact .section-head').evaluate(el => Math.round(el.getBoundingClientRect().top))).toBeLessThan(200);
});
