import { ChangeDetectionStrategy, Component, ViewChild } from '@angular/core';
import { GALLERY, tileRatio, toColumns } from '../data/gallery';
import { TPipe } from '../i18n/i18n';
import { PhotoViewerComponent, ViewerPhoto } from './photo-viewer.component';

/** Încăperile, cu pozele împărțite în coloane: calculate o singură dată, la fel pe server și în browser */
const GROUPS = GALLERY.map(g => ({ title: g.title, columns: toColumns(g.photos) }));

/**
 * Toate fotografiile, pe încăperi, ca un colaj: patru coloane pornite la înălțimi diferite, fiecare poză în forma ei
 * și ușor înclinată. La derulare coloanele alunecă cu viteze diferite, iar fiecare poză se așază când intră pe ecran.
 * Un clic deschide fereastra pe tot ecranul la poza aleasă, apoi treci prin toate, în ordinea din listă.
 */
@Component({
  selector: 'app-photo-gallery',
  standalone: true,
  imports: [TPipe, PhotoViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups; track group.title) {
      <section class="group">
        <h3>{{ group.title | t }}</h3>
        <div class="collage">
          @for (col of group.columns; track $index) {
            <div class="col">
              @for (p of col; track p.src) {
                <button type="button" class="thumb" [style.aspect-ratio]="1 / ratio(p)" (click)="open(p.src)">
                  <img [src]="p.thumb" [alt]="p.label | t" loading="lazy" [attr.width]="p.w" [attr.height]="p.h" />
                  <span class="cap" aria-hidden="true">{{ p.label | t }}</span>
                </button>
              }
            </div>
          }
        </div>
      </section>
    }

    <app-photo-viewer #viewer [photos]="photos" [label]="'Galerie foto' | t"></app-photo-viewer>
  `,
  styles: [`
    :host { display: block; }

    .group + .group { margin-top: 96px; }

    h3 {
      margin: 0 0 28px;
      font-family: var(--font-display, Georgia, serif);
      font-size: 24px;
      font-weight: 400;
      letter-spacing: -0.01em;
      color: var(--birch, #F6F2EC);
    }

    /* Coloanele pornesc la înălțimi diferite și se termină împreună: ultima poză din coloanele mai scurte se lungește
       puțin. Treptele sunt în procente din lățimea coloanei, aceleași ca lead din toColumns. */
    .collage {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0 20px;
      align-items: stretch;
    }
    .col { display: flex; flex-direction: column; gap: 20px; }
    .col:nth-child(2) { padding-top: 20%; }
    .col:nth-child(3) { padding-top: 8%; }
    .col:nth-child(4) { padding-top: 14%; }
    .col > .thumb:last-child { flex-grow: 1; }

    .thumb {
      position: relative;
      display: block;
      width: 100%;
      padding: 0;
      border: 0;
      border-radius: var(--r-md, 10px);
      overflow: hidden;
      background: var(--surface, #191412);
      cursor: zoom-in;
      rotate: var(--tilt, 0deg);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 18px 36px -18px rgba(0, 0, 0, 0.85);
      transition: rotate 0.5s cubic-bezier(0.16, 1, 0.3, 1), translate 0.5s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease;
    }
    /* Înclinări mici, diferite de la o poză la alta: colajul nu stă la linie */
    .col:nth-child(1) .thumb:nth-child(odd)  { --tilt: -1.3deg; --deal: -5deg; }
    .col:nth-child(1) .thumb:nth-child(even) { --tilt: 0.7deg;  --deal: 4deg; }
    .col:nth-child(2) .thumb:nth-child(odd)  { --tilt: 1deg;    --deal: 5deg; }
    .col:nth-child(2) .thumb:nth-child(even) { --tilt: -0.6deg; --deal: -4deg; }
    .col:nth-child(3) .thumb:nth-child(odd)  { --tilt: -0.5deg; --deal: -4deg; }
    .col:nth-child(3) .thumb:nth-child(even) { --tilt: 1.4deg;  --deal: 6deg; }
    .col:nth-child(4) .thumb:nth-child(odd)  { --tilt: 1.2deg;  --deal: 5deg; }
    .col:nth-child(4) .thumb:nth-child(even) { --tilt: -0.9deg; --deal: -5deg; }

    .thumb img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: scale 0.6s cubic-bezier(0.16, 1, 0.3, 1);
    }

    /* Legenda apare doar la indicator (pe touch nu e hover); numele butonului rămâne textul alternativ al pozei */
    .cap {
      position: absolute;
      inset: auto 0 0 0;
      padding: 36px 14px 12px;
      background: linear-gradient(to top, rgba(7, 6, 6, 0.78), rgba(7, 6, 6, 0));
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      text-align: left;
      color: var(--birch, #F6F2EC);
      opacity: 0;
      translate: 0 6px;
      transition: opacity 0.25s ease, translate 0.35s cubic-bezier(0.16, 1, 0.3, 1);
      pointer-events: none;
    }

    @media (hover: hover) {
      .thumb:hover {
        rotate: 0deg;
        translate: 0 -4px;
        z-index: 1;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.4), 0 30px 50px -20px rgba(0, 0, 0, 0.95);
      }
      .thumb:hover img { scale: 1.04; }
      .thumb:hover .cap { opacity: 1; translate: 0 0; }
    }
    .thumb:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 3px; rotate: 0deg; }
    .thumb:focus-visible .cap { opacity: 1; translate: 0 0; }

    /* La derulare: coloanele alunecă cu viteze diferite, iar fiecare poză intră pe ecran
       mai jos și mai rotită, apoi se așază. Doar transformări, fără estompări; la mișcare redusă totul stă pe loc. */
    @supports (animation-timeline: view()) {
      @media (prefers-reduced-motion: no-preference) and (min-width: 641px) {
        .collage { view-timeline: --collage block; }
        .col {
          animation: drift linear both;
          animation-timeline: --collage;
          animation-range: cover 0% cover 100%;
        }
        .col:nth-child(1) { --drift: 14px; }
        .col:nth-child(2) { --drift: 52px; }
        .col:nth-child(3) { --drift: 26px; }
        .col:nth-child(4) { --drift: 40px; }
        .thumb {
          animation: deal both cubic-bezier(0.2, 0.7, 0.2, 1);
          animation-timeline: view();
          animation-range: entry 0% entry 100%;
        }
      }
    }
    @keyframes drift {
      from { translate: 0 var(--drift); }
      to { translate: 0 calc(var(--drift) * -1); }
    }
    @keyframes deal {
      from { transform: translateY(48px) rotate(var(--deal)) scale(0.94); }
    }

    /* Pe telefon fiecare încăpere e un rând trecut cu degetul, fiecare poză în forma ei */
    @media (max-width: 640px) {
      .group + .group { margin-top: 32px; }
      h3 { font-size: 20px; margin-bottom: 12px; }
      .collage {
        display: flex;
        gap: 12px;
        overflow-x: auto;
        scroll-snap-type: x mandatory;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        margin-inline: -20px;
        padding: 8px 20px 12px;
        scroll-padding-inline: 20px;
      }
      .collage::-webkit-scrollbar { display: none; }
      .col { display: contents; }
      .thumb, .col > .thumb:last-child {
        flex: 0 0 auto;
        width: auto;
        height: 220px;
        scroll-snap-align: start;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .thumb, .thumb img, .cap { transition: none; }
      .thumb:hover { translate: none; }
      .thumb:hover img { scale: none; }
    }
  `],
})
export class PhotoGalleryComponent {
  protected readonly groups = GROUPS;
  /** Toate fotografiile la rând, în ordinea din listă: în fereastră treci și dintr-o încăpere în alta */
  protected readonly photos: ViewerPhoto[] = GALLERY.flatMap(g => g.photos.map(p => ({ src: p.src, label: p.label })));
  protected readonly ratio = tileRatio;

  @ViewChild('viewer') viewer?: PhotoViewerComponent;

  protected open(src: string): void {
    this.viewer?.open(this.photos.findIndex(p => p.src === src));
  }
}
