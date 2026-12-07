import { expect, type Page, test } from '@playwright/test';

import { ADMIN } from './accounts';
import { audit, iso, signUpClient } from './helpers';

/**
 * Verificări automate WCAG 2.2 AA (axe) pe paginile și ferestrele site-ului, pe desktop și pe telefon,
 * plus ce axe nu prinde: derulare orizontală, ținte de atingere mici, câmpuri care fac iOS să mărească pagina.
 * Nu înlocuiesc o trecere cu un cititor de ecran, dar prind regresiile evidente.
 */
/** Pagina nu are derulare pe orizontală, iar câmpurile de text au cel puțin 16px (sub 16px iOS mărește pagina la focus). */
async function assertMobileLayout(page: Page, label: string) {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`derulare orizontală: ${root.scrollWidth} > ${root.clientWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')) {
      const box = el.getBoundingClientRect();
      if (box.width && parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`font sub 16px: ${el.tagName.toLowerCase()}[${el.getAttribute('formcontrolname') ?? el.id ?? el.type}]`);
    }
    return out;
  });
  expect.soft(problems, label).toEqual([]);
}

/** Butoanele și linkurile principale se ating cu degetul: cam 44x44px (Apple) în loc de 24px (WCAG 2.2 AA). */
async function assertTapTargets(page: Page, label: string) {
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], [role=button], [role=tab], input[type=checkbox]')) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (!box.width || !box.height || style.visibility === 'hidden' || style.display === 'none') continue;
      // Linkurile din mijlocul unui paragraf nu intră: WCAG le scutește, iar o linie de text nu se poate umfla
      if (el.tagName === 'A' && style.display === 'inline') continue;
      // 43, nu 44: celulele calendarului, 7 pe 375px, au 43px
      if (Math.round(box.width) < 43 || Math.round(box.height) < 43) out.push(`${Math.round(box.width)}x${Math.round(box.height)} ${(el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 30)}`);
    }
    return out;
  });
  expect.soft(small, label).toEqual([]);
}

test.use({ extraHTTPHeaders: { 'X-Forwarded-For': '10.0.0.1' } });

const DEVICES = [
  { name: 'desktop', viewport: { width: 1280, height: 900 } },
  { name: 'telefon', viewport: { width: 375, height: 812 }, mobile: true },
  // 320px: lățimea la care WCAG cere să nu apară derulare pe orizontală (reflow, 1.4.10). Fără verificarea de 44px: 7 coloane pe 320px dau 35px, iar WCAG cere 24px
  { name: 'telefon îngust', viewport: { width: 320, height: 568 }, mobile: true, tap: false },
];

for (const [index, device] of DEVICES.entries()) {
  test.describe(device.name, () => {
    // isMobile și hasTouch: browserul raportează un ecran tactil (pointer: coarse), ca pe un telefon
    test.use({ viewport: device.viewport, isMobile: !!device.mobile, hasTouch: !!device.mobile });
    const mobile = !!device.mobile;
    const tap = mobile && device.tap !== false;

    test('pagini publice', async ({ page }) => {
      for (const path of ['/landing', '/galerie', '/rezervare', '/login', '/register', '/forgot-password', '/nu-exista']) {
        await page.goto(path);
        await audit(page, path);
        if (mobile) {
          await assertMobileLayout(page, path);
          if (tap) await assertTapTargets(page, path);
        }
      }
    });

    test('cont de client: rezervări, cont, fereastra de plată', async ({ page }) => {
      await signUpClient(page);
      await audit(page, '/client');
      if (mobile) {
        await assertMobileLayout(page, '/client');
        if (tap) await assertTapTargets(page, '/client');
      }

      await page.goto('/client?tab=cont');
      await audit(page, '/client?tab=cont');
      if (mobile) await assertMobileLayout(page, '/client?tab=cont');

      // Fereastra de plată (o rezervare pe perioade diferite pentru fiecare dispozitiv, ca să nu se ciocnească)
      const from = 30 + index * 5;
      const booked = await page.request.post('/api/reservations', {
        data: { checkIn: iso(from), checkOut: iso(from + 2), guests: 2, phone: '0722 123 456' },
      });
      expect(booked.status()).toBe(201);
      await page.goto('/client');
      await page.locator('tr.ant-table-row', { hasText: iso(from) }).getByRole('button', { name: 'Avans', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeFocused();
      await audit(page, 'fereastra de plată');
      if (mobile) await assertMobileLayout(page, 'fereastra de plată');
    });

    test('rezervare fără cont: cardul completat și pagina din link', async ({ page }) => {
      // Perioada vine ca de pe prima pagină; alte nopți pentru fiecare dispozitiv, ca să nu se ciocnească
      const from = 60 + index * 5;
      await page.goto('/landing');
      await page.evaluate(stay => localStorage.setItem('pendingStay', JSON.stringify(stay)), { checkIn: iso(from), checkOut: iso(from + 2) });
      await page.goto('/rezervare');
      await expect(page.locator('.summary-total')).toBeVisible();
      await audit(page, '/rezervare cu perioada aleasă');
      if (mobile) {
        await assertMobileLayout(page, '/rezervare cu perioada aleasă');
        if (tap) await assertTapTargets(page, '/rezervare cu perioada aleasă');
      }

      await page.getByLabel('Nume').fill('Ana Oaspete');
      await page.getByLabel('Email').fill(`a11y-oaspete-${Date.now()}@bookingcabins.test`);
      await page.getByLabel('Telefon').fill('0722 123 456');
      await page.getByRole('button', { name: /Plata la sosire/ }).click();
      await page.getByRole('button', { name: 'Trimite cererea' }).click();
      await expect(page).toHaveURL(/\/rezervare\/[\w-]{43}$/);
      await expect(page.locator('.booking-panel')).toBeVisible();
      await audit(page, '/rezervare/<link>');
      if (mobile) {
        await assertMobileLayout(page, '/rezervare/<link>');
        if (tap) await assertTapTargets(page, '/rezervare/<link>');
      }
    });

    test('administrare: rezervări, ocupare, cont, fereastra de rezervare', async ({ page }) => {
      await page.goto('/login');
      await page.locator('[formcontrolname=email]').fill(ADMIN.email);
      await page.locator('[formcontrolname=password]').fill(ADMIN.password);
      await page.getByRole('button', { name: 'Intră în cont' }).click();
      await expect(page).toHaveURL(/\/admin$/);
      await audit(page, '/admin rezervări');
      if (mobile) {
        await assertMobileLayout(page, '/admin');
        if (tap) await assertTapTargets(page, '/admin');
      }

      await page.getByRole('button', { name: 'Adaugă rezervare' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await audit(page, 'fereastra de rezervare');
      if (mobile) await assertMobileLayout(page, 'fereastra de rezervare');
      await page.keyboard.press('Escape');
    });
  });
}

test('fereastra de rezervare: focusul intră în ea, rămâne înăuntru la Tab și se întoarce la buton după Esc', async ({ page }) => {
  await page.goto('/login');
  await page.locator('[formcontrolname=email]').fill(ADMIN.email);
  await page.locator('[formcontrolname=password]').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const opener = page.getByRole('button', { name: 'Adaugă rezervare' });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeFocused();

  // Mai multe Tab-uri decât elemente: focusul face înconjurul ferestrei, nu iese în pagina din spate
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(i % 2 ? 'Tab' : 'Shift+Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  // Fundalul nu mai e accesibil cât fereastra e deschisă
  expect(await page.locator('main.admin-wrapper').getAttribute('inert')).not.toBeNull();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  expect(await page.locator('main.admin-wrapper').getAttribute('inert')).toBeNull();
});
