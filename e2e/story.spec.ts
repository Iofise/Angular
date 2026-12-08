import { expect, type Page, test } from '@playwright/test';

/** Drumul din capul paginii: derularea derulează filmul; cu „reducerea mișcării” rămâne doar primul cadru, ca poză. */

const story = (page: Page) => page.locator('app-cabin-story');

/** Derulează până la fracțiunea `f` din film (0–1); între 1 și 2 filmul se strânge spre mijlocul de sus. */
async function scrollStory(page: Page, f: number) {
  await story(page).evaluate((el, f) => {
    const box = el.getBoundingClientRect();
    const screen = el.querySelector<HTMLElement>('.stage')!.offsetHeight;
    const shrink = 1.6 * screen; // SHRINK din cabin-story.component.ts
    const film = box.height - screen - shrink;
    window.scrollTo({ top: window.scrollY + box.top + film * Math.min(f, 1) + shrink * Math.max(0, f - 1), behavior: 'instant' });
  }, f);
}

/** Cât din film s-a derulat (0–1), după ce filmul are primul cadru. */
const played = (page: Page) => story(page).locator('video').evaluate((v: HTMLVideoElement) =>
  v.readyState >= 2 && !v.seeking ? v.currentTime / v.duration : -1);

test('derularea derulează filmul și schimbă legenda', async ({ page }) => {
  await page.goto('/landing');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Filmul se descarcă abia la prima derulare
  await expect(story(page).locator('video')).not.toHaveAttribute('src');

  // Legenda se schimbă fix pe tăietura dintre grădină și fața cabanei (6,46 s din 20)
  await scrollStory(page, 0.3);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('O grădină pentru trei cabane');

  await scrollStory(page, 0.45);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('Intri singur, la ora ta');
  await expect.poll(() => played(page)).toBeCloseTo(0.45, 1);
  // Titlul paginii nu mai stă peste scenă și nu mai primește focus
  await expect(page.getByRole('button', { name: 'Vezi cabanele' })).toBeHidden();

  // Și înapoi: filmul merge în ambele sensuri
  await scrollStory(page, 0.1);
  await expect.poll(() => played(page)).toBeCloseTo(0.1, 1);

  await scrollStory(page, 1);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('Dormitorul de sub acoperiș');
  await expect.poll(() => played(page)).toBeCloseTo(1, 1);

  // Apoi filmul se strânge spre mijlocul de sus, fără legendă, iar cabanele urcă de dedesubt
  await scrollStory(page, 1.5);
  await expect(story(page).locator('.steps li.on')).toHaveCount(0);
  await expect(page.locator('#preturi')).toBeInViewport();
  const clip = await story(page).locator('.stage').evaluate(el => getComputedStyle(el).clipPath);
  expect(clip).toMatch(/^inset\(/);
  expect(clip).not.toBe('inset(0px round 0px)');

  // Puțin înainte de capăt (unde se oprește un salt din meniu) scena a dispărut de tot și nu mai prinde clicurile
  // de deasupra cabanelor; nici nu lărgește pagina
  await scrollStory(page, 1.95);
  await expect(story(page).locator('.stage')).toBeHidden();
  await expect(page.locator('#preturi')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('după ce scena a trecut de tot, derularea înapoi o pornește iar de unde trebuie', async ({ page }) => {
  await page.goto('/landing');
  await scrollStory(page, 2);
  // Mult sub scenă: aici derularea nu mai trece prin ea
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await scrollStory(page, 0.45);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('Intri singur, la ora ta');
  await expect.poll(() => played(page)).toBeCloseTo(0.45, 1);
});

test('pozele cardului cabanei se descarcă abia când ajungi lângă ele, nu la încărcarea paginii', async ({ page }) => {
  await page.goto('/landing');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const loaded = (page: Page) => page.locator('app-cabin-card .slide img').evaluateAll(imgs =>
    imgs.filter(img => (img as HTMLImageElement).naturalWidth > 0).length);
  expect(await loaded(page)).toBe(0);

  await scrollStory(page, 2);
  await expect.poll(() => loaded(page)).toBeGreaterThan(0);
});

test('după film, săgețile galeriei cabanei primesc clicul (scena nu mai stă peste ele)', async ({ page }) => {
  await page.goto('/landing');
  await scrollStory(page, 2);
  const card = page.locator('app-cabin-card');
  await card.locator('.nav.next').click();
  await expect.poll(() => card.locator('.strip').evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
});

test('cardul cabanei: încăperile sar la pozele lor, un clic pe poză duce în galerie la încăpere, iar „Înapoi” revine la card', async ({ page }) => {
  await page.goto('/landing');
  await scrollStory(page, 2);
  const card = page.locator('app-cabin-card');
  await expect(card.locator('.rooms button.on')).toHaveText('Exteriorul');
  await card.getByRole('button', { name: 'Dormitorul' }).click();
  await expect(card.getByRole('button', { name: 'Dormitorul' })).toHaveAttribute('aria-pressed', 'true');
  // Saltul între încăperi are mișcare, ca pasul cu săgeata: poza nouă intră animată (WAAPI), nu apare brusc
  const arrived = await card.locator('.strip').evaluate(el => {
    const img = el.children[Math.round(el.scrollLeft / el.getBoundingClientRect().width)].querySelector('img')!;
    return img.getAnimations().filter(a => !(a instanceof CSSAnimation)).length;
  });
  expect(arrived).toBeGreaterThan(0);

  // Fără zoom direct: poza din față deschide galeria, la încăperea ei
  const bed = card.locator('.slide[href="/galerie#dormitorul"]').first();
  await expect(bed).toBeInViewport();
  await bed.click();
  await expect(page).toHaveURL(/\/galerie#dormitorul$/);
  await expect(page.locator('#dormitorul h2')).toBeInViewport();

  await page.goBack();
  await expect(page.locator('#preturi')).toBeInViewport();
  await expect(card.getByRole('link', { name: 'Toate cele 26 de fotografii' })).toHaveAttribute('href', '/galerie');
});

test('galeria foto: o poză din mijloc se deschide pe tot ecranul la ea, iar săgețile trec mai departe prin toate', async ({ page }) => {
  await page.goto('/galerie');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Galerie foto');
  await page.getByRole('button', { name: 'Masa, bucătăria și scara roșie spre dormitor' }).click();

  const viewer = page.getByRole('dialog');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.viewer-count')).toHaveText('14 / 26');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.viewer-count')).toHaveText('15 / 26');
  await expect(viewer.locator('figure').nth(14).locator('img')).toHaveAttribute('src', '/images/gallery/14.webp');

  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();

  // Încăperile de sus sar la pozele lor
  await page.locator('.rooms').getByRole('button', { name: 'Baia' }).click();
  await expect(page.locator('#baia h2')).toBeInViewport();
});

test('galeria foto: un clic pe o încăpere derulează lin până la ea, nu sare; cu mișcare redusă sare', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/galerie');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // Notează poziția la fiecare cadru, de la clic până se oprește: lin înseamnă că apar poziții intermediare
  const positions = () => page.evaluate(async () => {
    const seen: number[] = [];
    await new Promise<void>(resolve => {
      let still = 0, last = -1;
      const tick = () => {
        seen.push(Math.round(scrollY));
        still = scrollY === last ? still + 1 : 0;
        last = scrollY;
        if (still > 20) resolve(); else requestAnimationFrame(tick);
      };
      document.querySelector<HTMLButtonElement>('.rooms button:last-child')!.click();
      requestAnimationFrame(tick);
    });
    return seen;
  });

  const seen = await positions();
  const end = seen[seen.length - 1];
  expect(end).toBeGreaterThan(400);
  expect(seen.filter(y => y > 50 && y < end - 50).length, 'poziții intermediare').toBeGreaterThan(5);
  await expect(page.locator('.rooms button:last-child')).toHaveCount(1);
  await expect(page.locator('main section.group').last().locator('h2')).toBeInViewport();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => scrollTo(0, 0));
  const jumped = await positions();
  expect(jumped.filter(y => y > 50 && y < jumped[jumped.length - 1] - 50).length, 'cu mișcare redusă').toBeLessThanOrEqual(1);
});

test('cu reducerea mișcării: o singură poză, fără film, toate legendele la vedere', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const photos = new Set<string>();
  page.on('request', r => { if (r.url().includes('/images/story/')) photos.add(new URL(r.url()).pathname); });

  await page.goto('/landing');
  await page.waitForLoadState('networkidle');

  const opacities = await story(page).locator('.steps li').evaluateAll(els => els.map(el => getComputedStyle(el).opacity));
  expect(opacities).toEqual(['1', '1', '1', '1']);
  expect([...photos]).toEqual(['/images/story/walk-start.webp']);
  // Fără derulare legată de scenă, secțiunea are înălțimea conținutului, nu patru ecrane
  const height = await story(page).evaluate(el => el.getBoundingClientRect().height / window.innerHeight);
  expect(height).toBeLessThan(2);
});
