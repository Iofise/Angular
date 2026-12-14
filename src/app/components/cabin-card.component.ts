import {
  Component, Input, Output, EventEmitter, ViewChild, ElementRef,
  signal, computed, afterNextRender, ChangeDetectionStrategy
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CardPhoto, PHOTO_COUNT } from '../data/gallery';
import { EuroPipe, LeiPipe } from '../pipes/lei.pipe';
import { TPipe } from '../i18n/i18n';
import { settledIndex } from './photo-viewer.component';

/**
 * Poza la care a rămas cardul: după galerie („Înapoi” sau săgeata spre cabane) cardul revine la ea, nu la prima.
 * shortcut: ține doar cât e deschisă pagina (la reîncărcare pornește de la prima), ceea ce ajunge pentru drumul card → galerie → înapoi.
 */
let lastIndex = 0;

@Component({
  selector: 'app-cabin-card',
  standalone: true,
  imports: [LeiPipe, EuroPipe, TPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="cabin-card">

      <div class="media">
        <div class="gallery">
          <!-- Un clic pe poză duce în galerie, la încăperea ei; pozele nu intră în Tab (14 opriri), încăperile de dedesubt da.
               loading e atribut static, nu legătură: o legătură ajunge după src, iar pozele ar porni din prima, deși cardul e mult sub ecran -->
          <div class="strip" #strip (scroll)="onScroll()" tabindex="0" role="group" [attr.aria-label]="('Fotografii' | t) + ': ' + title">
            @for (p of photos; track p.src) {
              <a class="slide" routerLink="/galerie" [fragment]="p.roomId" tabindex="-1" draggable="false">
                <img [src]="p.thumb" [style.object-position]="p.focus" [srcset]="p.thumb + ' 720w, ' + p.src + ' 1600w'" sizes="(min-width: 1240px) 700px, (min-width: 760px) 58vw, 100vw"
                     [alt]="(p.room | t) + ' – ' + (p.label | t)" loading="lazy" draggable="false" />
              </a>
            }
          </div>

          @let all = 'Toate cele {0} de fotografii' | t: total;
          <a class="all" routerLink="/galerie" [attr.aria-label]="all" [attr.title]="all">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect></svg>
          </a>

          @if (photos.length > 1) {
            <button type="button" class="nav prev" (click)="go(active() - 1)" [disabled]="active() === 0" [attr.aria-label]="'Imaginea anterioară' | t">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>

            <button type="button" class="nav next" (click)="go(active() + 1)" [disabled]="active() === photos.length - 1" [attr.aria-label]="'Imaginea următoare' | t">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>
          }
        </div>

        <!-- Încăperile: cea a pozei din față e marcată; un clic sare la prima ei poză -->
        <div class="rooms" #roomRow role="group" [attr.aria-label]="'Încăperi' | t">
          @for (r of roomList; track r.id; let i = $index) {
            <button type="button" [style.--i]="i" [class.on]="room() === r.id" [attr.aria-pressed]="room() === r.id" (click)="go(r.first)">{{ r.name | t }}</button>
          }
        </div>
      </div>

      <div class="card-details">
        <h3>{{ title }}</h3>

        <dl class="cabin-specs">
          <div><dt>{{ 'Capacitate' | t }}</dt><dd>{{ capacity | t }}</dd></div>
          <div><dt>{{ 'Camere' | t }}</dt><dd>{{ rooms | t }}</dd></div>
          <div><dt>{{ 'Paturi' | t }}</dt><dd>{{ beds | t }}</dd></div>
        </dl>

        <div class="card-footer">
          <p class="price">{{ price | lei:true:false }} <span>{{ '/ noapte' | t }} {{ price | euro }}</span></p>
          <button type="button" class="card-cta" (click)="onCardClick()">
            {{ 'Rezervă' | t }}
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </button>
        </div>
      </div>
    </article>

  `,
  styles: [`
    /* Cardul se așază după lățimea lui, nu a ecranului: lat, galeria stă lângă detalii */
    :host { display: block; container-type: inline-size; }

    .cabin-card {
      position: relative;
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
      background: var(--surface, #14100E);
      border: 1px solid var(--hairline, rgba(255,255,255,0.07));
      border-radius: var(--r-lg, 12px);
      transition: border-color 0.3s ease;
    }

    .cabin-card:hover { border-color: var(--hairline-hi, rgba(255,255,255,0.12)); }

    /* ---------- Galerie cu swipe ---------- */
    .gallery { position: relative; }

    .strip {
      display: flex;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior-x: contain;
    }

    .strip::-webkit-scrollbar { display: none; }

    .slide {
      position: relative;
      flex: 0 0 100%;
      scroll-snap-align: start;
      aspect-ratio: 4 / 3;
      background: var(--surface-2, #1A1512);
    }

    .slide { display: block; overflow: hidden; }
    .slide img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      user-select: none;
    }

    /* Toate pozele: doar iconul, jos în dreapta, peste poză (numele îl citesc cititoarele de ecran și apare la hover) */
    .all {
      position: absolute;
      right: 12px;
      bottom: 12px;
      z-index: 3;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: rgba(7, 6, 6, 0.72);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: var(--birch, #F6F2EC);
      transition: background-color 0.2s ease;
    }
    .all:hover { background: rgba(7, 6, 6, 0.92); color: var(--birch, #F6F2EC); }
    .all:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }

    .nav {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 32px;
      height: 32px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 50%;
      background: rgba(7, 6, 6, 0.72);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: var(--birch, #F6F2EC);
      cursor: pointer;
      opacity: 0;
      transition: opacity 0.25s ease, background-color 0.2s ease;
      z-index: 3;
    }

    .nav.prev { left: 10px; }
    .nav.next { right: 10px; }

    .cabin-card:hover .nav { opacity: 1; }
    .nav:hover { background: rgba(7, 6, 6, 0.92); }
    .nav:disabled { opacity: 0 !important; pointer-events: none; }
    .nav:focus-visible { opacity: 1; outline: 2px solid var(--ember-text, #C99464); }

    /* Încăperile, sub poză: text simplu, cea curentă subliniată; 44px înălțime, de atins cu degetul */
    .rooms {
      position: relative;
      display: flex;
      gap: 4px 20px;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 0 22px;
      border-bottom: 1px solid var(--hairline, rgba(255,255,255,0.07));
    }
    .rooms::-webkit-scrollbar { display: none; }
    .rooms button {
      flex: 0 0 auto;
      min-height: 44px;
      min-width: 44px;
      padding: 0;
      border: 0;
      border-bottom: 2px solid transparent;
      background: none;
      font: inherit;
      font-size: 13.5px;
      color: var(--smoke, #9C948C);
      cursor: pointer;
      transition: color 0.2s ease, border-color 0.2s ease;
    }
    .rooms button:hover { color: var(--bone, #DCD5CD); }
    .rooms button.on { color: var(--birch, #F6F2EC); border-bottom-color: var(--ember-text, #C99464); }
    .rooms button:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: -2px; }

    /* Pe ecran tactil nu există hover: săgețile se văd mereu, mari cât un deget, iar cardul nu „sare" după atingere */
    @media (pointer: coarse) {
      .all { width: 44px; height: 44px; }
      .nav { width: 44px; height: 44px; opacity: 1; }
      .card-cta { min-height: 44px; }
    }

    /* ---------- Conținut ---------- */
    .card-details {
      padding: 22px;
      display: flex;
      flex-direction: column;
      flex-grow: 1;
    }

    h3 {
      font-family: var(--font-display, Georgia, serif);
      color: var(--birch, #F6F2EC);
      margin: 0 0 8px 0;
      font-size: 21px;
      font-weight: 500;
      letter-spacing: -0.015em;
    }

    /* Câte un rând pe caracteristică: eticheta în stânga, valoarea în dreapta */
    .cabin-specs { margin: 0 0 24px 0; }

    .cabin-specs div {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 16px;
      padding: 11px 0;
      border-top: 1px solid var(--hairline-soft, rgba(255,255,255,0.045));
    }

    .cabin-specs dt { font-size: 13.5px; color: var(--dim, #6F6862); }

    .cabin-specs dd { margin: 0; font-size: 14px; color: var(--bone, #DCD5CD); text-align: right; }

    .card-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: auto;
    }

    .price {
      font-family: var(--font-display, Georgia, serif);
      color: var(--birch, #F6F2EC);
      margin: 0;
      font-weight: 500;
      font-size: 22px;
    }

    /* „/ noapte” stă mereu pe rândul lui, nu se rupe de preț doar când cardul e îngust */
    .price span {
      display: block;
      margin-top: 2px;
      font-family: var(--font-body, sans-serif);
      color: var(--dim, #6F6862);
      font-size: 13px;
      font-weight: 400;
    }

    .card-cta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 15px;
      font-family: var(--font-body, sans-serif);
      font-size: 13.5px;
      font-weight: 600;
      color: var(--on-ember, #F7F3EE);
      background: var(--ember, #A0602F);
      border: 1px solid var(--ember, #A0602F);
      border-radius: var(--r-sm, 6px);
      cursor: pointer;
      transition: gap 0.25s ease, filter 0.2s ease;
    }

    .card-cta:hover { gap: 10px; filter: brightness(1.1); }

    .card-cta:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }

    @container (min-width: 760px) {
      .cabin-card { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); }
      .rooms { border-bottom: 0; }
      .card-details { padding: 40px 40px 36px; justify-content: center; }
      /* Titlul, specificațiile și prețul stau grupate la mijloc, fără gol între ele */
      .card-footer { margin-top: 16px; }
      h3 { font-size: clamp(26px, 3vw, 34px); margin-bottom: 14px; }
      .price { font-size: 32px; font-variant-numeric: tabular-nums; }
      .card-cta { min-height: 48px; padding: 12px 22px; font-size: 15px; }
    }

    /* Pe touch, săgețile stau ascunse — swipe-ul e suficient */
    @media (hover: none) {
      .nav { display: none; }
    }

    @media (prefers-reduced-motion: reduce) {
      .cabin-card, .nav, .all, .rooms button, .card-cta { transition: none; }
    }

    /* La derulare, cardul se deschide ca din crestătura de la finalul filmului: marginile se desfac până la forma lui,
       pozele alunecă în ramele lor, încăperile și specificațiile intră pe rând. Doar transformări, fără estompări;
       fără suport sau cu mișcare redusă sau pe telefon, totul stă la locul lui. */
    /* Declarația animation nu stă prima în regulă: build-ul minifică înainte ca Angular să-i dea numelui cheii prefixul componentei,
       iar la prima declarație din regulă îl ratează (animația nu pornește în producție). De aceea câte un --ease înainte. */
    @supports (animation-timeline: view()) {
      @media (prefers-reduced-motion: no-preference) and (min-width: 641px) {
        :host { view-timeline: --card block; }
        .media { view-timeline: --media block; }

        .cabin-card {
          --ease: cubic-bezier(0.3, 0, 0.2, 1);
          animation: open var(--ease) backwards;
          animation-timeline: --card;
          animation-range: entry 16% entry 100%;
        }

        .slide img {
          scale: 1.12;
          animation: pan linear both;
          animation-timeline: --media;
          animation-range: cover 0% cover 100%;
        }

        .rooms button {
          --ease: cubic-bezier(0.2, 0.7, 0.2, 1);
          animation: chip var(--ease) backwards;
          animation-timeline: --card;
          animation-range: entry calc(42% + var(--i) * 4%) entry calc(80% + var(--i) * 4%);
        }
        .rooms button:nth-child(odd) { --tilt: -9deg; }
        .rooms button:nth-child(even) { --tilt: 9deg; }

        .card-details h3,
        .cabin-specs div,
        .card-footer {
          --ease: cubic-bezier(0.2, 0.7, 0.2, 1);
          animation: slide-in var(--ease) backwards;
          animation-timeline: --card;
        }
        .card-details h3 { animation-range: entry 40% entry 84%; }
        .cabin-specs div:nth-child(1) { animation-range: entry 48% entry 90%; }
        .cabin-specs div:nth-child(2) { animation-range: entry 55% entry 95%; }
        .cabin-specs div:nth-child(3) { animation-range: entry 62% entry 100%; }
        .card-footer { animation-range: entry 68% entry 100%; }
      }
    }
    @keyframes open {
      from { clip-path: inset(15% 13% round 64px); scale: 0.9; translate: 0 56px; }
      to { clip-path: inset(0 round 12px); scale: 1; translate: 0 0; }
    }
    /* Zoom 1.12 lasă 6% de fiecare parte: alunecarea de ±4% nu descoperă marginea, iar din poză se pierde puțin */
    @keyframes pan {
      from { translate: 0 -4%; }
      to { translate: 0 4%; }
    }
    @keyframes chip {
      from { scale: 0.5; rotate: var(--tilt, 0deg); translate: 0 18px; }
    }
    @keyframes slide-in {
      from { translate: 64px 0; }
    }
  `]
})
export class CabinCardComponent {
  @Input({ required: true }) title!: string;
  @Input({ required: true }) price!: number;
  @Input({ required: true }) photos: CardPhoto[] = [];
  @Input({ required: true }) capacity!: string;
  @Input({ required: true }) rooms!: string;
  @Input({ required: true }) beds!: string;

  @Output() cardClicked = new EventEmitter<string>();

  @ViewChild('strip') strip?: ElementRef<HTMLDivElement>;
  @ViewChild('roomRow') roomRow?: ElementRef<HTMLDivElement>;

  readonly total = PHOTO_COUNT;
  active = signal(0);

  constructor() {
    afterNextRender(() => {
      const el = this.strip?.nativeElement;
      if (!el || !lastIndex) return;
      el.scrollLeft = lastIndex * el.getBoundingClientRect().width;
      this.active.set(lastIndex);
      this.revealRoom();
    });
  }
  /** Încăperea pozei din față. */
  readonly room = computed(() => this.photos[this.active()]?.roomId);

  /** Încăperile din card, fiecare cu prima ei poză. */
  get roomList(): { id: string; name: string; first: number }[] {
    return this.photos.flatMap((p, i) => (i && this.photos[i - 1].roomId === p.roomId ? [] : [{ id: p.roomId, name: p.room, first: i }]));
  }

  go(index: number): void {
    const el = this.strip?.nativeElement;
    if (!el) return;

    const clamped = Math.max(0, Math.min(index, this.photos.length - 1));
    const from = this.active();
    // Un pas cu săgeata alunecă; saltul la altă încăpere nu trece prin pozele dintre ele: ajunge direct, iar poza nouă intră dinspre latura ei
    const jump = Math.abs(clamped - from) > 1;
    el.scrollTo({ left: clamped * el.getBoundingClientRect().width, behavior: jump ? 'auto' : 'smooth' });
    if (jump && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Pe poză, nu pe slide: un slide mutat ar muta și punctul lui de oprire din derulare; `transform` nu se bate cu `translate` din `pan`
      el.children[clamped]?.querySelector('img')?.animate(
        [{ transform: `translateX(${clamped > from ? 56 : -56}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
    this.active.set(clamped);
    lastIndex = clamped;
    this.revealRoom();
  }

  /** Ține încăperea marcată sincronizată când utilizatorul dă swipe. */
  onScroll(): void {
    const index = settledIndex(this.strip?.nativeElement);
    if (index !== null && index !== this.active()) {
      this.active.set(index);
      lastIndex = index;
      this.revealRoom();
    }
  }

  /** Pe telefon rândul cu încăperi nu încape întreg: cea marcată intră la vedere. */
  private revealRoom(): void {
    const row = this.roomRow?.nativeElement;
    const chip = row?.children[this.roomList.findIndex(r => r.id === this.room())] as HTMLElement | undefined;
    if (!row || !chip) return;
    if (chip.offsetLeft < row.scrollLeft || chip.offsetLeft + chip.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: chip.offsetLeft - 22, behavior: 'smooth' });
    }
  }

  onCardClick(): void {
    this.cardClicked.emit(this.title);
  }
}
