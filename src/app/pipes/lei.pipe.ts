import { Pipe, PipeTransform } from '@angular/core';

/**
 * Formatează sumele în stil românesc: 1650 → „1.650 lei".
 * Folosire în template: {{ res.price | lei }}  sau  {{ x | lei:false }} fără sufix.
 */
@Pipe({
  name: 'lei',
  standalone: true
})
export class LeiPipe implements PipeTransform {
  private static formatter = new Intl.NumberFormat('ro-RO', {
    maximumFractionDigits: 0
  });

  transform(value: number | null | undefined, withSuffix: boolean = true): string {
    if (value === null || value === undefined || isNaN(value)) return '—';
    const formatted = LeiPipe.formatter.format(value);
    return withSuffix ? `${formatted} lei` : formatted;
  }
}
