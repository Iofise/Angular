import { expect, test } from '@playwright/test';

/** Intro-ul: logo-ul pe fundal închis, apoi o capsulă se deschide peste poza din hero și umple ecranul, la fiecare încărcare (și refresh) a paginii principale, fără mișcare redusă. */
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
    // Liniile, capsulele și logo-ul se mișcă (animații CSS), nu stau pe loc
    expect(await intro.evaluate(el => el.getAnimations({ subtree: true }).length)).toBeGreaterThanOrEqual(5);

    // Se șterge din pagină după ce s-a stins peste hero
    await expect(intro).toHaveCount(0, { timeout: 8000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // La refresh se joacă iar
    await page.reload();
    await expect(page.locator('#intro')).toBeAttached();
    await expect(page.locator('#intro')).toHaveCount(0, { timeout: 8000 });
  });

  test('după ce se stinge intro-ul, navigația și textul intră pe rând, o singură dată', async ({ page }) => {
    await page.goto('/landing');
    await expect(page.locator('html')).toHaveClass(/entering/);

    // Întârzierile la încărcare: fiecare piesă așteaptă intro-ul (se stinge între 2,9 și 3,4 s), în ordinea nav, titlu, buton, fapte
    const delay = (selector: string) => page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).animationDelay));
    const nav = await delay('.navbar');
    const links = await delay('.nav-links button');
    const title = await delay('.hero-content h1 span');
    const button = await delay('.hero-actions');
    const facts = await delay('.hero-facts > div');
    expect(nav).toBeGreaterThanOrEqual(3);
    expect([links, title, button, facts].every(d => d > nav)).toBe(true);
    expect(title).toBeLessThan(button);
    expect(button).toBeLessThan(facts);

    // Stau ascunse cât intro-ul e pe ecran
    expect(await page.locator('.navbar').evaluate(el => getComputedStyle(el).opacity)).toBe('0');

    // La sfârșit clasa se șterge, iar totul rămâne la locul lui (nu se mai joacă nimic)
    await expect(page.locator('html')).not.toHaveClass(/entering/, { timeout: 9000 });
    expect(await page.evaluate(() => ['.navbar', '.hero-content h1 span', '.hero-facts > div'].flatMap(sel => document.querySelector(sel)!.getAnimations()).length)).toBe(0);
    await expect(page.locator('.hero-content h1 span')).toHaveCSS('translate', 'none');
    await expect(page.locator('.navbar')).toHaveCSS('opacity', '1');
    await expect(page.locator('.hero-facts > div').last()).toHaveCSS('opacity', '1');
  });

  test('capsulele se deschid peste poza din hero: mici la început, cât tot ecranul la sfârșit, aceeași poză ca în hero', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/landing');
    const intro = page.locator('#intro');
    await expect(intro).toBeAttached();

    // Aceeași poză ca în hero: la sfârșit intro-ul se stinge peste ea fără nicio săritură
    const hero = await page.locator('app-cabin-story img').first().getAttribute('src');
    expect(hero).toBe('/images/story/walk-start.webp');
    expect(await intro.locator('.win').evaluateAll(els => els.map(el => getComputedStyle(el).backgroundImage))).toEqual(Array(3).fill(`url("http://localhost:${new URL(page.url()).port}${hero}")`));

    // Oprim animațiile intro-ului la momente fixe și citim cât din ecran arată capsula din mijloc
    const at = (seconds: number) => page.evaluate(s => {
      const root = document.getElementById('intro')!;
      document.getAnimations().filter(a => a.effect?.target && (root === a.effect.target || root.contains(a.effect.target as Node)))
        .forEach(a => { a.pause(); a.currentTime = s * 1000; });
      const clip = getComputedStyle(root.querySelector('.win-c')!).clipPath;
      // inset(sus dreapta jos stânga round …): valorile calculate pot fi procente sau calc(50% - 112px); le aducem în pixeli
      const px = (token: string, basis: number): number => {
        const term = (t: string) => (t.endsWith('%') ? (parseFloat(t) / 100) * basis : parseFloat(t));
        const m = /^calc\((\S+) ([+-]) (\S+)\)$/.exec(token);
        return m ? term(m[1]) + (m[2] === '+' ? 1 : -1) * term(m[3]) : term(token);
      };
      const inner = clip.slice(clip.indexOf('(') + 1, clip.lastIndexOf(')')).split(' round ')[0];
      const t = inner.match(/calc\([^)]*\)|\S+/g)!;
      // Forma scurtă din CSS: 1 valoare = toate laturile, 2 = sus/jos și stânga/dreapta, 3 = sus, stânga/dreapta, jos
      const [top, right, bottom, left] = [t[0], t[1] ?? t[0], t[2] ?? t[0], t[3] ?? t[1] ?? t[0]];
      const sides = [px(top, 800), px(right, 1280), px(bottom, 800), px(left, 1280)];
      return { clip, width: 1280 - sides[3] - sides[1], height: 800 - sides[0] - sides[2], opacity: parseFloat(getComputedStyle(root.querySelector('.win-c')!).opacity) };
    }, seconds);

    const start = await at(1.9);
    expect(start.opacity).toBeGreaterThan(0);
    expect(start.width).toBeLessThan(1280 * 0.45);
    expect(start.height).toBeLessThan(800 * 0.8);
    const middle = await at(2.3);
    expect(middle.width).toBeGreaterThan(start.width);
    expect(middle.height).toBeGreaterThan(start.height);
    const end = await at(3);
    expect(end.width).toBe(1280);
    expect(end.height).toBe(800);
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
