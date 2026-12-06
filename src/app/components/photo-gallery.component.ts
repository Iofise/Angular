import { ChangeDetectionStrategy, Component, ViewChild } from '@angular/core';
import { GALLERY } from '../data/gallery';
import { TPipe } from '../i18n/i18n';
import { PhotoViewerComponent, ViewerPhoto } from './photo-viewer.component';

/** Toate fotografiile, pe încăperi; un clic deschide fereastra pe tot ecranul la poza aleasă, apoi treci prin toate. */
@Component({
  selector: 'app-photo-gallery',
  standalone: true,
  imports: [TPipe, PhotoViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups; track group.title) {
      <section class="group">
        <h3>{{ group.title | t }}</h3>
        <div class="grid" [class.feature]="group.photos.length % 4 === 1">
          @for (p of group.photos; track p.src) {
            <button type="button" class="thumb" (click)="open(p.src)">
              <img [src]="p.thumb" [alt]="p.label | t" loading="lazy" width="720" height="480" />
            </button>
          }
        </div>
      </section>
    }

    <app-photo-viewer #viewer [photos]="photos" [label]="'Galerie foto' | t"></app-photo-viewer>
  `,
  styles: [`
    :host { display: block; }

    .group + .group { margin-top: 40px; }

    h3 {
      margin: 0 0 14px;
      font-family: var(--font-display, Georgia, serif);
      font-size: 20px;
      font-weight: 400;
      letter-spacing: -0.01em;
      color: var(--birch, #F6F2EC);
    }

    /* Patru pe rând, ca rândurile să se umple: 8 fotografii fac două rânduri întregi; la 5, prima ia locul a patru */
    .grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }
    .grid.feature .thumb:first-child { grid-column: span 2; grid-row: span 2; aspect-ratio: auto; }

    .thumb {
      display: block;
      padding: 0;
      border: 0;
      border-radius: var(--r-md, 10px);
      overflow: hidden;
      background: var(--surface, #191412);
      cursor: zoom-in;
      aspect-ratio: 4 / 3;
    }
    .thumb img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1), filter 0.3s ease;
    }
    .thumb:hover img { transform: scale(1.04); filter: brightness(1.08); }
    .thumb:focus-visible { outline: 2px solid var(--ember-text, #C99464); outline-offset: 2px; }

    /* Pe telefon fiecare încăpere e un rând trecut cu degetul: toată galeria încape în ~un ecran */
    @media (max-width: 640px) {
      .group + .group { margin-top: 28px; }
      .grid {
        display: flex;
        overflow-x: auto;
        scroll-snap-type: x mandatory;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        margin-inline: -20px;
        padding-inline: 20px;
        scroll-padding-inline: 20px;
      }
      .grid::-webkit-scrollbar { display: none; }
      .thumb, .grid.feature .thumb:first-child { flex: 0 0 62%; scroll-snap-align: start; aspect-ratio: 4 / 3; }
    }

    @media (prefers-reduced-motion: reduce) {
      .thumb img { transition: none; }
      .thumb:hover img { transform: none; }
    }
  `],
})
export class PhotoGalleryComponent {
  protected readonly groups = GALLERY;
  /** Toate fotografiile la rând: în fereastră treci și dintr-o încăpere în alta */
  protected readonly photos: ViewerPhoto[] = GALLERY.flatMap(g => g.photos.map(p => ({ src: p.src, label: p.label })));

  @ViewChild('viewer') viewer?: PhotoViewerComponent;

  protected open(src: string): void {
    this.viewer?.open(this.photos.findIndex(p => p.src === src));
  }
}
