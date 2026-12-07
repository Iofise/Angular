import { expect, test } from '@playwright/test';

/**
 * În build-ul de producție, Angular prefixează numele cheilor (@keyframes) cu id-ul componentei, dar numai în regulile
 * din aceeași foaie de stil și numai când `animation` nu e prima declarație din regulă (build-ul minifică înainte).
 * Altfel regula rămâne cu numele simplu, nu găsește cheile și animația nu pornește, fără nicio eroare.
 * Verificarea: nicio regulă nu cheamă o animație după numele fără prefix al unei chei care există doar cu prefix.
 */
for (const path of ['/landing', '/galerie', '/login', '/register', '/forgot-password']) {
  test(`animațiile din ${path} își găsesc cheile`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');

    const orphans = await page.evaluate(() => {
      const keyframes = new Set<string>();
      const uses: [string, string][] = [];
      const walk = (rules: CSSRuleList) => {
        for (const rule of Array.from(rules)) {
          if (rule instanceof CSSKeyframesRule) keyframes.add(rule.name);
          else if (rule instanceof CSSStyleRule) {
            const value = rule.style.getPropertyValue('animation') || rule.style.getPropertyValue('animation-name');
            if (value) uses.push([rule.selectorText, value]);
          } else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
        }
      };
      for (const sheet of Array.from(document.styleSheets)) {
        try { walk(sheet.cssRules); } catch { /* foaie dintr-o altă origine */ }
      }

      const found: string[] = [];
      for (const [selector, value] of uses) {
        for (const name of keyframes) {
          const plain = name.replace(/^_ngcontent-[^_]+_/, '');
          if (plain === name || keyframes.has(plain)) continue;
          const bare = new RegExp(`(^|[\\s,])${plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[\\s,;]|$)`);
          if (bare.test(value)) found.push(`${selector} { animation: ${value} }`);
        }
      }
      return found;
    });

    expect(orphans).toEqual([]);
  });
}
