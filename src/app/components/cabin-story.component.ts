import {
  Component, ChangeDetectionStrategy, ElementRef, DestroyRef,
  afterNextRender, inject, signal
} from '@angular/core';
import { TPipe } from '../i18n/i18n';

/**
 * Aceeași cabană, de pe alee până pe terasă: fotografii de Jonathan Borba pe Pexels (licență gratuită, fără atribuire
 * obligatorie), 19737892, 19737890, 19737885, 19737865, 19737863 (pexels.com/photo/<id>), aduse la aceeași oră din amurg.
 * Toate sunt decupate 3:2 cu ținta în FOCUS, iar ce au în comun două poze vecine (fațada, cele două lămpi, ciubărul și masa)
 * are aceeași mărime la mijlocul trecerii dacă fiecare se apropie de ZOOM ori.
 * shortcut: decupajul e calculat pentru ZOOM și FADE_RATIO de mai jos, cu scripturi care nu sunt în repo; dacă schimbi
 * oricare dintre ele, pozele trebuie decupate din nou din originale, altfel trecerile nu se mai suprapun.
 */
const SCENES = ['path', 'cabin', 'glass', 'living', 'terrace'].map(n => `/images/story/${n}.webp`);
const FOCUS = '50% 60%';
const ZOOM = 2.52;
const FADE_RATIO = 0.25;
/** Fiecare fotografie ocupă LEN din derulare; ultimele FADE din ea se suprapun cu următoarea, care apare peste ea. */
const LEN = 1 / (SCENES.length - (SCENES.length - 1) * FADE_RATIO);
const FADE = LEN * FADE_RATIO;
const start = (k: number) => k * (LEN - FADE);
/** Titlul paginii dispare în primii pași de derulare. */
const INTRO_END = 0.14;

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Prima secțiune a paginii: scena rămâne fixată pe ecran cât derulezi, iar fiecare fotografie se apropie de punctul ei
 * și trece în următoarea, ca un drum pe potecă până în cabană. Conținutul proiectat (titlul, butoanele) stă peste prima.
 * Cu „reducerea mișcării” sau „economisirea datelor” rămâne doar prima fotografie, cu legendele una sub alta.
 */
@Component({
  selector: 'app-cabin-story',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.static]': 'still()' },
  template: `
    <div class="stage">
      <!-- loading="lazy" static, nu legat: altfel Angular pune src-ul înainte și poza pornește oricum (și sub „reducerea mișcării”) -->
      <div class="scenes" aria-hidden="true">
        <img [src]="scenes[0]" alt="" width="2400" height="1600" fetchpriority="high" />
        @for (src of scenes.slice(1); track src) {
          <img [src]="src" alt="" width="2400" height="1600" loading="lazy" decoding="async" />
        }
      </div>
      <div class="scrim"></div>

      <div class="intro" [class.gone]="!intro()"><ng-content /></div>

      <ol class="steps">
        @for (s of steps; track s.title; let i = $index) {
          <li [class.on]="step() === i">
            <h2>{{ s.title | t }}</h2>
            <p>{{ s.text | t }}</p>
          </li>
        }
      </ol>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      position: relative;
      height: 460vh;
      height: 460svh;
    }

    .stage {
      position: sticky;
      top: 0;
      height: 100vh;
      height: 100svh;
      overflow: hidden;
      background: var(--ink);
    }

    .scenes img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      /* Ținta tuturor pozelor stă în același punct al ecranului, iar apropierea pornește din el */
      object-position: ${FOCUS};
      transform-origin: ${FOCUS};
      will-change: transform, opacity;

      & + img { opacity: 0; }
    }

    /* Textul stă în stânga-jos; gradientul ține contrastul și peste fotografiile luminoase */
    .scrim {
      position: absolute;
      inset: 0;
      background:
        linear-gradient(to right, rgba(16, 12, 10, 0.72) 0%, rgba(16, 12, 10, 0.3) 50%, transparent 78%),
        linear-gradient(to top, rgba(16, 12, 10, 0.85) 0%, transparent 42%);
    }

    .intro {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: flex-end;
      padding: 120px 40px 0;
      opacity: calc(1 - var(--p, 0) / ${INTRO_END});

      &.gone { visibility: hidden; }
    }

    .steps {
      position: absolute;
      inset: 0;
      margin: 0;
      padding: 0;
      list-style: none;
      pointer-events: none;

      /* Aliniat cu titlul din .hero-inner (max. 1200px, centrat, 40px margine) */
      li {
        position: absolute;
        left: max(40px, calc((100% - 1200px) / 2));
        bottom: 72px;
        max-width: 520px;
        opacity: 0;
        transform: translateY(14px);
        transition: opacity 0.4s ease, transform 0.5s cubic-bezier(0.16, 1, 0.3, 1);

        &.on { opacity: 1; transform: none; }
      }

      h2 {
        font-size: clamp(28px, 4vw, 44px);
        font-weight: 400;
        color: var(--birch);
        margin: 0 0 12px;
        text-wrap: balance;
      }

      p {
        font-size: 17px;
        line-height: 1.65;
        color: var(--bone);
        margin: 0;
        max-width: 440px;
      }
    }

    @media (max-width: 768px) {
      :host { height: 400vh; height: 400svh; }
      /* Pe telefon titlul acoperă poza: umbra în plus dispare odată cu el */
      .intro {
        padding: 100px 20px 0;
        background: linear-gradient(to top, rgba(16, 12, 10, 0.55) 40%, transparent 90%);
      }
      .steps li { left: 20px; right: 20px; bottom: 40px; }
      .scrim { background: linear-gradient(to top, rgba(16, 12, 10, 0.9) 0%, rgba(16, 12, 10, 0.45) 45%, transparent 70%); }
    }

    /* Fără derulare legată de scenă: prima fotografie și legendele una sub alta */
    @mixin still {
      height: auto;

      .stage {
        position: relative;
        height: auto;
        min-height: 80vh;
        min-height: 80svh;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
      }
      .scenes img { will-change: auto; }
      .scenes img + img { display: none; }
      .intro { position: relative; inset: auto; opacity: 1; visibility: visible; }
      .steps {
        position: relative;
        inset: auto;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 24px 40px;
        width: 100%;
        max-width: 1280px;
        margin: 0 auto;
        padding: 40px 40px 56px;
        @media (min-width: 1100px) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        @media (max-width: 768px) { padding-inline: 20px; }
        @media (max-width: 560px) { grid-template-columns: minmax(0, 1fr); }

        li { position: static; max-width: none; opacity: 1; transform: none; transition: none; }
        h2 { font-size: 22px; }
        p { font-size: 15px; }
      }
    }
    :host(.static) { @include still; }
    @media (prefers-reduced-motion: reduce) {
      :host { @include still; }
    }
  `]
})
export class CabinStoryComponent {
  readonly scenes = SCENES;

