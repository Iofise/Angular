import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../i18n/i18n';

/**
 * Bara de sus a paginilor din afara prezentării (galeria, contul, administrarea): sticlă, ca meniul de pe prima pagină.
 * Săgeata întoarce pe site, sigla e la mijloc, iar în dreapta intră ce pune pagina (butonul de rezervare, limba, ieșirea).
 */
@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Antetul paginii (reperul „banner”), ca cititoarele de ecran să găsească aici săgeata și sigla
  host: { role: 'banner' },
  template: `
    @let label = backLabel | t;
    <a class="back" routerLink="/landing" [fragment]="fragment" [attr.aria-label]="label" [attr.title]="label">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
    </a>
    <a class="logo" routerLink="/landing"><img src="/images/hlm-logo.svg" alt="Hai la Munte" width="47" height="36" /></a>
    <div class="end"><ng-content /></div>
  `,
  styles: [`
    :host {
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
      display: inline-grid;
      place-items: center;
      width: 44px;
      height: 44px;
      margin-left: -12px;
      border-radius: 999px;
      color: var(--bone);
      transition: color 0.2s ease, background-color 0.2s ease;
      &:hover { color: var(--ember-text); background: rgba(255, 255, 255, 0.06); }
    }

    .logo { display: inline-flex; min-height: 44px; align-items: center; }
    .end { justify-self: end; display: flex; align-items: center; gap: 8px; }

    @media (max-width: 640px) {
      :host { padding-inline: 20px; min-height: 56px; }
    }
  `],
})
export class TopBarComponent {
  /** Numele săgeții, pentru cititoarele de ecran și la hover */
  @Input() backLabel = 'Înapoi la site';
  /** Secțiunea de pe prima pagină unde te întoarce săgeata */
  @Input() fragment?: string;
}
