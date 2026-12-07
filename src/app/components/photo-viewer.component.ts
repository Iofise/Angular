import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, ViewChild, signal
} from '@angular/core';
import { TPipe } from '../i18n/i18n';

/** O fotografie în fereastra pe tot ecranul; `label` e textul românesc, tradus la afișare. */
export interface ViewerPhoto {
  src: string;
  label: string;
}

/**
 * Fotografia la care s-a oprit banda, sau null cât încă alunecă. Pe drum ar ieși poza de plecare, iar un al doilea
 * clic rapid pe săgeată ar porni de la ea și n-ar mai avansa.
 */
export function settledIndex(el: HTMLElement | undefined): number | null {
  // Lățimea exactă, cu zecimale: clientWidth e rotunjit și, înmulțit cu 10+ poze, iese cu câțiva pixeli pe lângă
  const width = el?.getBoundingClientRect().width;
  if (!el || !width) return null;
  const index = Math.round(el.scrollLeft / width);
  return Math.abs(el.scrollLeft - index * width) < 2 ? index : null;
}

/** Fotografiile pe tot ecranul: swipe pe telefon, săgeți sau tastele ← → pe calculator, Esc închide. */
@Component({
  selector: 'app-photo-viewer',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #viewer class="viewer" [attr.aria-label]="label" (close)="closed.emit(viewerIndex())" (keydown)="onViewerKey($event)">
      <button type="button" class="viewer-close" (click)="viewer.close()" [attr.aria-label]="'Închide' | t">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg>
      </button>
      <p class="viewer-count" aria-live="polite">{{ viewerIndex() + 1 }} / {{ photos.length }}</p>

      <div class="viewer-strip" #viewerStrip (scroll)="onViewerScroll()" (pointerdown)="viewerTarget = null" (wheel)="viewerTarget = null">
        @for (img of photos; track img.src + $index) {
          <figure class="viewer-slide">
            <img [src]="img.src" [alt]="(altPrefix ? altPrefix + ' – ' : '') + (img.label | t)" loading="lazy" draggable="false" />
            <figcaption>{{ img.label | t }}</figcaption>
          </figure>
        }
      </div>

      @if (photos.length > 1) {
        <button type="button" class="viewer-nav prev" (click)="viewerGo(viewerIndex() - 1)" [disabled]="viewerIndex() === 0" [attr.aria-label]="'Imaginea anterioară' | t">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
        </button>
        <button type="button" class="viewer-nav next" (click)="viewerGo(viewerIndex() + 1)" [disabled]="viewerIndex() === photos.length - 1" [attr.aria-label]="'Imaginea următoare' | t">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </button>
      }
    </dialog>
  `,
  styles: [`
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
    /* contain: fotografiile în picioare apar întregi; nu le mărim peste 1600px, ca să nu iasă moi */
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
      text-align: center;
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

    /* Pe touch, săgețile stau ascunse: swipe-ul e suficient */
    @media (hover: none) {
      .viewer-nav { display: none; }
    }
  `]
})
export class PhotoViewerComponent {
  @Input({ required: true }) photos: ViewerPhoto[] = [];
  /** Numele ferestrei pentru cititoarele de ecran, deja tradus. */
  @Input({ required: true }) label!: string;
  /** Pus înaintea descrierii fiecărei fotografii (de ex. numele cabanei). */
  @Input() altPrefix = '';
  /** La închidere: fotografia la care s-a ajuns. */
  @Output() closed = new EventEmitter<number>();

  @ViewChild('viewer') viewer?: ElementRef<HTMLDialogElement>;
  @ViewChild('viewerStrip') viewerStrip?: ElementRef<HTMLDivElement>;

  /** Fotografia arătată pe tot ecranul. */
  viewerIndex = signal(0);
  /** Unde merge banda după un clic sau o tastă; până ajunge acolo, derularea nu mută numărătoarea înapoi. */
  viewerTarget: number | null = null;

  /** Deschide fereastra la fotografia `index`; pagina de dedesubt stă pe loc (regula din styles.scss). */
  open(index: number): void {
    const dialog = this.viewer?.nativeElement;
    const strip = this.viewerStrip?.nativeElement;
    if (!dialog || !strip || dialog.open) return;
    dialog.showModal();
    this.slideViewer(strip, index, 'instant');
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
    this.slideViewer(el, Math.max(0, Math.min(index, this.photos.length - 1)), 'smooth');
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
}
