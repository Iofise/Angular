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

  test('după ce se deschid ușile, navigația și textul intră pe rând, o singură dată', async ({ page }) => {
    await page.goto('/landing');
    await expect(page.locator('html')).toHaveClass(/entering/);

    // Întârzierile la încărcare: fiecare piesă așteaptă ușile (se deschid la 2,2 s și se termină la 3,15 s), în ordinea nav, titlu, buton, fapte
    const delay = (selector: string) => page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).animationDelay));
    const nav = await delay('.navbar');
    const links = await delay('.nav-links button');
    const title = await delay('.hero-content h1 span');
    const button = await delay('.hero-actions');
    const facts = await delay('.hero-facts > div');
    expect(nav).toBeGreaterThanOrEqual(2.9);
    expect([links, title, button, facts].every(d => d > nav)).toBe(true);
    expect(title).toBeLessThan(button);
    expect(button).toBeLessThan(facts);

    // Stau ascunse cât ușile sunt închise
    expect(await page.locator('.navbar').evaluate(el => getComputedStyle(el).opacity)).toBe('0');

    // La sfârșit clasa se șterge, iar totul rămâne la locul lui (nu se mai joacă nimic)
    await expect(page.locator('html')).not.toHaveClass(/entering/, { timeout: 9000 });
    expect(await page.evaluate(() => ['.navbar', '.hero-content h1 span', '.hero-facts > div'].flatMap(sel => document.querySelector(sel)!.getAnimations()).length)).toBe(0);
    await expect(page.locator('.hero-content h1 span')).toHaveCSS('translate', 'none');
    await expect(page.locator('.navbar')).toHaveCSS('opacity', '1');
    await expect(page.locator('.hero-facts > div').last()).toHaveCSS('opacity', '1');
  });

  test('fără intro nu se joacă nicio intrare: pagina apare direct', async ({ page, context }) => {
    await context.addCookies([{ name: 'skip-intro', value: '1', domain: 'localhost', path: '/' }]);
    await page.goto('/landing');
    await expect(page.locator('html')).not.toHaveClass(/entering/);
    expect(await page.evaluate(() => ['.navbar', '.nav-links button', '.hero-content h1 span', '.hero-facts > div'].flatMap(sel => document.querySelector(sel)!.getAnimations()).length)).toBe(0);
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
