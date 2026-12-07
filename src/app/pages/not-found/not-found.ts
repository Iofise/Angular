import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { TPipe } from '../../i18n/i18n';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [TPipe, RouterModule, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="nf-wrap">
      <div class="nf-inner">
        <h1>{{ 'Pagina nu există' | t }}</h1>
        <a nz-button nzType="primary" nzSize="large" routerLink="/landing">{{ 'Înapoi la site' | t }}</a>
      </div>
    </main>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; }

    .nf-wrap {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 40px 24px;
      background-image:
        linear-gradient(rgba(16, 12, 10, 0.86), rgba(16, 12, 10, 0.96)),
        url('/images/hlm-exterior-dusk.webp');
      background-size: cover;
      background-position: center;
    }

    .nf-inner {
      max-width: 460px;
      text-align: center;
      animation: rise 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
    }

    @keyframes rise {
      from { opacity: 0; transform: translateY(14px); }
    }

    h1 {
      font-family: var(--font-display, Georgia, serif);
      font-size: clamp(32px, 5vw, 48px);
      font-weight: 400;
      letter-spacing: -0.02em;
      color: var(--birch, #F6F2EC);
      margin: 0 0 32px 0;
      text-wrap: balance;
    }

    @media (prefers-reduced-motion: reduce) {
      .nf-inner { animation: none; }
    }
  `]
})
export class NotFound {}
