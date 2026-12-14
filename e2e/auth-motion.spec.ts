import { expect, test } from '@playwright/test';

/** Panoul de autentificare: se toarnă pe rând, câmpul se umple când îl alegi, butonul are val, o parolă greșită zguduie formularul. */
test.use({ extraHTTPHeaders: { 'X-Forwarded-For': '10.0.0.5' } });

const delay = (page: import('@playwright/test').Page, selector: string) =>
  page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).animationDelay));

test('panoul intră pe rând: titlul, apoi câmpurile, apoi butonul', async ({ page }) => {
  await page.goto('/login');
  const title = await delay(page, '.auth-form-wrap h1');
  const email = await delay(page, '.login-form > :nth-child(1)');
  const password = await delay(page, '.login-form > :nth-child(2)');
  const button = await delay(page, '.submit-btn');
  expect(title).toBeLessThan(email);
  expect(email).toBeLessThan(password);
  expect(password).toBeLessThan(button);
  // Butonul se așază cu o mică săritură, nu ca restul
  expect(await page.locator('.submit-btn').evaluate(el => getComputedStyle(el).animationName)).toMatch(/pour-pop$/);
  expect(await page.locator('.login-form > :nth-child(1)').evaluate(el => getComputedStyle(el).animationName)).toMatch(/pour-in$/);
});

test('câmpul se umple cu o linie de cupru când îl alegi, iar butonul ridică un val la hover', async ({ page }) => {
  await page.goto('/login');
  const line = () => page.locator('.ant-form-item-control-input-content').first().evaluate(el => getComputedStyle(el, '::after').transform);
  expect(await line()).toBe('matrix(0, 0, 0, 1, 0, 0)');
  await page.locator('#email').focus();
  await expect.poll(line).toBe('matrix(1, 0, 0, 1, 0, 0)');

  const wave = () => page.locator('.submit-btn').evaluate(el => getComputedStyle(el, '::before').translate);
  expect(await wave()).toBe('none');
  await page.locator('.submit-btn').hover();
  await expect.poll(wave).toBe('0px -24%');
});

test('o parolă greșită zguduie formularul o dată, apoi se liniștește', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate(() => {
    (window as any).__wobbled = false;
    new MutationObserver(() => {
      if (document.querySelector('.login-form')?.classList.contains('wobble')) (window as any).__wobbled = true;
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] });
  });
  await page.locator('#email').fill('necunoscut@exemplu.test');
  await page.locator('#password').fill('Parola#GresitaE2e1');
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__wobbled)).toBe(true);
  await expect(page.locator('.login-form')).not.toHaveClass(/wobble/);
});

test('cu mișcare redusă panoul apare direct, fără nicio mișcare', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  for (const selector of ['.auth-form-wrap h1', '.login-form > :nth-child(1)', '.submit-btn']) {
    expect(await page.locator(selector).first().evaluate(el => getComputedStyle(el).animationName), selector).toBe('none');
  }
});

test('și la cont nou butonul are valul și câmpurile intră pe rând', async ({ page }) => {
  await page.goto('/register');
  expect(await page.locator('.submit-btn').evaluate(el => getComputedStyle(el).animationName)).toMatch(/pour-pop$/);
  expect(await delay(page, 'form > :nth-child(1)')).toBeLessThan(await delay(page, 'form > :nth-child(3)'));
});

const sheet = (page: import('@playwright/test').Page, prop: 'animationName' | 'maskImage' | 'translate' | 'scale') =>
  page.locator('.auth-panel').evaluate((el, p) => getComputedStyle(el, '::before')[p as 'animationName'], prop);

test('pe ecran lat panoul are margine de val, care se retrage de pe fotografie la intrare', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  expect(await sheet(page, 'maskImage')).toContain('svg');
  expect(await sheet(page, 'animationName')).toMatch(/sheet-reveal$/);
  await expect.poll(() => sheet(page, 'scale')).toBe('none');
});

