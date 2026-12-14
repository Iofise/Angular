import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { PhotoGalleryComponent } from '../../components/photo-gallery.component';
import { TopBarComponent } from '../../components/top-bar.component';
import { GALLERY } from '../../data/gallery';
import { TPipe } from '../../i18n/i18n';

/**
 * Toate fotografiile, pe încăperi, ca turul foto de pe platformele de cazare. Aici ajungi din cardul cabanei (un clic
 * pe poză te aduce la încăperea ei) sau din meniu; un clic pe o poză de aici o deschide pe tot ecranul.
 */
@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [RouterLink, NzButtonModule, PhotoGalleryComponent, TopBarComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-top-bar backLabel="Cabanele" fragment="preturi">
      <a nz-button nzType="primary" class="cta" routerLink="/landing" fragment="perioada">{{ 'Rezervă' | t }}</a>
    </app-top-bar>

    <main class="page">
      <h1>{{ 'Galerie foto' | t }}</h1>

      <!-- Încăperile dintr-o privire: un clic sare la pozele ei -->
      <nav class="rooms" [attr.aria-label]="'Încăperi' | t">
        @for (room of rooms; track room.id) {
          <button type="button" (click)="jump(room.id)">
            <img [src]="room.photos[0].thumb" [style.object-position]="room.photos[0].focus" alt="" [attr.width]="room.photos[0].w" [attr.height]="room.photos[0].h" />
            <span>{{ (room.short ?? room.title) | t }}</span>
          </button>
        }
      </nav>

      <app-photo-gallery></app-photo-gallery>
    </main>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; background: var(--ink); }

    .cta { display: inline-flex; align-items: center; min-height: 44px; }

    .page {
      max-width: 1280px;
      margin: 0 auto;
      padding: 72px 40px 120px;
    }

    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(36px, 5vw, 56px);
      font-weight: 400;
      letter-spacing: -0.02em;
      color: var(--birch);
    }

    .rooms {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 16px;
      margin: 44px 0 96px;

      button {
        display: grid;
        gap: 10px;
        padding: 0;
        border: 0;
        background: none;
        font: inherit;
        font-size: 14px;
        color: var(--bone);
        text-align: left;
        cursor: pointer;
        transition: color 0.2s ease;
      }
      img {
        width: 100%;
        height: auto;
        aspect-ratio: 4 / 3;
        object-fit: cover;
        border-radius: var(--r-md, 10px);
        transition: scale 0.4s cubic-bezier(0.16, 1, 0.3, 1);
      }
      button:hover { color: var(--ember-text); }
      button:focus-visible { outline: 2px solid var(--ember-text); outline-offset: 4px; border-radius: var(--r-md, 10px); }
    }
    @media (hover: hover) {
      .rooms button:hover img { scale: 1.03; }
    }

    @media (max-width: 900px) {
      .rooms { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 72px; }
    }

    /* Pe telefon încăperile sunt un rând trecut cu degetul */
    @media (max-width: 640px) {
      .page { padding: 40px 20px 80px; }
      .rooms {
        display: flex;
        gap: 12px;
        overflow-x: auto;
        scrollbar-width: none;
        margin: 28px -20px 56px;
        padding: 0 20px;
        button { flex: 0 0 132px; }
      }
      .rooms::-webkit-scrollbar { display: none; }
    }

    @media (prefers-reduced-motion: reduce) {
      .rooms img { transition: none; }
    }
  `],
})
export class Gallery {
  private readonly doc = inject(DOCUMENT);
  protected readonly rooms = GALLERY;

  /** Derulează lin până la încăpere (nu sare direct); cu mișcare redusă rămâne saltul. */
  protected jump(id: string): void {
    const calm = this.doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.doc.getElementById(id)?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }
}
