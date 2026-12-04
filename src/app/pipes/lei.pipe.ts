import { Pipe, PipeTransform, inject } from '@angular/core';

import { RON_PER_EUR } from '../data/cabins';
import { I18n } from '../i18n/i18n';

/** Echivalentul orientativ în euro, rotunjit: 1650 → „(≈ €330)"; în română nu se arată. */
const euro = (value: number) => `≈ €${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value / RON_PER_EUR)}`;

/**
 * Formatează sumele: 1650 → „1.650 lei"; în engleză „1,650 RON (≈ €330)", cu euro orientativ (plata se face tot în lei).
 * Folosire în template: {{ res.price | lei }}  sau  {{ x | lei:false }} fără sufix; {{ x | lei:true:false }} fără euro, pentru locurile înguste.
 */
@Pipe({
  name: 'lei',
  standalone: true,
  // Impur ca să urmeze limba paginii
  pure: false
})
export class LeiPipe implements PipeTransform {
  private i18n = inject(I18n);

  transform(value: number | null | undefined, withSuffix: boolean = true, withEuro: boolean = true): string {
    if (value === null || value === undefined || isNaN(value)) return '—';
    const en = this.i18n.lang() === 'en';
    const formatted = new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 0 }).format(value);
    if (!withSuffix) return formatted;
    if (!en) return `${formatted} lei`;
    if (!withEuro) return `${formatted} RON`;
    return `${formatted} RON (${euro(value)})`;
  }
}

/** Doar euro-ul, pentru locurile unde suma în lei stă separat (cardul cabanei): „(≈ €330)" în engleză, nimic în română. */
@Pipe({ name: 'euro', standalone: true, pure: false })
export class EuroPipe implements PipeTransform {
  private i18n = inject(I18n);

  transform(value: number | null | undefined): string {
    return value == null || isNaN(value) || this.i18n.lang() !== 'en' ? '' : `(${euro(value)})`;
  }
}
