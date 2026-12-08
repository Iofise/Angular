import { expect, test, type Locator, type Page } from '@playwright/test';

/** Fundalul maro: pete moi în spatele paginii, care se umflă în zona cursorului. */

/** Mărirea curentă a unei pete (scara din `transform`). */
const scaleOf = (blob: Locator) => blob.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);

/** Centrul unei pete în pixeli, din procentele ei (`--x`, `--y`) și mărimea ferestrei. */
async function centerOf(page: Page, index: number) {
  return page.evaluate(i => {
    const el = document.querySelectorAll<HTMLElement>('.ambient > i')[i];
    return {
      x: parseFloat(el.style.getPropertyValue('--x')) / 100 * document.documentElement.clientWidth,
      y: parseFloat(el.style.getPropertyValue('--y')) / 100 * document.documentElement.clientHeight,
    };
  }, index);
}

/** Câți pixeli diferă cu mai mult de `threshold` trepte (suma pe R, G, B) între două capturi; zgomotul de decodare e de 1-3 trepte. */
const changedPixels = (page: Page, a: Buffer, b: Buffer, threshold: number) => page.evaluate(async ([A, B, T]) => {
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
    if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > (T as number)) n++;
  }
  return n;
}, [a.toString('base64'), b.toString('base64'), threshold] as [string, string, number]);

test('fundalul: pete de maro în spatele paginii, ascunse cititoarelor de ecran și fără să prindă clicuri', async ({ page }) => {
  await page.goto('/landing');
  const layer = page.locator('.ambient');
  await expect(layer).toHaveAttribute('aria-hidden', 'true');
  await expect(layer).toHaveCSS('position', 'fixed');
  await expect(layer).toHaveCSS('z-index', '-1');
  await expect(layer).toHaveCSS('pointer-events', 'none');
  const blobs = layer.locator('> i');
  await expect(blobs).toHaveCount(6);
  for (let i = 0; i < 6; i++) expect(await scaleOf(blobs.nth(i))).toBe(1);
});

test('petele se umflă în zona cursorului și își revin când pleacă', async ({ page }) => {
  await page.goto('/landing');
  const blobs = page.locator('.ambient > i');
  const { x, y } = await centerOf(page, 3);
  const size = page.viewportSize()!;

  await page.mouse.move(x, y, { steps: 6 });
  await expect.poll(() => scaleOf(blobs.nth(3)), { timeout: 4000 }).toBeGreaterThan(1.12);
  // Pata din colțul opus nu simte cursorul
  expect(await scaleOf(blobs.nth(1))).toBeLessThan(1.03);

  // Cursorul se mută departe: pata își revine
  await page.mouse.move(size.width - 5, 5, { steps: 6 });
  await expect.poll(() => scaleOf(blobs.nth(3)), { timeout: 4000 }).toBeLessThan(1.02);
});

test('doar fundalul se schimbă: poza nu are nicio diferență cu petele pornite', async ({ page }) => {
  await page.goto('/landing');
  const photo = page.locator('app-cabin-card .strip').first();
  await photo.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(800);
  const box = (await photo.boundingBox())!;
  // Fără colțurile rotunjite ale cardului: prin ele se vede fundalul și e normal să difere
  const inner = { x: box.x + 16, y: box.y + 16, width: box.width - 32, height: box.height - 32 };

  const layer = page.locator('.ambient');
  await layer.evaluate(el => { el.style.display = 'none'; });
  const plain = { page: await page.screenshot(), photo: await page.screenshot({ clip: inner }) };
  await layer.evaluate(el => { el.style.display = ''; });
  const lit = { page: await page.screenshot(), photo: await page.screenshot({ clip: inner }) };

  expect(await changedPixels(page, plain.photo, lit.photo, 6)).toBe(0);
  expect(await changedPixels(page, plain.page, lit.page, 3)).toBeGreaterThan(5000);
});

test('cu mișcarea redusă petele rămân pe loc', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/landing');
  const { x, y } = await centerOf(page, 3);
  await page.mouse.move(x, y, { steps: 6 });
  await page.waitForTimeout(500);
  expect(await scaleOf(page.locator('.ambient > i').nth(3))).toBe(1);
});

test.describe('ecran tactil', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('pe telefon fundalul e același, nemișcat, și nu lărgește pagina', async ({ page }) => {
    await page.goto('/landing');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.ambient > i')).toHaveCount(6);
    const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(scroll).toBeLessThanOrEqual(client);
  });
});
