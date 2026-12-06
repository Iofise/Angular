import { Component, DestroyRef, EventEmitter, Input, Output, afterNextRender, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { PendingStay, ReservationService } from '../services/reservation';
import { CABIN_TYPE, CABINS, Cabin, MIN_NIGHTS } from '../data/cabins';
import { LeiPipe } from '../pipes/lei.pipe';
import { I18n, TPipe } from '../i18n/i18n';
import { NzButtonModule } from 'ng-zorro-antd/button';

export interface RangeSelection {
  cabin: string;
  checkIn: string;   // prima noapte
  checkOut: string;  // dimineața plecării (ultima noapte + 1 zi)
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

const DAYS_WIDE = 14;
/** Pe telefon încap 7 zile cu celule de 44px, fără derulare pe orizontală. */
const DAYS_NARROW = 7;

@Component({
  selector: 'app-availability-calendar',
  standalone: true,
  imports: [LeiPipe, TPipe, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cal">

      <header class="cal-head">
        <div class="cal-head-text">
          <p class="cal-range">{{ rangeLabel() }}</p>
          <p class="cal-hint" aria-live="polite">
            @if (noSingleCabin()) {
              {{ 'Nicio cabană nu e liberă pe toată perioada; alege alte nopți.' | t }}
            } @else if (!selection()) {
              {{ 'Alege noaptea de sosire, apoi ultima noapte. Minimum {0} nopți.' | t: minNights }}
            } @else if (!selection()?.end) {
              {{ 'Acum alege ultima noapte din același rând.' | t }}
            } @else {
              {{ 'Apasă pe altă noapte ca să reiei selecția.' | t }}
            }
          </p>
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

      @if (availabilityFailed()) {
        <div class="load-error" role="alert">
          <span>{{ 'Nu am putut încărca zilele ocupate. Calendarul poate arăta ca liber ce nu e.' | t }}</span>
          <button nz-button nzSize="small" (click)="retryAvailability()">{{ 'Reîncearcă' | t }}</button>
        </div>
      }

      <div class="cal-scroll">
        <table class="cal-grid" [class.is-pooled]="pooled" role="table" [attr.aria-label]="('Disponibilitate' | t) + ', ' + rangeLabel()">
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
                  @if (pooled) {
                    <!-- Un singur rând: o cabană A-frame și un brad desenate, numele rămâne pentru cititoarele de ecran -->
                    <svg class="row-icon" viewBox="0 0 44 30" width="44" height="30" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M2 27 16.3 0.8M28 27 13.7 0.8M7.6 18h14.8M12.8 27v-5.2h4.4V27"></path>
                      <path d="M36 9l-5 9h3l-3.5 6h11L38 18h3z" class="fir"></path>
                      <path d="M36 24v3M1 27h42"></path>
                    </svg>
                    <span class="sr-only">{{ cabin.name }}</span>
                  } @else {
                    <span class="row-name">{{ cabin.name }}</span>
                    <span class="row-meta">{{ cabin.capacity | t }}, {{ cabin.price | lei:true:false }}</span>
                  }
                </th>

                @for (d of days(); track d.iso) {
                  <td class="cal-cell-wrap" role="cell" [class.is-month-start]="d.monthStart">
                    <button
                      type="button"
                      class="cell"
                      [class]="'cell state-' + state(cabin.name, d.iso)"
                      [disabled]="state(cabin.name, d.iso) === 'busy' || state(cabin.name, d.iso) === 'past'"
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

      <footer class="cal-legend">
        <span><i class="key key-free"></i> {{ 'Liber' | t }}</span>
        <span><i class="key key-busy"></i> {{ 'Ocupat' | t }}</span>
        <span><i class="key key-sel"></i> {{ 'Selectat' | t }}</span>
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

    .is-pooled .cal-corner,
    .is-pooled .cal-row-head { min-width: 64px; padding: 0 12px 0 0; text-align: center; }
    .row-icon { display: block; margin-inline: auto; color: var(--bone, #DCD5CD); }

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
      /* Un singur rând: zilele de deasupra spun destul, iconul ar sta singur pe un rând gol */
      .is-pooled .cal-row-head { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
      .cal-day, .cal-cell-wrap { min-width: 0; text-align: center; }
      .cal-cell-wrap { padding: 2px 1px; }
      .cell { min-width: 0; height: 44px; }
    }

    @media (pointer: coarse) {
      .cal-nav button { width: 44px; height: 44px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .cell, .cal-nav button { transition: none; }
    }
  `]
})
export class AvailabilityCalendarComponent {
  private reservationService = inject(ReservationService);
  private i18n = inject(I18n);
  readonly availabilityFailed = this.reservationService.availabilityFailed;

  /** Câte zile arată calendarul: 14 pe ecran lat, 7 pe telefon. */
  readonly span = signal(DAYS_WIDE);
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
  /** Pe rândul comun, ultima noapte aleasă cerea o perioadă pe care nicio cabană nu o are liberă de la cap la coadă. */
  noSingleCabin = signal(false);
  selection = signal<{ cabin: string; start: string; end: string | null } | null>(null);

  private today = this.startOfDay(new Date());

  private destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      // Perioadele ocupate vin de la server, fără numele clienților
      void this.reservationService.loadAvailability().then(() => this.applyInitialStay());

      const narrow = window.matchMedia('(max-width: 640px)');
      const apply = () => this.span.set(narrow.matches ? DAYS_NARROW : DAYS_WIDE);
      apply();
      narrow.addEventListener('change', apply);
      this.destroyRef.onDestroy(() => narrow.removeEventListener('change', apply));
    });
  }
  private todayIso = this.iso(this.today);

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
    if (this.busy()[cabin]?.has(iso)) return 'busy';

    const sel = this.selection();
    if (sel && sel.cabin === cabin) {
      if (!sel.end) return iso === sel.start ? 'only' : 'free';
      if (iso === sel.start) return 'start';
      if (iso === sel.end) return 'end';
      if (iso > sel.start && iso < sel.end) return 'mid';
    }
    return 'free';
  }

  onCell(cabin: Omit<Cabin, 'slug'>, iso: string): void {
    const sel = this.selection();
    this.noSingleCabin.set(false);

    if (!sel || sel.cabin !== cabin.name || sel.end || iso <= sel.start) {
      this.selection.set({ cabin: cabin.name, start: iso, end: null });
      this.rangeChange.emit(null);
      return;
    }

    if (this.hasBusyBetween(cabin.name, sel.start, iso)) {
      // Pe rândul comun zilele par libere, așa că oaspetele trebuie să afle de ce a reînceput selecția
      this.noSingleCabin.set(cabin.name === CABIN_TYPE.name);
      this.selection.set({ cabin: cabin.name, start: iso, end: null });
      this.rangeChange.emit(null);
      return;
    }

    const nights = this.nightsBetween(sel.start, iso) + 1;
    this.selection.set({ cabin: cabin.name, start: sel.start, end: iso });

    this.rangeChange.emit({
      cabin: cabin.name,
      checkIn: sel.start,
      checkOut: this.iso(this.addDays(new Date(iso), 1)),
      nights,
      pricePerNight: cabin.price,
      total: cabin.price * nights,
      maxGuests: cabin.maxGuests
    });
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
    // Sosirea pe al doilea loc din calendar, ca selecția să se vadă
    this.offset.set(Math.max(0, this.nightsBetween(this.todayIso, stay.checkIn) - 1));
    this.onCell(cabin, stay.checkIn);
    this.onCell(cabin, last);
  }

  retryAvailability(): void {
    void this.reservationService.loadAvailability();
  }

  shift(by: number): void {
    this.offset.update(v => Math.max(0, v + by));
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