test('linkul spre altă pagină de cont aduce valul înapoi peste fotografie și abia apoi schimbă pagina', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  await expect(page.locator('a[href="/register"]')).toHaveAttribute('href', '/register');
  await page.locator('a[href="/register"]').click();
  await expect(page.locator('.auth-shell')).toHaveClass(/leaving/);
  expect(await sheet(page, 'animationName')).toMatch(/sheet-cover$/);
  expect(page.url()).toContain('/login');
  await expect(page).toHaveURL(/\/register$/);
  // Pagina nouă pornește curată: valul se retrage din nou
  await expect(page.locator('.auth-shell')).toHaveCount(1);
  await expect(page.locator('.auth-shell')).not.toHaveClass(/leaving/);
  expect(await sheet(page, 'animationName')).toMatch(/sheet-reveal$/);

  await page.locator('a[href="/login"]').click();
  await expect(page).toHaveURL(/\/login$/);
});

test('un clic cu Ctrl pe link nu e oprit și nici nu pornește valul', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  // Ascultătorul din document rulează după cel al linkului: vede dacă linkul a oprit clicul și îl oprește el, ca să nu se deschidă nimic
  const prevented = await page.locator('a[href="/register"]').evaluate(link => {
    let seen: boolean | undefined;
    const spy = (e: Event) => { seen = e.defaultPrevented; e.preventDefault(); };
    document.addEventListener('click', spy, { once: true });
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    return seen;
  });
  expect(prevented).toBe(false);
  await expect(page.locator('.auth-shell')).not.toHaveClass(/leaving/);
  expect(page.url()).toContain('/login');
});

test('pe telefon sau cu mișcare redusă nu e niciun val: pagina se schimbă direct', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/login');
  expect(await sheet(page, 'maskImage')).toBe('none');
  await page.locator('a[href="/register"]').click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.locator('.auth-shell')).toHaveCount(1);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await sheet(page, 'animationName')).toBe('none');
  await page.locator('a[href="/login"]').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('.auth-shell')).toHaveCount(1);
  await expect(page.locator('.auth-shell')).not.toHaveClass(/leaving/);
});

const sides = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const v = document.querySelector('.auth-visual')!.getBoundingClientRect();
    const p = document.querySelector('.auth-panel')!.getBoundingClientRect();
    return { photoLeftOfForm: v.right <= p.left + 1, photoRightOfForm: v.left >= p.right - 1, photoAboveForm: v.bottom <= p.top + 1 };
  });

test('autentificarea are fotografia în stânga; contul nou și parola uitată o au în dreapta, cu formularul în stânga', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  expect(await sides(page)).toMatchObject({ photoLeftOfForm: true });
  await page.goto('/register');
  expect(await sides(page)).toMatchObject({ photoRightOfForm: true });
  await page.goto('/forgot-password');
  expect(await sides(page)).toMatchObject({ photoRightOfForm: true });
});

test('în pagina oglindită valul stă pe marginea din dreapta a formularului și pleacă din stânga', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const origin = () => page.locator('.auth-panel').evaluate(el => parseFloat(getComputedStyle(el, '::before').transformOrigin));
  await page.goto('/login');
  expect(await origin()).toBeGreaterThan(100);
  await page.goto('/register');
  expect(await origin()).toBe(0);
  expect(await page.locator('.auth-panel').evaluate(el => getComputedStyle(el, '::before').right)).toBe('-120px');
});

test('pe ecran îngust nu se oglindește nimic: fotografia e o bandă deasupra formularului', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/register');
  expect(await sides(page)).toMatchObject({ photoAboveForm: true, photoRightOfForm: false });
});

test('trecerea de la autentificare la cont nou mută fotografia din stânga în dreapta', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  await page.locator('a[href="/register"]').click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.locator('.auth-shell')).toHaveCount(1);
  await expect.poll(() => sides(page)).toMatchObject({ photoRightOfForm: true });
  await page.locator('a[href="/login"]').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('.auth-shell')).toHaveCount(1);
  await expect.poll(() => sides(page)).toMatchObject({ photoLeftOfForm: true });
});
