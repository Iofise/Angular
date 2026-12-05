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
        <p class="nf-code">404</p>
        <h1>{{ 'Pagina nu există' | t }}</h1>
        <p class="nf-text">
          {{ 'Adresa pe care ai deschis-o nu duce nicăieri. Se poate să fi fost mutată sau linkul să fie greșit.' | t }}
        </p>

        <div class="nf-actions">
          <button nz-button nzType="primary" nzSize="large" routerLink="/landing">{{ 'Înapoi la site' | t }}</button>
          <button nz-button nzType="default" nzSize="large" routerLink="/client">{{ 'Contul meu' | t }}</button>
        </div>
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
      to   { opacity: 1; transform: translateY(0); }
    }

    .nf-code {
      font-family: var(--font-body, sans-serif);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.24em;
      color: var(--dim, #6F6862);
      margin: 0 0 14px 0;
    }

    h1 {
      font-family: var(--font-display, Georgia, serif);
      font-size: clamp(28px, 5vw, 38px);
      font-weight: 400;
      color: var(--birch, #F6F2EC);
      margin: 0 0 14px 0;
    }

    .nf-text {
      font-size: 15.5px;
      line-height: 1.7;
      color: var(--smoke, #9C948C);
      margin: 0 0 30px 0;
    }

    .nf-actions {
      display: flex;
      gap: 12px;
      justify-content: center;
      flex-wrap: wrap;
    }

    @media (max-width: 420px) {
      .nf-actions { flex-direction: column; }
    }
  `]
})
export class NotFound {}
