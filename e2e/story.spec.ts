import { expect, type Page, test } from '@playwright/test';

/** Drumul din capul paginii: derularea derulează filmul; cu „reducerea mișcării” rămâne doar primul cadru, ca poză. */

const story = (page: Page) => page.locator('app-cabin-story');

/** Derulează până la fracțiunea `f` din drumul pe care scena stă fixată. */
async function scrollStory(page: Page, f: number) {
  await story(page).evaluate((el, f) => {
    const box = el.getBoundingClientRect();
    const run = box.height - el.querySelector<HTMLElement>('.stage')!.offsetHeight;
    window.scrollTo({ top: window.scrollY + box.top + run * f, behavior: 'instant' });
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

  // După scenă urmează cabanele, iar scena nu lărgește pagina
  await scrollStory(page, 1.2);
  await expect(page.locator('#preturi')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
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
