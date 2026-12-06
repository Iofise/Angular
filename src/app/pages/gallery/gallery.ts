import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { PhotoGalleryComponent } from '../../components/photo-gallery.component';
import { GALLERY, PHOTO_COUNT } from '../../data/gallery';
import { TPipe } from '../../i18n/i18n';

/**
 * Toate fotografiile, pe încăperi, ca turul foto de pe platformele de cazare. Aici ajungi din cardul cabanei (un clic
 * pe poză te aduce la încăperea ei) sau din meniu; un clic pe o poză de aici o deschide pe tot ecranul.
 */
@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [RouterLink, NzButtonModule, PhotoGalleryComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="bar">
      <a class="back" routerLink="/landing" fragment="preturi">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        {{ 'Cabanele' | t }}
      </a>
      <a class="logo" routerLink="/landing"><img src="/images/hlm-logo.svg" alt="Hai la Munte" width="47" height="36" /></a>
      <a nz-button nzType="primary" class="cta" routerLink="/landing" fragment="perioada">{{ 'Rezervă' | t }}</a>
    </header>

    <main class="page">
      <h1>{{ 'Galerie foto' | t }}</h1>
      <p class="intro">{{ 'Toate cele {0} de fotografii, pe încăperi. Apasă pe oricare ca s-o vezi pe tot ecranul.' | t: count }}</p>

      <!-- Încăperile dintr-o privire: un clic sare la pozele ei -->
      <nav class="rooms" [attr.aria-label]="'Încăperi' | t">
        @for (room of rooms; track room.id) {
          <button type="button" (click)="jump(room.id)">
            <img [src]="room.photos[0].thumb" alt="" [attr.width]="room.photos[0].w" [attr.height]="room.photos[0].h" />
            <span>{{ (room.short ?? room.title) | t }}</span>
          </button>
        }
      </nav>

      <app-photo-gallery></app-photo-gallery>
    </main>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; background: var(--ink); }

    .bar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 16px;
      min-height: 64px;
      padding: env(safe-area-inset-top) max(40px, calc((100% - 1200px) / 2)) 0;
      background: var(--glass);
      backdrop-filter: blur(var(--glass-blur)) saturate(140%);
      -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%);
      border-bottom: 1px solid var(--hairline);
    }

    .back {
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      font-size: 15px;
      color: var(--bone);
      transition: color 0.2s ease;
      &:hover { color: var(--ember-text); }
    }

    .logo { display: inline-flex; min-height: 44px; align-items: center; }
    .cta { justify-self: end; display: inline-flex; align-items: center; min-height: 44px; }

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

    .intro { margin: 14px 0 0; max-width: 56ch; font-size: 16px; line-height: 1.6; color: var(--smoke); }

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
      .bar { padding-inline: 20px; min-height: 56px; }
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
  protected readonly count = PHOTO_COUNT;

  protected jump(id: string): void {
    this.doc.getElementById(id)?.scrollIntoView({ block: 'start' });
  }
}
