import { expect, test, type Page } from '@playwright/test';

/** Desenele fine de pe linia de sub titlurile secțiunilor (Dotări, De ce arată locul așa, Întrebări, Cum ne găsești): decor, din aceeași familie cu creasta. */

const motifs = (page: Page) => page.locator('.section-head > svg.motif');

for (const width of [800, 1024, 1280]) {
  test(`desenele stau pe linia titlului, la dreapta lui, fără să-l atingă, la ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/landing');
    await expect(motifs(page)).toHaveCount(4);

    for (let i = 0; i < 4; i++) {
      const motif = motifs(page).nth(i);
      await expect(motif).toHaveAttribute('aria-hidden', 'true');
      await expect(motif).toHaveCSS('pointer-events', 'none');
      const { head, svg, touching, rightmost } = await motif.evaluate(el => {
        const section = el.closest('.section-head')!;
        const title = section.querySelector('h2 span')!.getBoundingClientRect();
        // Punctele de pe liniile desenului (brazii sunt câte o linie), în pixeli de ecran: câte cad în caseta titlului?
        // Ce iese din svg (la stânga, tăiat de `slice`) nu se vede, deci nu se numără
        const visibleFrom = el.getBoundingClientRect().left;
        let touching = 0, rightmost = 0;
        for (const path of el.querySelectorAll('path')) {
          const m = path.getScreenCTM()!;
          const length = path.getTotalLength();
          for (let k = 0; k <= 600; k++) {
            const p = path.getPointAtLength((length * k) / 600);
            const x = m.a * p.x + m.c * p.y + m.e, y = m.b * p.x + m.d * p.y + m.f;
            if (x < visibleFrom) continue;
            rightmost = Math.max(rightmost, x);
            if (x > title.left && x < title.right && y > title.top && y < title.bottom) touching++;
          }
        }
        return { head: section.getBoundingClientRect().toJSON(), svg: el.getBoundingClientRect().toJSON(), touching, rightmost };
      });
      // Sub titlu, pe linia lui: desenul se sprijină pe marginea de jos a antetului
      expect(Math.abs(svg.bottom - head.bottom)).toBeLessThanOrEqual(2);
      // Linia desenului nu trece prin titlu și nu iese din container
      expect(touching, `desenul ${i} la ${width}px`).toBe(0);
      expect(rightmost).toBeLessThanOrEqual(head.right + 1);
    }
  });
}

test('se desenează la derulare, ca creasta, și stau nemișcate cu mișcarea redusă', async ({ page }) => {
  await page.goto('/landing');
  const path = motifs(page).first().locator('path').first();
  expect(await path.evaluate(el => getComputedStyle(el).animationTimeline)).toContain('--head');
  expect(await path.evaluate(el => getComputedStyle(el).strokeDasharray)).toBe('1px');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await path.evaluate(el => getComputedStyle(el).strokeDasharray)).toBe('none');
});

test('în scena fixată de la „De ce arată locul așa”, desenul urmează cronologia scenei, nu pe a antetului', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/landing');
  const path = page.locator('.about-section .section-head > svg.motif path');
  expect(await path.evaluate(el => getComputedStyle(el).animationTimeline)).toContain('--stage');
});

test('desenele se trasează încet: pe un parcurs lung de derulare, ca să le poți urmări', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/landing');
  // Cât din parcursul cronologiei (în procente) ține desenarea; înainte ținea cam 40% la creastă și la desene
  const span = (selector: string) => page.locator(selector).first().evaluate(el => {
    const cs = getComputedStyle(el), pct = (v: string) => parseFloat(v.match(/([\d.]+)%/)![1]);
    return pct(cs.animationRangeEnd) - pct(cs.animationRangeStart);
  });
  for (const selector of ['.cabins-head .ridge path', '#dotari svg.motif path', '#intrebari .section-head svg.motif path', '#contact svg.motif path']) {
    expect(await span(selector), selector).toBeGreaterThanOrEqual(60);
  }
  // Brazii de la Dotări sunt câte o linie și cresc toți odată, pe același parcurs, cel mai lung dintre toate
  expect(await page.locator('#dotari svg.motif path').count()).toBeGreaterThan(1);
  expect(await span('#dotari svg.motif path')).toBeGreaterThanOrEqual(75);
  // Scena „De ce arată locul așa” stă fixată, cu o cronologie de 400vh: 28% sunt aproape 900 px de derulare
  expect(await span('.about-section svg.motif path')).toBeGreaterThanOrEqual(25);
  expect(await span('.faq-art path')).toBeGreaterThanOrEqual(45);
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('pe telefon desenele nu se văd (titlurile au nevoie de tot locul)', async ({ page }) => {
    await page.goto('/landing');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (let i = 0; i < 4; i++) await expect(motifs(page).nth(i)).toBeHidden();
  });
});

test.describe('desenul din coloana de ajutor de la Întrebări', () => {
  test('stă sub text, în coloana lui, lângă listă și nu o atinge, și se desenează la derulare', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto('/landing');
    const art = page.locator('.faq-art');
    await expect(art).toHaveAttribute('aria-hidden', 'true');
    await expect(art).toHaveCSS('pointer-events', 'none');
    const { artBox, linkBox, listBox } = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON();
      return { artBox: box('.faq-art'), linkBox: box('.faq-link'), listBox: box('.faq') };
    });
    expect(artBox.top).toBeGreaterThan(linkBox.bottom + 16);   // sub text, cu aer
    expect(artBox.right).toBeLessThan(listBox.left);           // coloana din stânga, nu peste listă
    expect(artBox.height).toBeGreaterThan(100);

    const path = art.locator('path');
    expect(await path.evaluate(el => getComputedStyle(el).animationTimeline)).toContain('--faq');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await path.evaluate(el => getComputedStyle(el).strokeDasharray)).toBe('none');
  });

  test('când coloana trece sub listă (900px și mai puțin), desenul dispare', async ({ page }) => {
    await page.setViewportSize({ width: 880, height: 900 });
    await page.goto('/landing');
    await expect(page.locator('.faq-art')).toBeHidden();
  });
});
