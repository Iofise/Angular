import { expect, test, type Page } from '@playwright/test';

/** Fotografiile stau în cadre de aceeași formă, ce contează din ele rămâne în cadru, iar nicio fotografie nu se repetă în site. */

test('pozele din cardul cabanei au același cadru și un zoom mic, ca să nu se taie ce e important', async ({ page }) => {
  await page.goto('/landing');
  const sizes = await page.locator('.cabin-card .slide').evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect();
    return `${Math.round(r.width)}x${Math.round(r.height)}`;
  }));
  expect(sizes.length).toBeGreaterThan(8);
  expect(new Set(sizes).size, 'toate cadrele au aceeași mărime').toBe(1);

  const scale = await page.locator('.cabin-card .slide img').first().evaluate(el => parseFloat(getComputedStyle(el).scale));
  expect(scale).toBeLessThanOrEqual(1.12);
});

test('la dotări fotografia stă în același cadru în picioare (4:5) lângă listă și deasupra ei', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/landing');
  const frame = () => page.locator('.amenity-visual').evaluate(el => { const r = el.getBoundingClientRect(); return { ratio: r.width / r.height, width: r.width }; });
  const stacked = await frame();
  expect(stacked.ratio).toBeCloseTo(0.8, 1);
  expect(stacked.width, 'pe tabletă cadrul nu se lățește peste 520px').toBeLessThanOrEqual(521);

  await page.setViewportSize({ width: 1280, height: 800 });
  const beside = await frame();
  expect(beside.ratio).toBeGreaterThan(0.7);
  expect(beside.ratio).toBeLessThan(0.95);
});

test('dormitorul și baia: patul sus și baia jos, fără să se calce', async ({ page }) => {
  for (const width of [1280, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/landing');
    await page.locator('.amenity-row').nth(1).click();
    const shown = () => page.locator('.amenity-visual img.on').evaluateAll((els: HTMLImageElement[]) =>
      els.filter(el => el.getBoundingClientRect().height > 0).map(el => ({ src: el.getAttribute('src'), ...el.getBoundingClientRect().toJSON() })));
    // Poza apare cu o mică animație de mărime: așteptăm să se așeze
    await expect.poll(async () => {
      const [bed, bath] = await shown();
      return !!bed && !!bath && bed.bottom <= bath.top + 0.5;
    }, { message: `la ${width}px baia începe sub pat` }).toBe(true);
    const [bed, bath] = await shown();
    expect(bed.src).toMatch(/gallery\/17\.webp$/);
    expect(bath.src).toMatch(/gallery\/22\.webp$/);
    expect(bath.height / bed.height).toBeCloseTo(0.58, 1);
  }
});

test('zoomul fotografiilor de la dotări e mic', async ({ page }) => {
  await page.goto('/landing');
  const scale = await page.locator('.amenity-visual img').first().evaluate(el => parseFloat(getComputedStyle(el).scale));
  expect(scale).toBeLessThanOrEqual(1.1);
});

test('în evantai, zona de zi are centrul pe scaunul suspendat și canapea, nu pe mijlocul pozei', async ({ page }) => {
  await page.goto('/landing');
  const pos = await page.locator('.fan-card[src$="gallery/10.webp"]').evaluate(el => getComputedStyle(el).objectPosition);
  const x = parseFloat(pos.split(' ')[0]);
  expect(x).toBeLessThan(45);
  expect(x).toBeGreaterThan(20);
});

/** Numerele fotografiilor din galerie care se văd pe pagină: în <img> și ca fundal (fotografia paginilor de cont și a paginii 404) */
const photosOn = async (page: Page, url: string): Promise<string[]> => {
  await page.goto(url);
  return page.evaluate(() => {
    const found: string[] = [];
    const take = (value: string | null) => {
      for (const m of (value ?? '').matchAll(/gallery\/(\d+)(?:-sm)?\.webp/g)) found.push(m[1]);
    };
    document.querySelectorAll('img').forEach(img => take(img.getAttribute('src')));
    for (const [selector, pseudo] of [['.auth-visual', '::before'], ['.nf-wrap', null]] as const) {
      const el = document.querySelector(selector);
      if (el) take(getComputedStyle(el, pseudo).backgroundImage);
    }
    return found;
  });
};

test('nicio fotografie nu se repetă în site: nici în două secțiuni, nici pe două pagini', async ({ page }) => {
  const pages = ['/landing', '/login', '/register', '/forgot-password', '/nu-exista'];
  const all: { url: string; photo: string }[] = [];
  for (const url of pages) for (const photo of await photosOn(page, url)) all.push({ url, photo });

  const seen = new Map<string, string>();
  for (const { url, photo } of all) {
    expect(seen.has(photo), `fotografia ${photo} din ${url} apare și în ${seen.get(photo)}`).toBe(false);
    seen.set(photo, url);
  }
  // Fiecare pagină își are fotografia (altfel testul n-ar vedea nimic)
  for (const url of pages.slice(1)) expect(all.filter(p => p.url === url).length, url).toBe(1);
  expect(all.filter(p => p.url === '/landing').length).toBeGreaterThan(15);
});
