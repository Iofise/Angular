import { expect, test } from '@playwright/test';

/** Intro-ul: logo-ul și două uși peste site, o dată pe sesiune, doar pe prima pagină, fără mișcare redusă. */
test.describe('intro', () => {
  // Fără cookie-ul `intro`: ca la prima vizită
  test.use({ storageState: { cookies: [], origins: [] } });

  test('la prima vizită se joacă, nu blochează clicurile, dispare singur și nu se mai repetă', async ({ page }) => {
    await page.goto('/landing');
    const intro = page.locator('#intro');
    await expect(intro).toBeAttached();
    expect(await intro.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none');
    await expect(intro.locator('.name')).toHaveText('Hai la Munte');
    // Ușile și logo-ul se mișcă (animații CSS), nu stau pe loc
    expect(await intro.evaluate(el => el.getAnimations({ subtree: true }).length)).toBeGreaterThanOrEqual(4);

    // Se șterge din pagină după ce ușile s-au deschis
    await expect(intro).toHaveCount(0, { timeout: 5000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect((await page.context().cookies()).some(c => c.name === 'intro')).toBe(true);

    await page.reload();
    await expect(page.locator('#intro')).toHaveCount(0);
  });

  test('nu apare pe alte pagini decât prima', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('#intro')).toHaveCount(0);
  });

  test('cu mișcare redusă nu apare deloc', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/landing');
    await expect(page.locator('#intro')).toHaveCount(0);
  });
});