  /** O legendă pentru fiecare fotografie de după potecă; se schimbă la jumătatea trecerii dintre poze. */
  readonly steps = [
    {
      title: 'Intri singur, la ora ta',
      text: 'Primești codul de acces cu o zi înainte. Nu te așteaptă nimeni la recepție, pentru că nu există una.',
    },
    {
      title: 'Sticlă pe toată înălțimea',
      text: 'Fațada dinspre vale e numai sticlă, așa că pădurea rămâne în cameră și după apus.',
    },
    {
      title: 'Lemn masiv și podea caldă',
      text: 'Interiorul e din lemn de rășinoase, cu încălzire în pardoseală. Lemnele pentru șemineu sunt incluse în preț.',
    },
    {
      title: 'Terasa dă spre munți',
      text: 'Din living ieși direct pe terasă, de unde nu se vede nicio altă cabană. Ciubărul încălzit e contra cost.',
    },
  ].map((s, k) => ({ ...s, from: start(k + 1) + FADE / 2, to: k < SCENES.length - 2 ? start(k + 2) + FADE / 2 : 1.01 }));

  readonly step = signal(-1);
  readonly intro = signal(true);
  readonly still = signal(false);

  constructor() {
    const host = inject(ElementRef).nativeElement as HTMLElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || saveData) {
        this.still.set(true);
        return;
      }

      const stage = host.querySelector<HTMLElement>('.stage')!;
      const imgs = [...host.querySelectorAll<HTMLImageElement>('.scenes img')];
      let raf = 0;

      const render = () => {
        raf = 0;
        const box = host.getBoundingClientRect();
        const run = box.height - stage.offsetHeight;
        const p = run > 0 ? clamp(-box.top / run) : 0;

        host.style.setProperty('--p', p.toFixed(3));
        this.intro.set(p < INTRO_END);
        this.step.set(this.steps.findIndex(s => p >= s.from && p < s.to));

        // Fotografia k apare peste k-1 în FADE; toate se apropie la fel și geometric, deci viteza rămâne constantă tot drumul
        const opacity = imgs.map((_, k) => {
          const x = k ? clamp((p - start(k)) / FADE) : 1;
          return x * x * (3 - 2 * x);
        });
        imgs.forEach((img, k) => {
          img.style.transform = `scale(${Math.pow(ZOOM, clamp((p - start(k)) / LEN)).toFixed(4)})`;
          img.style.opacity = opacity[k].toFixed(3);
          // Doar pozele care se văd rămân desenate (cel mult două odată)
          img.style.visibility = opacity[k] > 0 && (opacity[k + 1] ?? 0) < 1 ? 'visible' : 'hidden';
        });
      };
      const schedule = () => { if (!raf) raf = requestAnimationFrame(render); };

      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', schedule);
      schedule();

      destroyRef.onDestroy(() => {
        cancelAnimationFrame(raf);
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', schedule);
      });
    });
  }
}
