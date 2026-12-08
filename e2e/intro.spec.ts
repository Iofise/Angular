import { expect, test } from '@playwright/test';

/** Intro-ul: logo-ul și două uși peste site, la fiecare încărcare (și refresh) a paginii principale, fără mișcare redusă. */
test.describe('intro', () => {
  // Fără cookie-ul `skip-intro`, ca un vizitator obișnuit
  test.use({ storageState: { cookies: [], origins: [] } });

  test('se joacă, nu blochează clicurile, dispare singur și se joacă din nou la refresh', async ({ page }) => {
    await page.goto('/landing');
    const intro = page.locator('#intro');
    await expect(intro).toBeAttached();
    expect(await intro.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none');
    await expect(intro.locator('.name')).toHaveText('Hai la Munte');
    await expect(intro.locator('.motto')).toHaveText('Pădurea începe chiar de la ușă');
    // Ușile și logo-ul se mișcă (animații CSS), nu stau pe loc
    expect(await intro.evaluate(el => el.getAnimations({ subtree: true }).length)).toBeGreaterThanOrEqual(5);

    // Se șterge din pagină după ce ușile s-au deschis
    await expect(intro).toHaveCount(0, { timeout: 8000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // La refresh se joacă iar
    await page.reload();
    await expect(page.locator('#intro')).toBeAttached();
    await expect(page.locator('#intro')).toHaveCount(0, { timeout: 8000 });
  });

  test('mottoul urmează limba aleasă', async ({ page, context }) => {
    await context.addCookies([{ name: 'lang', value: 'en', domain: 'localhost', path: '/' }]);
    await page.goto('/landing');
    await expect(page.locator('#intro .motto')).toHaveText('The forest begins right at the door');
  });

  test('nu apare pe alte pagini decât cea principală', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('#intro')).toHaveCount(0);
  });

  test('cu mișcare redusă nu apare deloc', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/landing');
    await expect(page.locator('#intro')).toHaveCount(0);
  });
});
