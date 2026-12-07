import { expect, test } from '@playwright/test';

import { iso } from './helpers';

/** Secțiunea Cabane: mișcarea la derulare (doar cu suport, fără mișcare redusă și nu pe telefon), odometrul și dotările la hover. */

const motion = (page: import('@playwright/test').Page) => page.evaluate(() => ({
  card: getComputedStyle(document.querySelector('.cabin-card')!).animationName,
  title: getComputedStyle(document.querySelector('.cabins-head h2 span')!).animationName,
  ridge: getComputedStyle(document.querySelector('.cabins-head .ridge path')!).animationName,
  picker: getComputedStyle(document.querySelector('.stay-picker')!).animationName,
  photo: getComputedStyle(document.querySelector('.slide img')!).animationName,
}));

test('cabane: cardul, titlul, creasta, pozele și calendarul au mișcare la derulare pe desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  const m = await motion(page);
  expect(m.card).toMatch(/open$/);
  expect(m.title).toMatch(/lift$/);
  expect(m.ridge).toMatch(/draw$/);
  expect(m.picker).toMatch(/tilt-up$/);
  expect(m.photo).toMatch(/pan$/);

  // Cardul pornește închis în crestătură și se deschide pe măsură ce intră în ecran
  const card = page.locator('.cabin-card');
  await card.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 650, behavior: 'instant' }));
  await expect.poll(() => card.evaluate(el => getComputedStyle(el).clipPath)).toMatch(/^inset\(/);
  await card.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 120, behavior: 'instant' }));
  await expect.poll(() => card.evaluate(el => getComputedStyle(el).clipPath)).toBe('none');
});

test('cabane: cu mișcare redusă și pe telefon nu se mișcă nimic la derulare', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/landing');
  expect(Object.values(await motion(page))).toEqual(['none', 'none', 'none', 'none', 'none']);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(Object.values(await motion(page))).toEqual(['none', 'none', 'none', 'none', 'none']);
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
