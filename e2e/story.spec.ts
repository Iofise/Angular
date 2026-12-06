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

test('după film, săgețile galeriei cabanei primesc clicul (scena nu mai stă peste ele)', async ({ page }) => {
  await page.goto('/landing');
  await scrollStory(page, 2);
  const card = page.locator('app-cabin-card');
  await card.locator('.nav.next').click();
  await expect(card.locator('.dot').nth(1)).toHaveClass(/\bon\b/);
});

test('fotografiile cabanei pe tot ecranul: săgeți și taste, Esc închide și cardul rămâne la poza la care ai ajuns', async ({ page }) => {
  await page.goto('/landing');
  await scrollStory(page, 2);
  const card = page.locator('app-cabin-card');
  await card.getByRole('button', { name: 'Vezi fotografiile pe tot ecranul' }).click();

  const viewer = card.getByRole('dialog');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.viewer-count')).toHaveText('1 / 6');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.viewer-count')).toHaveText('2 / 6');
  await viewer.getByRole('button', { name: 'Imaginea următoare' }).click();
  await expect(viewer.locator('.viewer-count')).toHaveText('3 / 6');

  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(card.locator('.dot').nth(2)).toHaveClass(/\bon\b/);
});

test('galeria foto: o poză din mijloc se deschide pe tot ecranul la ea, iar săgețile trec mai departe prin toate', async ({ page }) => {
  await page.goto('/landing');
  const gallery = page.locator('#galerie');
  await gallery.getByRole('button', { name: 'Masa, bucătăria și scara roșie spre dormitor' }).click();

  const viewer = gallery.getByRole('dialog');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.viewer-count')).toHaveText('15 / 26');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('.viewer-count')).toHaveText('16 / 26');
  await expect(viewer.locator('figure').nth(15).locator('img')).toHaveAttribute('src', '/images/gallery/16.webp');

  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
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
