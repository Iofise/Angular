import { Component, DestroyRef, EventEmitter, Input, Output, afterNextRender, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { PendingStay, ReservationService } from '../services/reservation';
import { CABIN_TYPE, CABINS, Cabin, MIN_NIGHTS } from '../data/cabins';
import { LeiPipe } from '../pipes/lei.pipe';
import { I18n, TPipe } from '../i18n/i18n';
import { NzButtonModule } from 'ng-zorro-antd/button';

export interface RangeSelection {
  cabin: string;
  checkIn: string;   // prima noapte
  checkOut: string;  // ziua plecării: ultima noapte e cea dinainte, iar noaptea acestei zile rămâne liberă pentru alții
  nights: number;
  pricePerNight: number;
  total: number;
  maxGuests: number;
}

interface DayCell {
  iso: string;
  dow: string;
  dayNum: string;
  weekend: boolean;
  monthStart: boolean;
}

interface MonthCell { iso: string; day: number; }
interface Month { key: string; title: string; weeks: (MonthCell | null)[][]; }

let calendarCount = 0;

const DAYS_WIDE = 14;
/** Pe telefon încap 7 zile cu celule de 44px, fără derulare pe orizontală. */
const DAYS_NARROW = 7;

@Component({
  selector: 'app-availability-calendar',
  standalone: true,
  imports: [LeiPipe, TPipe, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cal" [class.pooled]="pooled">

      @if (pooled) {
        <!-- Clientul vede un calendar de luni: titlul lunii, zilele săptămânii, zilele în rânduri de câte șapte -->
        <div class="cal-top">
          <p class="cal-lead" aria-live="polite">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"></rect><path d="M3.5 10h17 M8 3v4 M16 3v4"></path></svg>
            <span>{{ hint() | t: minNights }}</span>
          </p>
          <div class="month-navs">
            <button type="button" class="month-nav" (click)="shiftMonths(-1)" [disabled]="monthOffset() === 0" [attr.aria-label]="'Luna anterioară' | t">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <button type="button" class="month-nav" (click)="shiftMonths(1)" [attr.aria-label]="'Luna următoare' | t">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>
          </div>
        </div>
      } @else {
        <header class="cal-head">
          <div class="cal-head-text">
            <p class="cal-range">{{ rangeLabel() }}</p>
            <p class="cal-hint" aria-live="polite">{{ hint() | t: minNights }}</p>
          </div>

          <div class="cal-nav">
            <button type="button" (click)="shift(-span())" [disabled]="offset() === 0" [attr.aria-label]="'Perioada anterioară' | t">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <button type="button" (click)="shift(span())" [attr.aria-label]="'Perioada următoare' | t">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>
          </div>
        </header>
      }

      @if (availabilityFailed()) {
        <div class="load-error" role="alert">
          <span>{{ 'Nu am putut încărca zilele ocupate. Calendarul poate arăta ca liber ce nu e.' | t }}</span>
          <button nz-button nzSize="small" (click)="retryAvailability()">{{ 'Reîncearcă' | t }}</button>
        </div>
      }

      @if (pooled) {
        <div class="cal-months">
          @for (m of months(); track m.key) {
            <div class="month">
              <p class="month-title" [id]="uid + m.key">{{ m.title }}</p>

              <table [attr.aria-labelledby]="uid + m.key">
                <thead>
                  <tr>
                    @for (w of weekdays(); track $index) {
                      <th scope="col" [attr.abbr]="w.long"><span aria-hidden="true">{{ w.short }}</span><span class="sr-only">{{ w.long }}</span></th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (week of m.weeks; track $index) {
                    <tr>
                      @for (c of week; track $index) {
                        <td>
                          @if (c) {
                            @let st = state(cabinName, c.iso);
                            <button
                              type="button"
                              [class]="'cell state-' + st"
                              [class.is-today]="c.iso === todayIso"
                              [disabled]="st === 'past' || (st === 'busy' && !canDepart(cabinName, c.iso))"
                              [attr.aria-label]="cabinName + ' ' + c.iso"
                              [attr.aria-pressed]="st === 'free' || st === 'busy' || st === 'past' ? null : true"
                              [attr.aria-current]="c.iso === todayIso ? 'date' : null"
                              [attr.data-day]="c.day"
                              (click)="onCell(rows()[0], c.iso)"></button>
                          }
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      } @else {
        <div class="cal-scroll">
          <table class="cal-grid" role="table" [attr.aria-label]="('Disponibilitate' | t) + ', ' + rangeLabel()">
            <thead role="rowgroup">
              <tr role="row">
                <th class="cal-corner" role="columnheader"><span class="sr-only">{{ 'Cabană' | t }}</span></th>
                @for (d of days(); track d.iso) {
                  <th class="cal-day" role="columnheader" [class.is-weekend]="d.weekend" [class.is-month-start]="d.monthStart">
                    <span class="dow">{{ d.dow }}</span>
                    <span class="num">{{ d.dayNum }}</span>
                  </th>
                }
              </tr>
            </thead>

            <tbody role="rowgroup">
              @for (cabin of rows(); track cabin.name) {
                <tr role="row">
                  <th class="cal-row-head" role="rowheader">
                    <span class="row-name">{{ cabin.name }}</span>
                    <span class="row-meta">{{ cabin.capacity | t }}, {{ cabin.price | lei:true:false }}</span>
                  </th>

                  @for (d of days(); track d.iso) {
                    <td class="cal-cell-wrap" role="cell" [class.is-month-start]="d.monthStart">
                      <button
                        type="button"
                        class="cell"
                        [class]="'cell state-' + state(cabin.name, d.iso)"
                        [disabled]="state(cabin.name, d.iso) === 'past' || (state(cabin.name, d.iso) === 'busy' && !canDepart(cabin.name, d.iso))"
                        [attr.aria-label]="cabin.name + ' ' + d.iso"
                        (click)="onCell(cabin, d.iso)">
                      </button>
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <footer class="cal-legend" [class.is-months]="pooled">
        <span><i class="key key-free"></i> {{ 'Liber' | t }}</span>
        <span><i class="key key-busy"></i> {{ 'Ocupat' | t }}</span>
        <span><i class="key key-sel"></i> {{ 'Selectat' | t }}</span>
        @if (pooled) {
          <span><i class="key key-today"></i> {{ 'Azi' | t }}</span>
        }
      </footer>

    </div>
  `,
  styles: [`
    .cal { display: block; }

    .cal-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 18px;
    }

    .cal-range {
      margin: 0 0 4px 0;
      font-family: var(--font-display, Georgia, serif);
      font-size: 17px;
      color: var(--birch, #F6F2EC);
    }

    .cal-hint {
      margin: 0;
      font-size: 13px;
      color: var(--dim, #6F6862);
      line-height: 1.5;
    }

    .cal-nav { display: flex; gap: 8px; flex-shrink: 0; }

    .cal-nav button {
      width: 34px;
      height: 34px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      color: var(--bone, #DCD5CD);
      border: 1px solid var(--hairline-hi, rgba(255,255,255,0.12));
      border-radius: 6px;
      cursor: pointer;
      transition: border-color 0.2s ease, color 0.2s ease, background-color 0.2s ease;
    }

    .cal-nav button:hover:not(:disabled) {
      background: var(--surface-2, #201A17);
      color: var(--birch, #F6F2EC);
    }

    .cal-nav button:disabled { opacity: 0.35; cursor: not-allowed; }

    .cal-scroll {
      overflow-x: auto;
      overscroll-behavior-x: contain;
      -webkit-overflow-scrolling: touch;
    }

    .cal-grid {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
    }

    .cal-corner,
    .cal-row-head {
      position: sticky;
      left: 0;
      z-index: 2;
      /* Aceeași culoare ca suprafața pe care stă calendarul, altfel coloana lipită apare ca o cutie */
      background: var(--cal-bg, var(--surface, #191412));
      text-align: left;
      min-width: 168px;
      padding: 0 14px 0 0;
    }

    .cal-day {
      padding: 0 0 12px 0;
      font-weight: 400;
      min-width: 40px;
    }

    .cal-day .dow {
      display: block;
      font-size: 10px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--dim, #6F6862);
      margin-bottom: 3px;
    }

    .cal-day .num {
      display: block;
      font-size: 13.5px;
      color: var(--bone, #DCD5CD);
    }

    .cal-day.is-weekend .num { color: var(--ember-text, #C99464); }

    .cal-day.is-month-start,
    .cal-cell-wrap.is-month-start { border-left: 1px solid var(--hairline-hi, rgba(255,255,255,0.12)); }

    .cal-row-head { padding: 8px 14px 8px 0; vertical-align: middle; }

    .row-name {
      display: block;
      font-size: 14px;
      font-weight: 600;
      color: var(--birch, #F6F2EC);
    }

    .row-meta {
      display: block;
      font-size: 11.5px;
      color: var(--dim, #6F6862);
      margin-top: 2px;
    }

    .cal-cell-wrap { padding: 3px 2px; }

    .cell {
      display: block;
      width: 100%;
      min-width: 34px;
      height: 40px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 4px;
      background: var(--surface-2, #201A17);
      cursor: pointer;
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }

    .cell:hover:not(:disabled) {
      background: var(--surface-3, #2A221D);
      border-color: var(--hairline-hi, rgba(255,255,255,0.12));
    }

    .cell:focus-visible {
      outline: 2px solid var(--ember-text, #C99464);
      outline-offset: 1px;
    }

    .cell.state-busy {
      cursor: not-allowed;
      background:
        repeating-linear-gradient(
          -45deg,
          rgba(255,255,255,0.05) 0px,
          rgba(255,255,255,0.05) 1px,
          transparent 1px,
          transparent 5px
        );
      border-color: transparent;
    }

    .cell.state-past {
      cursor: not-allowed;
      background: transparent;
      opacity: 0.4;
    }

    .cell.state-start,
    .cell.state-end,
    .cell.state-mid {
      background: var(--ember, #A0602F);
      border-color: var(--ember, #A0602F);
    }

    .cell.state-start { border-radius: 4px 0 0 4px; }
    .cell.state-mid   { border-radius: 0; }
    .cell.state-end   { border-radius: 0 4px 4px 0; }
    .cell.state-only  {
      background: var(--ember-dim, rgba(160,96,47,0.14));
      border-color: var(--ember, #A0602F);
      border-radius: 4px;
    }

    .cal-legend {
      display: flex;
      gap: 20px;
      padding-top: 18px;
      margin-top: 14px;
      border-top: 1px solid var(--hairline-soft, rgba(255,255,255,0.045));
      font-size: 12px;
      color: var(--dim, #6F6862);
    }

    .cal-legend span { display: inline-flex; align-items: center; gap: 7px; }

    .key {
      width: 13px;
      height: 13px;
      border-radius: 3px;
      display: inline-block;
    }

    .key-free { background: var(--surface-2, #201A17); border: 1px solid var(--hairline, rgba(255,255,255,0.07)); }
    .key-busy {
      background: repeating-linear-gradient(-45deg, rgba(255,255,255,0.14) 0px, rgba(255,255,255,0.14) 1px, transparent 1px, transparent 5px);
      border: 1px solid var(--hairline, rgba(255,255,255,0.07));
    }
    .key-sel { background: var(--ember, #A0602F); }

    /* ---- Calendarul clientului: luni, ca pe hârtie ---- */
    /* Doar calendarul clientului își măsoară locul; tabelul adminului își păstrează lățimea de până acum */
    .cal.pooled { container-type: inline-size; }

    .cal-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px 16px;
      margin: 0 0 20px 0;
    }
    .cal-lead {
      display: flex;
      flex: 1 1 220px;
      align-items: center;
      gap: 12px;
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: var(--smoke, #9C948C);
    }
    .cal-lead svg { flex: none; color: var(--ember-text, #C99464); }
    .month-navs { display: flex; flex: none; gap: 8px; }

    .cal-months { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }

    /* Fiecare lună e o foaie așezată pe fundal: lumina vine de sus (un fir pe margine), umbra cade dedesubt */
    .month {
      --ease: cubic-bezier(0.2, 0.7, 0.2, 1);
      padding: 18px 16px 12px;
      border-radius: 14px;
      border: 1px solid var(--hairline, rgba(255,255,255,0.07));
      background: var(--surface, #191412);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 1px 2px rgba(0, 0, 0, 0.4), 0 18px 32px -22px rgba(0, 0, 0, 0.9);
      animation: month-in 0.45s var(--ease) backwards;
    }
    @keyframes month-in { from { opacity: 0; translate: 0 10px; } }

    .month-title {
      margin: 0 0 4px;
      text-align: center;
      font-family: var(--font-display, Georgia, serif);
      font-size: 21px;
      letter-spacing: -0.01em;
      color: var(--birch, #F6F2EC);
    }
    .month-nav {
      width: 44px;
      height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: 1px solid var(--hairline-hi, rgba(255,255,255,0.12));
      border-radius: 50%;
      background: var(--surface, #191412);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 4px 8px -5px rgba(0, 0, 0, 0.8);
      color: var(--bone, #DCD5CD);
      cursor: pointer;
      transition: background-color 0.2s ease, color 0.2s ease, translate 0.12s ease, box-shadow 0.12s ease;
    }
    .month-nav:hover:not(:disabled) { background: var(--surface-2, #201A17); color: var(--birch, #F6F2EC); }
    .month-nav:active:not(:disabled) { translate: 0 1px; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 1px 2px rgba(0, 0, 0, 0.8); }
    .month-nav:disabled { opacity: 0.3; cursor: not-allowed; }
    .month-nav:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }

    .month table { width: 100%; table-layout: fixed; border-collapse: collapse; }
    .month th {
      padding: 10px 0 8px;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--dim, #948C84);
    }
    .month th:nth-child(n+6) { color: var(--ember-text, #C99464); }
    .month td { padding: 2px 0; text-align: center; }

    .month .cell {
      position: relative;
      display: block;
      width: 100%;
      min-width: 0;
      height: 44px;
      padding: 0;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--bone, #DCD5CD);
      font: inherit;
      font-size: 14.5px;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: background-color 0.15s ease, box-shadow 0.15s ease, scale 0.12s ease;
    }
    .month .cell.state-free:hover { background: var(--surface-2, #201A17); box-shadow: inset 0 0 0 1px var(--hairline-hi, rgba(255,255,255,0.12)); }
    .month .cell:active:not(:disabled) { scale: 0.94; }

    .month .cell.state-past { background: transparent; opacity: 0.32; cursor: default; }
    .month .cell.state-busy {
      background: transparent;
      color: var(--dim, #948C84);
      text-decoration: line-through;
      text-decoration-thickness: 1px;
      cursor: not-allowed;
    }

    /* Cifra se desenează din atribut: numele butonului e data întreagă („Cabana 2026-12-01”), iar un text vizibil
       care nu se află în nume ar încălca regula „eticheta conține textul vizibil” */
    .month .cell::before { content: attr(data-day); }

    /* Azi: un punct sub cifră */
    .month .cell.is-today::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: 6px;
      width: 4px;
      height: 4px;
      margin-left: -2px;
      border-radius: 50%;
      background: var(--ember-text, #C99464);
    }

    /* Perioada aleasă: o bandă între ziua sosirii și ziua plecării, cu capetele pline, ca două piese apăsate în foaie */
    .month .cell.state-mid {
      background: var(--ember-dim, rgba(160,96,47,0.14));
      border-radius: 0;
      color: var(--birch, #F6F2EC);
    }
    .month .cell.state-start,
    .month .cell.state-end {
      background: var(--ember, #A0602F);
      color: #fff;
      font-weight: 600;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 5px 10px -5px rgba(0, 0, 0, 0.8);
    }
    .month .cell.state-start { border-radius: 10px 0 0 10px; }
    .month .cell.state-end { border-radius: 0 10px 10px 0; }
    .month .cell.state-only {
      background: var(--ember-dim, rgba(160,96,47,0.14));
      box-shadow: inset 0 0 0 1px var(--ember, #A0602F);
      color: var(--birch, #F6F2EC);
    }
    /* La capătul unui rând banda se rotunjește, ca să nu pară tăiată */
    .month td:first-child .state-mid { border-radius: 10px 0 0 10px; }
    .month td:last-child .state-mid { border-radius: 0 10px 10px 0; }
    .month td:first-child .state-end, .month td:last-child .state-start { border-radius: 10px; }
    .month .cell.state-start.is-today::after, .month .cell.state-end.is-today::after { background: #fff; }
    .month .cell:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 1px; z-index: 1; }

    .cal-legend.is-months { justify-content: center; margin-top: 18px; }
    .cal-legend.is-months .key-free { background: transparent; }
    .cal-legend.is-months .key-busy {
      background: linear-gradient(to top right, transparent calc(50% - 0.5px), var(--dim, #948C84) 50%, transparent calc(50% + 0.5px));
    }
    .key-today { position: relative; background: transparent; }
    .key-today::after { content: ''; position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px 0 0 -2.5px; border-radius: 50%; background: var(--ember-text, #C99464); }

    /* Într-un loc îngust (telefon, card de cont) rămâne o singură lună, cu aceleași săgeți; decide lățimea locului, nu a ecranului */
    @container (max-width: 680px) {
      .cal-months { grid-template-columns: minmax(0, 1fr); }
      .month:nth-child(n+2) { display: none; }
    }
    /* Pe un telefon, 7 celule de 44px nu încap între chenarele foii: foaia își strânge marginile */
    @container (max-width: 340px) {
      .month { padding-inline: 4px; }
    }

    @media (max-width: 640px) {
      .cal-head { flex-direction: column; }

      /* Titlul cabanei stă deasupra celulelor ei, iar cele 7 zile umplu lățimea: nimic de derulat, nimic acoperit */
      .cal-scroll { overflow: visible; }
      .cal-grid, .cal-grid thead, .cal-grid tbody { display: block; }
      .cal-grid tr { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
      .cal-corner { display: none; }
      .cal-row-head {
        grid-column: 1 / -1;
        position: static;
        min-width: 0;
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        column-gap: 12px;
        padding: 18px 0 6px;
      }
      .row-meta { margin-top: 0; }
      .cal-day, .cal-cell-wrap { min-width: 0; text-align: center; }
      .cal-cell-wrap { padding: 2px 1px; }
      .cell { min-width: 0; height: 44px; }
    }

    @media (pointer: coarse) {
      .cal-nav button { width: 44px; height: 44px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .cell, .cal-nav button, .month-nav { transition: none; }
      .month { animation: none; }
    }
  `]
})
export class AvailabilityCalendarComponent {
  private reservationService = inject(ReservationService);
  private i18n = inject(I18n);
  readonly availabilityFailed = this.reservationService.availabilityFailed;

  /** Câte zile arată tabelul adminului: 14 pe ecran lat, 7 pe telefon. */
  readonly span = signal(DAYS_WIDE);
  /** Calendarul clientului: două luni; într-un loc îngust (telefon, card) o ascunde CSS-ul pe a doua. */
  readonly monthOffset = signal(0);
  /** Prefix pentru id-urile titlurilor de lună, unic pe pagină. */
  readonly uid = `cal${++calendarCount}-`;
  readonly minNights = MIN_NIGHTS;

  /** Clientul vede un singur rând pentru cabanele la fel (ocupat doar când sunt toate ocupate); adminul vede fiecare cabană. */
  @Input() pooled = false;
  rows(): Omit<Cabin, 'slug'>[] { return this.pooled ? [CABIN_TYPE] : CABINS; }

  @Output() rangeChange = new EventEmitter<RangeSelection | null>();

  /** Perioada aleasă pe pagina principală, înainte de cont; se aplică abia după ce știm zilele ocupate. */
  @Input() initialStay: PendingStay | null = null;
  /** Perioada adusă a trecut, e prea scurtă sau între timp s-a ocupat: pagina spune de ce calendarul e gol. */
  @Output() initialRejected = new EventEmitter<void>();

  offset = signal(0);
  /** Pe rândul comun, ziua plecării aleasă cerea o perioadă pe care nicio cabană nu o are liberă de la cap la coadă. */
  noSingleCabin = signal(false);
  selection = signal<{ cabin: string; start: string; end: string | null } | null>(null);

  private today = this.startOfDay(new Date());

  private destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      // Perioadele ocupate vin de la server, fără numele clienților
      void this.reservationService.loadAvailability().then(() => this.applyInitialStay());

      const narrow = window.matchMedia('(max-width: 640px)');
      const apply = () => {
        this.span.set(narrow.matches ? DAYS_NARROW : DAYS_WIDE);
      };
      apply();
      narrow.addEventListener('change', apply);
      this.destroyRef.onDestroy(() => narrow.removeEventListener('change', apply));
    });
  }
  readonly todayIso = this.iso(this.today);
  get cabinName(): string { return this.rows()[0].name; }

  days = computed<DayCell[]>(() => {
    const out: DayCell[] = [];
    for (let i = 0; i < this.span(); i++) {
      const d = this.addDays(this.today, this.offset() + i);
      const dow = new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'short' }).format(d).replace('.', '');
      out.push({
        iso: this.iso(d),
        dow: dow.charAt(0).toUpperCase() + dow.slice(1),
        dayNum: String(d.getDate()),
        weekend: d.getDay() === 0 || d.getDay() === 6,
        monthStart: d.getDate() === 1 && i > 0
      });
    }
    return out;
  });

  /** Ce îi spune calendarul oaspetelui acum */
  hint = computed(() =>
    this.noSingleCabin() ? 'Nicio cabană nu e liberă pe toată perioada; alege alte nopți.'
    : !this.selection() ? 'Alege ziua sosirii, apoi ziua plecării. Minimum {0} nopți.'
    : !this.selection()?.end ? 'Acum alege ziua plecării din același rând.'
    : 'Apasă pe altă zi ca să reiei selecția.');

  /** Zilele săptămânii, de luni, în limba paginii */
  weekdays = computed(() => {
    const fmt = (style: 'short' | 'long', d: Date) => new Intl.DateTimeFormat(this.i18n.locale(), { weekday: style }).format(d);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(2024, 0, 1 + i); // 1 ianuarie 2024 e luni
      const short = fmt('short', d).replace('.', '');
      return { short: short.charAt(0).toUpperCase() + short.charAt(1), long: fmt('long', d) };
    });
  });

  months = computed<Month[]>(() => {
    const title = new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', year: 'numeric' });
    return Array.from({ length: 2 }, (_, i) => {
      const first = new Date(this.today.getFullYear(), this.today.getMonth() + this.monthOffset() + i, 1);
      const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const cells: (MonthCell | null)[] = Array.from({ length: (first.getDay() + 6) % 7 }, () => null);
      for (let day = 1; day <= days; day++) cells.push({ iso: this.iso(new Date(first.getFullYear(), first.getMonth(), day)), day });
      while (cells.length % 7) cells.push(null);
      const text = title.format(first);
      return {
        key: this.iso(first),
        title: text.charAt(0).toUpperCase() + text.slice(1),
        weeks: Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7)),
      };
    });
  });

  rangeLabel = computed(() => {
    const list = this.days();
    if (!list.length) return '';
    const first = new Date(list[0].iso);
    const last = new Date(list[list.length - 1].iso);
    const fmt = (d: Date, withMonth: boolean) =>
      new Intl.DateTimeFormat(this.i18n.locale(), withMonth ? { day: 'numeric', month: 'long' } : { day: 'numeric' }).format(d);
    const sameMonth = first.getMonth() === last.getMonth();
    return `${fmt(first, !sameMonth)} – ${fmt(last, true)} ${last.getFullYear()}`;
  });

  private busy = computed<Record<string, Set<string>>>(() => {
    const map: Record<string, Set<string>> = {};
    for (const res of this.reservationService.busySignal()) {
      const set = map[res.cabinType] ?? (map[res.cabinType] = new Set<string>());
      let cursor = this.startOfDay(new Date(res.checkIn));
      const end = this.startOfDay(new Date(res.checkOut));
      while (cursor < end) {
        set.add(this.iso(cursor));
        cursor = this.addDays(cursor, 1);
      }
    }
    const sets = CABINS.map(c => map[c.name] ?? new Set<string>());
    map[CABIN_TYPE.name] = new Set([...sets[0]].filter(day => sets.every(set => set.has(day))));
    return map;
  });

  state(cabin: string, iso: string): 'past' | 'busy' | 'free' | 'start' | 'mid' | 'end' | 'only' {
    if (iso < this.todayIso) return 'past';

    const sel = this.selection();
    const mine = sel && sel.cabin === cabin ? sel : null;
    // Ziua plecării nu e o noapte a sejurului: se vede ca sfârșit și când în aceeași zi începe alt sejur
    if (mine?.end && iso === mine.end) return 'end';
    if (this.busy()[cabin]?.has(iso)) return 'busy';

    if (mine) {
      if (!mine.end) return iso === mine.start ? 'only' : 'free';
      if (iso === mine.start) return 'start';
      if (iso > mine.start && iso < mine.end) return 'mid';
    }
    return 'free';
  }

  onCell(cabin: Omit<Cabin, 'slug'>, iso: string): void {
    const sel = this.selection();
    this.noSingleCabin.set(false);

    // A doua zi aleasă e ziua plecării: sejurul are nopțile de la sosire până în ajunul ei, iar sejurul minim se păzește aici
    if (!sel || sel.cabin !== cabin.name || sel.end || this.nightsBetween(sel.start, iso) < MIN_NIGHTS) {
      this.selection.set({ cabin: cabin.name, start: iso, end: null });
      this.rangeChange.emit(null);
      return;
    }

    if (this.hasBusyBetween(cabin.name, sel.start, this.iso(this.addDays(new Date(iso), -1)))) {
      // Pe rândul comun zilele par libere, așa că oaspetele trebuie să afle de ce a reînceput selecția
      this.noSingleCabin.set(cabin.name === CABIN_TYPE.name);
      this.selection.set({ cabin: cabin.name, start: iso, end: null });
      this.rangeChange.emit(null);
      return;
    }

    const nights = this.nightsBetween(sel.start, iso);
    this.selection.set({ cabin: cabin.name, start: sel.start, end: iso });

    this.rangeChange.emit({
      cabin: cabin.name,
      checkIn: sel.start,
      checkOut: iso,
      nights,
      pricePerNight: cabin.price,
      total: cabin.price * nights,
      maxGuests: cabin.maxGuests
    });
  }

  /** După alegerea sosirii, ziua plecării poate fi și o zi în care începe alt sejur: noaptea ei nu e a noastră. */
  canDepart(cabin: string, iso: string): boolean {
    const sel = this.selection();
    if (!sel || sel.end || sel.cabin !== cabin || iso < this.todayIso || this.nightsBetween(sel.start, iso) < MIN_NIGHTS) return false;
    return !this.hasBusyBetween(cabin, sel.start, this.iso(this.addDays(new Date(iso), -1)));
  }

  /** Aceleași reguli ca la două clicuri pe calendar, plus zilele trecute și sejurul minim. */
  private applyInitialStay(): void {
    const stay = this.initialStay;
    if (!stay || this.availabilityFailed()) return;
    const cabin = this.rows()[0];
    const last = this.iso(this.addDays(new Date(stay.checkIn), this.nightsBetween(stay.checkIn, stay.checkOut) - 1));
    if (stay.checkIn < this.todayIso || this.nightsBetween(stay.checkIn, stay.checkOut) < MIN_NIGHTS
        || this.hasBusyBetween(cabin.name, stay.checkIn, last)) {
      this.initialRejected.emit();
      return;
    }
    // Sosirea pe al doilea loc din calendar, ca selecția să se vadă; la luni, luna sosirii vine prima
    this.offset.set(Math.max(0, this.nightsBetween(this.todayIso, stay.checkIn) - 1));
    const arrival = new Date(stay.checkIn);
    this.monthOffset.set(Math.max(0, (arrival.getFullYear() - this.today.getFullYear()) * 12 + arrival.getMonth() - this.today.getMonth()));
    this.onCell(cabin, stay.checkIn);
    this.onCell(cabin, stay.checkOut);
  }

  retryAvailability(): void {
    void this.reservationService.loadAvailability();
  }

  shift(by: number): void {
    this.offset.update(v => Math.max(0, v + by));
  }

  shiftMonths(by: number): void {
    this.monthOffset.update(v => Math.max(0, v + by));
  }

  reset(): void {
    this.noSingleCabin.set(false);
    this.selection.set(null);
    this.rangeChange.emit(null);
  }

  // ---------- utilitare de dată (fără fus orar) ----------

  private startOfDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private addDays(d: Date, n: number): Date {
    const copy = this.startOfDay(d);
    copy.setDate(copy.getDate() + n);
    return copy;
  }

  private iso(d: Date): string {
    const m = `${d.getMonth() + 1}`.padStart(2, '0');
    const day = `${d.getDate()}`.padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  private nightsBetween(a: string, b: string): number {
    return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
  }

  private hasBusyBetween(cabin: string, start: string, end: string): boolean {
    // O zi cu o cabană liberă nu ajunge: oaspetele stă tot sejurul în aceeași cabană
    if (cabin === CABIN_TYPE.name) return CABINS.every(c => this.hasBusyBetween(c.name, start, end));
    const set = this.busy()[cabin];
    if (!set) return false;
    let cursor = this.startOfDay(new Date(start));
    const stop = this.startOfDay(new Date(end));
    while (cursor <= stop) {
      if (set.has(this.iso(cursor))) return true;
      cursor = this.addDays(cursor, 1);
    }
    return false;
  }
}
