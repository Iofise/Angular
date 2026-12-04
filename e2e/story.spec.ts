import { expect, type Page, test } from '@playwright/test';

/** Drumul în fotografii din capul paginii: pozele se apropie și trec una în alta la derulare; cu „reducerea mișcării” rămâne prima. */

const story = (page: Page) => page.locator('app-cabin-story');

/** Derulează până la fracțiunea `f` din drumul pe care scena stă fixată. */
async function scrollStory(page: Page, f: number) {
  await story(page).evaluate((el, f) => {
    const box = el.getBoundingClientRect();
    const run = box.height - el.querySelector<HTMLElement>('.stage')!.offsetHeight;
    window.scrollTo({ top: window.scrollY + box.top + run * f, behavior: 'instant' });
  }, f);
}

/** Pozele care se văd acum (vizibile și opace), după numele fișierului. */
const shown = (page: Page) => story(page).locator('.scenes img').evaluateAll(imgs =>
  imgs.filter(i => i.style.visibility !== 'hidden' && Number(i.style.opacity || 1) > 0.99).map(i => i.getAttribute('src')!.split('/').pop()));

test('derularea apropie pozele și schimbă legenda', async ({ page }) => {
  await page.goto('/landing');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await scrollStory(page, 0.3);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('Intri singur, la ora ta');
  await expect.poll(() => shown(page)).toContain('2-cabin.webp');
  // Titlul paginii nu mai stă peste scenă și nu mai primește focus
  await expect(page.getByRole('button', { name: 'Vezi cabanele' })).toBeHidden();

  await scrollStory(page, 0.5);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('Sticlă pe toată înălțimea');
  await expect.poll(() => shown(page)).toEqual(['3-facade.webp']);

  await scrollStory(page, 1);
  await expect(story(page).locator('.steps li.on h2')).toHaveText('Priveliștea intră în cameră');
  await expect.poll(() => shown(page)).toEqual(['5-view.webp']);

  // După scenă urmează cabanele, iar scena nu lărgește pagina
  await scrollStory(page, 1.2);
  await expect(page.locator('#preturi')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('cu reducerea mișcării: o singură poză, toate legendele la vedere', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const photos = new Set<string>();
  page.on('request', r => { if (r.url().includes('/images/story/')) photos.add(new URL(r.url()).pathname); });

  await page.goto('/landing');
  await page.waitForLoadState('networkidle');

  const opacities = await story(page).locator('.steps li').evaluateAll(els => els.map(el => getComputedStyle(el).opacity));
  expect(opacities).toEqual(['1', '1', '1', '1']);
  expect([...photos]).toEqual(['/images/story/1-path.webp']);
  // Fără derulare legată de scenă, secțiunea are înălțimea conținutului, nu patru ecrane
  const height = await story(page).evaluate(el => el.getBoundingClientRect().height / window.innerHeight);
  expect(height).toBeLessThan(2);
});
