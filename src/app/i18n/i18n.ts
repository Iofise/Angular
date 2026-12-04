import { DOCUMENT } from '@angular/common';
import { Injectable, Pipe, PipeTransform, afterNextRender, computed, inject, signal } from '@angular/core';
import { en_US, ro_RO, NzI18nService } from 'ng-zorro-antd/i18n';

import { EN } from './en';

export type Lang = 'ro' | 'en';

const COOKIE = 'lang';

/** Limba activă, la nivel de modul: o citesc și funcțiile din afara injecției (request.ts). */
const activeLang = signal<Lang>('ro');
const missing = new Set<string>();

/** `{0}`, `{1}` din text se înlocuiesc cu argumentele, în ambele limbi. */
export function tr(key: string, ...args: (string | number)[]): string {
  let text = key;
  if (activeLang() === 'en') {
    text = EN[key] ?? key;
    if (!(key in EN) && !missing.has(key)) {
      missing.add(key);
      console.warn(`[i18n] lipsește traducerea: ${key}`);
    }
  }
  return args.length ? text.replace(/\{(\d+)\}/g, (_, i) => String(args[+i])) : text;
}

/**
 * Limba paginilor. Textele sursă sunt în română, iar cheia unei traduceri e chiar textul românesc (vezi en.ts):
 * `{{ 'Cabane' | t }}` în șabloane, `i18n.tr('Cabane')` în cod. Ce nu are traducere rămâne în română și se anunță în consolă.
 *
 * Limba aleasă stă într-un cookie simplu `lang`, nu în localStorage: îl vede și serverul, ca mesajele de eroare să vină în aceeași limbă.
 * Serverul și prerender-ul randează mereu româna; engleza se aplică după hidratare, ca să nu apară neconcordanțe.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private doc = inject(DOCUMENT);
  private zorro = inject(NzI18nService);
  private pinned = false;
  readonly lang = activeLang;
  /** Pentru Intl: zilele, lunile și numerele în limba paginii. */
  readonly locale = computed(() => (this.lang() === 'en' ? 'en-GB' : 'ro-RO'));

  constructor() {
    afterNextRender(() => this.restore());
  }

  /** Alegerea vizitatorului: se aplică și se ține minte. */
  set(lang: Lang): void {
    this.apply(lang);
    this.doc.cookie = `${COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }

  /** Doar pe pagină, fără să schimbe ce a ales vizitatorul (panoul de administrare rămâne în română). */
  apply(lang: Lang): void {
    this.lang.set(lang);
    this.doc.documentElement.lang = lang;
    this.zorro.setLocale(lang === 'en' ? en_US : ro_RO);
  }

  /** Fixează limba pe pagină (panoul de administrare): nici hidratarea, nici `restore` n-o schimbă până la `unpin`. */
  pin(lang: Lang): void {
    this.pinned = true;
    this.apply(lang);
  }

  unpin(): void {
    this.pinned = false;
    this.restore();
  }

  /** Revine la limba salvată în cookie. La prima încărcare a unei pagini se apelează după randare, deci un `pin` mai nou are prioritate. */
  restore(): void {
    if (this.pinned) return;
    this.apply(/(?:^|;\s*)lang=en(?:;|$)/.test(this.doc.cookie) ? 'en' : 'ro');
  }

  tr = tr;
}

/** Impur ca să se actualizeze la schimbarea limbii; costul e o căutare într-un dicționar. */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private i18n = inject(I18n);
  transform(key: string | null | undefined, ...args: (string | number)[]): string {
    return key ? this.i18n.tr(key, ...args) : '';
  }
}
