import {
  Component, Input, Output, EventEmitter, ViewChild, ElementRef,
  signal, ChangeDetectionStrategy
} from '@angular/core';
import { CabinImage } from '../data/cabins';
import { EuroPipe, LeiPipe } from '../pipes/lei.pipe';
import { TPipe } from '../i18n/i18n';

/**
 * Fotografia la care s-a oprit banda, sau null cât încă alunecă. Pe drum ar ieși poza de plecare, iar un al doilea
 * clic rapid pe săgeată ar porni de la ea și n-ar mai avansa.
 */
function settledIndex(el: HTMLElement | undefined): number | null {
  if (!el?.clientWidth) return null;
  const index = Math.round(el.scrollLeft / el.clientWidth);
  return Math.abs(el.scrollLeft - index * el.clientWidth) < 2 ? index : null;
}

@Component({
  selector: 'app-cabin-card',
  standalone: true,
  imports: [LeiPipe, EuroPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="cabin-card">

      <div class="gallery">
        <!-- Un clic pe poză o deschide pe tot ecranul; de la tastatură, butonul din colț -->
        <div class="strip" #strip (scroll)="onScroll()" (click)="openViewer()" tabindex="0" role="group" [attr.aria-label]="('Fotografii' | t) + ': ' + title">
          @for (img of images; track img.src + $index) {
            <div class="slide">
              <img [src]="img.src" [alt]="title + ' – ' + (img.label | t)" loading="lazy" draggable="false" />
              <span class="slide-label">{{ img.label | t }}</span>
            </div>
          }
        </div>

        <button type="button" class="expand" (click)="openViewer()" [attr.aria-label]="'Vezi fotografiile pe tot ecranul' | t">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
        </button>

        @if (images.length > 1) {
          <button type="button" class="nav prev" (click)="go(active() - 1)" [disabled]="active() === 0" [attr.aria-label]="'Imaginea anterioară' | t">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>

          <button type="button" class="nav next" (click)="go(active() + 1)" [disabled]="active() === images.length - 1" [attr.aria-label]="'Imaginea următoare' | t">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>

          <div class="dots">
            @for (img of images; track img.src + $index) {
              <button
                type="button"
                class="dot"
                [class.on]="active() === $index"
                (click)="go($index)"
                [attr.aria-label]="('Imaginea' | t) + ' ' + ($index + 1)">
              </button>
            }
          </div>
        }
      </div>

      <div class="card-details">
        <h3>{{ title }}</h3>
        <p class="description">{{ description | t }}</p>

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

    <!-- Fotografiile pe tot ecranul: swipe pe telefon, săgeți sau tastele ← → pe calculator, Esc închide -->
    <dialog #viewer class="viewer" [attr.aria-label]="('Fotografii' | t) + ': ' + title" (close)="onViewerClose()" (keydown)="onViewerKey($event)">
      <button type="button" class="viewer-close" (click)="viewer.close()" [attr.aria-label]="'Închide' | t">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg>
      </button>
      <p class="viewer-count" aria-live="polite">{{ viewerIndex() + 1 }} / {{ images.length }}</p>

      <div class="viewer-strip" #viewerStrip (scroll)="onViewerScroll()" (pointerdown)="viewerTarget = null" (wheel)="viewerTarget = null">
        @for (img of images; track img.src + $index) {
          <figure class="viewer-slide">
            <img [src]="img.src" [alt]="title + ' – ' + (img.label | t)" loading="lazy" draggable="false" />
            <figcaption>{{ img.label | t }}</figcaption>
          </figure>
        }
      </div>

      @if (images.length > 1) {
        <button type="button" class="viewer-nav prev" (click)="viewerGo(viewerIndex() - 1)" [disabled]="viewerIndex() === 0" [attr.aria-label]="'Imaginea anterioară' | t">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
        </button>
        <button type="button" class="viewer-nav next" (click)="viewerGo(viewerIndex() + 1)" [disabled]="viewerIndex() === images.length - 1" [attr.aria-label]="'Imaginea următoare' | t">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </button>
      }
    </dialog>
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

    .slide img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      user-select: none;
      cursor: zoom-in;
    }

    .expand {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 3;
      width: 36px;
      height: 36px;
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
      transition: background-color 0.2s ease;
    }
    .expand:hover { background: rgba(7, 6, 6, 0.92); }
    .expand:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }

    /* ---------- Fotografiile pe tot ecranul ---------- */
    .viewer {
      width: 100vw;
      height: 100vh;
      height: 100dvh;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      overflow: hidden;
      background: rgba(7, 6, 6, 0.97);
      color: var(--birch, #F6F2EC);
    }
    .viewer::backdrop { background: rgba(7, 6, 6, 0.6); }

    .viewer-strip {
      display: flex;
      height: 100%;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      overscroll-behavior: contain;
    }
    .viewer-strip::-webkit-scrollbar { display: none; }

    .viewer-slide {
      flex: 0 0 100%;
      scroll-snap-align: start;
      margin: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      padding: calc(64px + env(safe-area-inset-top)) 16px calc(40px + env(safe-area-inset-bottom));
      box-sizing: border-box;
    }
    .viewer-slide img {
      min-height: 0;
      max-width: min(100%, 1600px);
      max-height: 100%;
      object-fit: contain;
      border-radius: var(--r-md, 10px);
      user-select: none;
    }
    .viewer-slide figcaption {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--smoke, #9C948C);
    }

    .viewer-count {
      position: absolute;
      top: calc(22px + env(safe-area-inset-top));
      left: 24px;
      margin: 0;
      font-size: 14px;
      color: var(--smoke, #9C948C);
      font-variant-numeric: tabular-nums;
    }

    .viewer-close, .viewer-nav {
      position: absolute;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.08);
      color: var(--birch, #F6F2EC);
      cursor: pointer;
      transition: background-color 0.2s ease, opacity 0.2s ease;
    }
    .viewer-close:hover, .viewer-nav:hover { background: rgba(255, 255, 255, 0.16); }
    .viewer-close:focus-visible, .viewer-nav:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }
    .viewer-close { top: calc(12px + env(safe-area-inset-top)); right: 12px; width: 44px; height: 44px; }
    .viewer-nav { top: 50%; transform: translateY(-50%); width: 52px; height: 52px; }
    .viewer-nav.prev { left: 16px; }
    .viewer-nav.next { right: 16px; }
    .viewer-nav:disabled { opacity: 0.25; cursor: default; }

    .slide-label {
      position: absolute;
      left: 12px;
      bottom: 12px;
      padding: 4px 10px;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--bone, #DCD5CD);
      background: rgba(7, 6, 6, 0.7);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border-radius: 999px;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 0.3s ease, transform 0.3s ease;
    }

    .cabin-card:hover .slide-label { opacity: 1; transform: translateY(0); }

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

    .dots {
      position: absolute;
      bottom: 4px;
      right: 4px;
      display: flex;
      z-index: 3;
    }

    /* Butonul are 24x24px (minimul WCAG 2.2), punctul desenat în el rămâne mic */
    .dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border: none;
      background: none;
      cursor: pointer;
    }
    .dot::after {
      content: '';
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: rgba(246, 242, 236, 0.55);
      transition: background-color 0.25s ease, width 0.25s ease;
    }
    .dot.on::after { background: var(--birch, #F6F2EC); width: 14px; border-radius: 3px; }

    /* Pe ecran tactil nu există hover: săgețile se văd mereu, mari cât un deget, iar cardul nu „sare" după atingere */
    @media (hover: none) {
      .cabin-card:hover .slide-label { opacity: 0; transform: translateY(4px); }
    }
    @media (pointer: coarse) {
      .expand { width: 44px; height: 44px; }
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

    .description {
      color: var(--smoke, #9C948C);
      font-size: 14px;
      line-height: 1.65;
      margin: 0 0 20px 0;
      max-width: 52ch;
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
      .card-details { padding: 40px 40px 36px; justify-content: center; }
      h3 { font-size: clamp(26px, 3vw, 34px); margin-bottom: 14px; }
      .description { font-size: 15.5px; margin-bottom: 32px; }
      .price { font-size: 32px; font-variant-numeric: tabular-nums; }
      .card-cta { min-height: 48px; padding: 12px 22px; font-size: 15px; }
    }

    /* Pe touch, săgețile stau ascunse — swipe-ul e suficient */
    @media (hover: none) {
      .nav, .viewer-nav { display: none; }
      .slide-label { opacity: 1; transform: none; }
    }

    @media (prefers-reduced-motion: reduce) {
      .cabin-card, .nav, .dot, .card-cta, .slide-label { transition: none; }
    }
  `]
})
export class CabinCardComponent {
  @Input({ required: true }) title!: string;
  @Input({ required: true }) price!: number;
  @Input({ required: true }) images: CabinImage[] = [];
  @Input({ required: true }) capacity!: string;
  @Input({ required: true }) rooms!: string;
  @Input({ required: true }) beds!: string;
  @Input({ required: true }) description!: string;

  @Output() cardClicked = new EventEmitter<string>();

  @ViewChild('strip') strip?: ElementRef<HTMLDivElement>;
  @ViewChild('viewer') viewer?: ElementRef<HTMLDialogElement>;
  @ViewChild('viewerStrip') viewerStrip?: ElementRef<HTMLDivElement>;

  active = signal(0);
  /** Fotografia arătată pe tot ecranul. */
  viewerIndex = signal(0);
  /** Unde merge banda după un clic sau o tastă; până ajunge acolo, derularea nu mută numărătoarea înapoi. */
  viewerTarget: number | null = null;

  /** Deschide fotografiile pe tot ecranul, de la cea din card; pagina de dedesubt nu se mai derulează. */
  openViewer(): void {
    const dialog = this.viewer?.nativeElement;
    const strip = this.viewerStrip?.nativeElement;
    if (!dialog || !strip || dialog.open) return;
    dialog.showModal();
    document.documentElement.style.overflow = 'hidden';
    this.slideViewer(strip, this.active(), 'instant');
  }

  private slideViewer(el: HTMLElement, index: number, behavior: ScrollBehavior): void {
    const left = index * el.clientWidth;
    this.viewerTarget = Math.abs(el.scrollLeft - left) < 2 ? null : index;
    el.scrollTo({ left, behavior });
    this.viewerIndex.set(index);
  }

  viewerGo(index: number): void {
    const el = this.viewerStrip?.nativeElement;
    if (!el) return;
    this.slideViewer(el, Math.max(0, Math.min(index, this.images.length - 1)), 'smooth');
  }

  onViewerScroll(): void {
    const index = settledIndex(this.viewerStrip?.nativeElement);
    if (index === null) return;
    if (this.viewerTarget === null) this.viewerIndex.set(index);
    else if (index === this.viewerTarget) this.viewerTarget = null;
  }

  onViewerKey(event: KeyboardEvent): void {
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    this.viewerGo(this.viewerIndex() + by);
  }

  /** Esc sau butonul de închidere: cardul rămâne la fotografia la care ai ajuns. */
  onViewerClose(): void {
    document.documentElement.style.overflow = '';
    const el = this.strip?.nativeElement;
    if (el) el.scrollLeft = this.viewerIndex() * el.clientWidth;
    this.active.set(this.viewerIndex());
  }

  go(index: number): void {
    const el = this.strip?.nativeElement;
    if (!el) return;

    const clamped = Math.max(0, Math.min(index, this.images.length - 1));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    this.active.set(clamped);
  }

  /** Ține punctele sincronizate când utilizatorul dă swipe. */
  onScroll(): void {
    const index = settledIndex(this.strip?.nativeElement);
    if (index !== null && index !== this.active()) this.active.set(index);
  }

  onCardClick(): void {
    this.cardClicked.emit(this.title);
  }
}
