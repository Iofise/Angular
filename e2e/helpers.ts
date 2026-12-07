import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';

import { CLIENT_PASSWORD } from './accounts';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

export async function audit(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  // Animațiile de intrare schimbă transparența: contrastul se măsoară după ce s-au oprit
  // Cele legate de derulare nu se termină niciodată (le conduce poziția paginii), deci nu le așteptăm
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.timeline instanceof DocumentTimeline).map(a => a.finished.catch(() => undefined))));
  const { violations: found } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // Containerul de notificări al ng-zorro (cdk-overlay) stă în afara oricărui reper; e o bibliotecă, nu pagina noastră
  const violations = found
    .map(v => (v.id === 'region' ? { ...v, nodes: v.nodes.filter(n => !n.target.join(' ').includes('cdk-overlay-container')) } : v))
    .filter(v => v.nodes.length);
  const lines = violations.map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0].target.join(' ')} | ${v.nodes[0].failureSummary?.split('\n')[1]?.trim() ?? ''}`);
  expect.soft(lines, `${label}\n${lines.join('\n')}`).toEqual([]);
}

export async function signUpClient(page: Page): Promise<void> {
  const email = `a11y-${Date.now()}@bookingcabins.test`;
  await page.goto('/register');
  await page.locator('[formcontrolname=firstName]').fill('Ana');
  await page.locator('[formcontrolname=lastName]').fill('Test');
  await page.locator('[formcontrolname=email]').fill(email);
  await page.locator('[formcontrolname=password]').fill(CLIENT_PASSWORD);
  await page.locator('[formcontrolname=confirmPassword]').fill(CLIENT_PASSWORD);
  await page.getByRole('button', { name: /^(Creează contul|Create account)$/ }).click();
  await expect(page).toHaveURL(/\/login$/);

  const db = new DatabaseSync(process.env['E2E_DB']!);
  db.prepare('UPDATE users SET emailVerifiedAt = ? WHERE email = ?').run(new Date().toISOString(), email);
  db.close();

  await page.locator('[formcontrolname=email]').fill(email);
  await page.locator('[formcontrolname=password]').fill(CLIENT_PASSWORD);
  await page.getByRole('button', { name: /^(Intră în cont|Sign in)$/ }).click();
  await expect(page).toHaveURL(/\/client$/);
}

/** Data de peste `days` zile (ora locală), formatul cerut de API. */
export function iso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
