import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterModule, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="nf-wrap">
      <div class="nf-inner">
        <p class="nf-code">404</p>
        <h1>Pagina nu există</h1>
        <p class="nf-text">
          Adresa pe care ai deschis-o nu duce nicăieri. Se poate să fi fost mutată
          sau linkul să fie greșit.
        </p>

        <div class="nf-actions">
          <button nz-button nzType="primary" nzSize="large" routerLink="/landing">Înapoi la site</button>
          <button nz-button nzType="default" nzSize="large" routerLink="/client">Contul meu</button>
        </div>
      </div>
    </div>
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
        url('https://images.unsplash.com/photo-1542718610-a1d656d1884c?q=80&w=1600&auto=format&fit=crop');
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
