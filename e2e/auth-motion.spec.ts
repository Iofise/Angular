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
