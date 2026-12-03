import {
  Component, Input, Output, EventEmitter, ViewChild, ElementRef,
  signal, ChangeDetectionStrategy
} from '@angular/core';
import { CabinImage } from '../data/cabins';
import { LeiPipe } from '../pipes/lei.pipe';

@Component({
  selector: 'app-cabin-card',
  standalone: true,
  imports: [LeiPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="cabin-card">

      <div class="gallery">
        <div class="strip" #strip (scroll)="onScroll()">
          @for (img of images; track img.src + $index) {
            <div class="slide">
              <img [src]="img.src" [alt]="title + ' – ' + img.label" loading="lazy" draggable="false" />
              <span class="slide-label">{{ img.label }}</span>
            </div>
          }
        </div>

        @if (images.length > 1) {
          <button type="button" class="nav prev" (click)="go(active() - 1)" [disabled]="active() === 0" aria-label="Imaginea anterioară">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>

          <button type="button" class="nav next" (click)="go(active() + 1)" [disabled]="active() === images.length - 1" aria-label="Imaginea următoare">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>

          <div class="dots">
            @for (img of images; track img.src + $index) {
              <button
                type="button"
                class="dot"
                [class.on]="active() === $index"
                (click)="go($index)"
                [attr.aria-label]="'Imaginea ' + ($index + 1)">
              </button>
            }
          </div>
        }
      </div>

      <div class="card-details">
        <h3>{{ title }}</h3>
        <p class="description">{{ description }}</p>

        <dl class="cabin-specs">
          <div><dt>Capacitate</dt><dd>{{ capacity }}</dd></div>
          <div><dt>Camere</dt><dd>{{ rooms }}</dd></div>
          <div><dt>Suprafață</dt><dd>{{ size }}</dd></div>
        </dl>

        <div class="card-footer">
          <p class="price">{{ price | lei }} <span>/ noapte</span></p>
          <button type="button" class="card-cta" (click)="onCardClick()">
            Rezervă
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </button>
        </div>
      </div>
    </article>
  `,
  styles: [`
    .cabin-card {
      position: relative;
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
      background: var(--surface, #14100E);
      border: 1px solid var(--hairline, rgba(255,255,255,0.07));
      border-radius: var(--r-lg, 12px);
      transition: border-color 0.3s ease, transform 0.3s ease;
    }

    .cabin-card:hover { transform: translateY(-3px); border-color: var(--hairline-hi, rgba(255,255,255,0.12)); }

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
    }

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
      bottom: 12px;
      right: 12px;
      display: flex;
      gap: 5px;
      z-index: 3;
    }

    .dot {
      position: relative;
      width: 5px;
      height: 5px;
      padding: 0;
      border: none;
      border-radius: 50%;
      background: rgba(246, 242, 236, 0.4);
      cursor: pointer;
      transition: background-color 0.25s ease, width 0.25s ease;
    }

    /* Punctul rămâne mic, zona de atingere nu: ~33px înălțime */
    .dot::before { content: ''; position: absolute; inset: -14px -3px; }

    .dot.on { background: var(--birch, #F6F2EC); width: 14px; border-radius: 3px; }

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
      flex-grow: 1;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .cabin-specs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin: 0 0 20px 0;
      padding-top: 16px;
      border-top: 1px solid var(--hairline-soft, rgba(255,255,255,0.045));
    }

    .cabin-specs dt {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--dim, #6F6862);
      margin-bottom: 4px;
    }

    .cabin-specs dd { margin: 0; font-size: 13.5px; color: var(--bone, #DCD5CD); }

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

    .price span {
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
      color: var(--ember-text, #C99464);
      background: transparent;
      border: 1px solid var(--hairline-hi, rgba(255,255,255,0.12));
      border-radius: var(--r-sm, 6px);
      cursor: pointer;
      transition: gap 0.25s ease, background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
    }

    .card-cta:hover {
      gap: 10px;
      background: var(--ember, #A0602F);
      border-color: var(--ember, #A0602F);
      color: var(--on-ember, #F7F3EE);
    }

    .card-cta:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }

    /* Pe touch, săgețile stau ascunse — swipe-ul e suficient */
    @media (hover: none) {
      .nav { display: none; }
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
  @Input({ required: true }) size!: string;
  @Input({ required: true }) description!: string;

  @Output() cardClicked = new EventEmitter<string>();

  @ViewChild('strip') strip?: ElementRef<HTMLDivElement>;

  active = signal(0);

  go(index: number): void {
    const el = this.strip?.nativeElement;
    if (!el) return;

    const clamped = Math.max(0, Math.min(index, this.images.length - 1));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    this.active.set(clamped);
  }

  /** Ține punctele sincronizate când utilizatorul dă swipe. */
  onScroll(): void {
    const el = this.strip?.nativeElement;
    if (!el || !el.clientWidth) return;

    const index = Math.round(el.scrollLeft / el.clientWidth);
    if (index !== this.active()) this.active.set(index);
  }

  onCardClick(): void {
    this.cardClicked.emit(this.title);
  }
}
