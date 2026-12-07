import { expect, test } from '@playwright/test';

test('robots.txt, sitemap.xml și noindex pe paginile de cont', async ({ request, baseURL }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain(`Sitemap: ${baseURL}/sitemap.xml`);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(`<loc>${baseURL}/landing</loc>`);
  expect(sitemap).toContain(`<loc>${baseURL}/galerie</loc>`);

  for (const path of ['/login', '/register', '/forgot-password', '/admin', '/client', '/rezervare', '/rezervare/orice']) {
    expect((await request.get(path)).headers()['x-robots-tag'], path).toContain('noindex');
  }
  expect((await request.get('/landing')).headers()['x-robots-tag']).toBeUndefined();
});

test('landing: canonical și date structurate cu adresa din APP_URL, fără cereri către alte site-uri pentru imagini și fonturi', async ({ page, request, baseURL }) => {
  const html = await (await request.get('/landing')).text();
  expect(html).not.toContain('__APP_URL__');
  expect(html).toMatch(new RegExp(`<link(?=[^>]*rel="canonical")(?=[^>]*href="${baseURL}/landing")`));
  expect(html).toContain(`content="${baseURL}/images/og.jpg"`);
  expect(html).toContain('"@type":"LodgingBusiness"');
  expect(html).toContain('<title>HaiLaMunte Bran</title>');

  // Harta Google e un iframe propriu; cererile lui nu intră în verificare (doar cele ale paginii)
  const outside: string[] = [];
  page.on('request', req => {
    if (req.frame() === page.mainFrame() && !req.url().startsWith(baseURL!) && !req.url().startsWith('data:')) outside.push(req.url());
  });
  await page.goto('/landing');
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 50));
    }
  });
  await page.waitForLoadState('networkidle');
  expect(outside).toEqual([]);

  // Fonturile și imaginile s-au încărcat de pe site
  const fonts = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family));
  expect(fonts.join()).toMatch(/Fraunces/);
  expect(fonts.join()).toMatch(/Figtree/);
  expect(await page.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0).length)).toBe(0);
});
