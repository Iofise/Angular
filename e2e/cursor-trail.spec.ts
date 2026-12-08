import { expect, test, type Page } from '@playwright/test';

/** Dunga cursorului: o pânză în spatele paginii, doar pe fundalul întunecat, care se netezește și se stinge singură. */

/** Câți pixeli pictați are pânza dungii acum. */
const painted = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('canvas.cursor-trail')!;
  const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
  return n;
});

/** Câți pixeli diferă clar între două capturi (zgomotul de decodare de 1-3 trepte nu se numără). */
const changedPixels = (page: Page, a: Buffer, b: Buffer) => page.evaluate(async ([A, B]) => {
  const pixels = async (base64: string) => {
    const img = new Image();
    img.src = `data:image/png;base64,${base64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height).data;
  };
  const [da, db] = await Promise.all([pixels(A), pixels(B)]);
  let n = 0;
  for (let i = 0; i < da.length; i += 4) {
    if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) n++;
  }
  return n;
}, [a.toString('base64'), b.toString('base64')] as [string, string]);

test('cursorul lasă o dungă în spatele paginii, care se stinge singură și nu prinde clicuri', async ({ page }) => {
  await page.goto('/landing');
  const canvas = page.locator('canvas.cursor-trail');
  await expect(canvas).toHaveAttribute('aria-hidden', 'true');
  await expect(canvas).toHaveCSS('position', 'fixed');
  await expect(canvas).toHaveCSS('z-index', '-1');
  await expect(canvas).toHaveCSS('pointer-events', 'none');
  expect(await painted(page)).toBe(0);

  await page.mouse.move(60, 300);
  await page.mouse.move(520, 420, { steps: 16 });
  expect(await painted(page)).toBeGreaterThan(0);

  // Dunga se netezește și dispare singură (în ~1,7 s), iar după ce a dispărut nu mai rulează nimic
  await expect.poll(() => painted(page), { timeout: 5000 }).toBe(0);
});

test('dunga se vede doar pe fundal: poza o acoperă, fundalul nu', async ({ page }) => {
  await page.goto('/landing');
  const photo = page.locator('app-cabin-card img').first();
  const title = page.locator('#preturi h2');
  await photo.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.waitForTimeout(400);

  // Fotografia cadrului pozei, fără colțurile rotunjite (acolo se vede fundalul și e normal să difere)
  const box = (await page.locator('app-cabin-card .strip').first().boundingBox())!;
  const inner = { x: box.x + 16, y: box.y + 16, width: box.width - 32, height: box.height - 32 };
  const shoot = async () => ({ photo: await page.screenshot({ clip: inner }), title: await title.screenshot({ animations: 'disabled' }) });
  const canvas = page.locator('canvas.cursor-trail');
  // Aceeași pagină cu pânza ascunsă, apoi cu pânza plină de culoare: doar fundalul se schimbă
  await canvas.evaluate(c => { c.style.visibility = 'hidden'; });
  const plain = await shoot();
  await canvas.evaluate((c: HTMLCanvasElement) => {
    c.style.visibility = '';
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(255, 90, 0, 0.8)';
    ctx.fillRect(0, 0, c.width, c.height);
  });
  const lit = await shoot();
  expect(await changedPixels(page, plain.photo, lit.photo)).toBe(0);
  expect(await changedPixels(page, plain.title, lit.title)).toBeGreaterThan(1000);
});

test('cu mișcarea redusă nu se desenează nimic', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/landing');
  await page.mouse.move(60, 300);
  await page.mouse.move(520, 420, { steps: 16 });
  expect(await painted(page)).toBe(0);
});

test.describe('ecran tactil', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('pe telefon nu există pânza dungii', async ({ page }) => {
    await page.goto('/landing');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('canvas.cursor-trail')).toHaveCount(0);
  });
});
