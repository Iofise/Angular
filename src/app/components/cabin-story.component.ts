import {
  Component, ChangeDetectionStrategy, ElementRef, DestroyRef,
  afterNextRender, inject, signal
} from '@angular/core';
import { TPipe } from '../i18n/i18n';

/**
 * Drumul la Hai la Munte, de pe potecă până în dormitor: un singur film făcut cu FLUX 3 Video (Higgsfield) din cinci
 * fotografii ale cazării, folosite cu acordul proprietarului. Derularea paginii îl derulează cadru cu cadru.
 * POSTER e primul cadru: apare până se încarcă filmul și rămâne singur cu „reducerea mișcării” sau „economisirea datelor”.
 * Un cadru-cheie la jumătate de secundă, altfel derularea înapoi sare. Din originalul de 1920×1088 (fără sunet):
 *   walk.mp4:          ffmpeg -i in.mp4 -an -vf crop=1920:1080:0:4 -c:v libx264 -preset slow -crf 30 -g 12 -keyint_min 12 -sc_threshold 0 -pix_fmt yuv420p -movflags +faststart walk.mp4
 *   walk-portrait.mp4: la fel, cu -vf crop=608:1080:656:4 și -crf 27
 *   walk-start.webp:   primul cadru din walk.mp4 (cwebp -q 80), ca trecerea de la poză la film să nu se vadă
 */
const POSTER = '/images/story/walk-start.webp';
/** Pe ecranul în picioare se vede doar mijlocul cadrului, așa că telefonul primește doar mijlocul (608×1080, jumătate din mărime). */
const VIDEO = { wide: '/images/story/walk.mp4', tall: '/images/story/walk-portrait.mp4' };
/**
 * Unde schimbă filmul cadrul, ca parte din cele 20 de secunde: grădina (1,21 s), fața cabanei (6,46 s), ușa spre living
 * (10,42 s), scara spre dormitor (16,38 s). Fiecare legendă apare fix pe o tăietură; dacă se schimbă filmul, le găsești cu
 * ffmpeg -i walk.mp4 -vf "select='gt(scene,0.3)',showinfo" -f null -
 */
const CUES = [0.0605, 0.323, 0.521, 0.819];
/** Titlul paginii dispare până la prima tăietură, unde apare prima legendă (literal: intră și în CSS-ul compilat). */
const INTRO_END = 0.0605;
/** Cât din strângere (0–1) trece până pastila a dispărut de tot. */
const FADE_END = 0.9;
/** Câte ecrane de derulare ține strângerea în notch (și în CSS: înălțimea gazdei = film + 1 ecran + SHRINK). */
const SHRINK = 1.6;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Strângerea pornește încet, accelerează la mijloc și se așază la final, oricât de repede derulezi. */
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/**
 * Prima secțiune a paginii: scena rămâne fixată pe ecran cât derulezi, iar filmul merge înainte și înapoi odată cu
 * derularea, de pe potecă până în dormitor. La final cadrul se strânge spre mijlocul de sus și dispare, iar secțiunea
 * cu cabana urcă de dedesubt. Conținutul proiectat (titlul, butoanele) stă peste primul cadru.
 * Cu „reducerea mișcării” sau „economisirea datelor” rămâne doar primul cadru, ca poză, cu legendele una sub alta.
 */
@Component({
  selector: 'app-cabin-story',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.static]': 'still()', '[class.done]': 'done()' },
  template: `
    <div class="stage">
      <!-- Filmul primește src-ul abia în browser, cu mișcare și la prima derulare: altfel nu se descarcă deloc -->
      <div class="scenes" aria-hidden="true">
        <img [src]="poster" alt="" width="1920" height="1080" fetchpriority="high" />
        <video muted playsinline disablepictureinpicture preload="none" width="1920" height="1080"></video>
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
    /* Ultimele 1,6 ecrane din înălțime sunt pentru strângere; marginea negativă face ca secțiunea următoare să urce în timp ce filmul se strânge */
    :host {
      display: block;
      position: relative;
      z-index: 1;
      /* Cutia gazdei acoperă începutul secțiunii de dedesubt: doar scena vizibilă primește clicuri */
      pointer-events: none;
      height: 620vh;
      height: 620svh;
      margin-bottom: -100vh;
      margin-bottom: -100svh;
      --pill-w: 126px;
      --pill-h: 37px;
      --pill-top: calc(env(safe-area-inset-top) + 11px);
    }

    /* După film, cadrul se strânge spre mijlocul de sus, ca o pastilă, și dispare: ca un ecran tras în notch */
    .stage {
      position: sticky;
      top: 0;
      height: 100vh;
      height: 100svh;
      overflow: hidden;
      pointer-events: auto;
      background: var(--ink);
      clip-path: inset(
        calc(var(--qe, 0) * var(--pill-top))
        calc(var(--qe, 0) * (50% - var(--pill-w) / 2))
        calc(var(--qe, 0) * (100% - var(--pill-top) - var(--pill-h)))
        round calc(var(--qe, 0) * 40px)
      );
      /* Dispare puțin înainte de capăt: un salt din meniu se oprește cu câțiva pixeli mai sus */
      opacity: clamp(0, calc((${FADE_END} - var(--q, 0)) / 0.12), 1);

      /* Spre final pastila devine neagră, ca notch-ul */
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        background: #000;
        opacity: clamp(0, calc((var(--q, 0) - 0.5) / 0.3), 1);
        pointer-events: none;
      }
    }
    :host(.done) .stage { visibility: hidden; }

    .scenes {
      position: absolute;
      inset: 0;
      transform: scale(calc(1 - var(--qe, 0) * 0.7));
      transform-origin: 50% 0;
    }

    .scenes img, .scenes video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    /* Filmul acoperă posterul (același cadru) abia după ce are primul cadru */
    .scenes video { opacity: 0; }

    /* Textul stă în stânga-jos; gradientul ține contrastul și peste fotografiile luminoase */
    .scrim {
      position: absolute;
      inset: 0;
      background:
        linear-gradient(to right, rgba(16, 12, 10, 0.72) 0%, rgba(16, 12, 10, 0.3) 50%, transparent 78%),
        linear-gradient(to top, rgba(16, 12, 10, 0.85) 0%, transparent 42%);
      opacity: calc(1 - var(--q, 0) * 4);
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
      :host { height: 560vh; height: 560svh; }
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
      margin-bottom: 0;

      .stage {
        position: relative;
        height: auto;
        min-height: 80vh;
        min-height: 80svh;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        clip-path: none;
        &::after { display: none; }
      }
      .scenes { transform: none; }
      .scenes video { display: none; }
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
  readonly poster = POSTER;

  /** O legendă pentru fiecare oprire de pe drum, de la CUES[k] până la următoarea. */
  readonly steps = [
    {
      title: 'O grădină pentru trei cabane',
      text: 'Poteca pavată trece prin grădină până la ușa ta. Fiecare cabană are balconul ei spre grădină, iar parcarea e gratuită.',
    },
    {
      title: 'Intri singur, la ora ta',
      text: 'Primești codul de acces cu o zi înainte. Nu te așteaptă nimeni la recepție, pentru că nu există una.',
    },
    {
      title: 'Sticlă pe toată înălțimea',
      text: 'Fațada dinspre vale e numai sticlă, așa că pădurea rămâne în cameră și după apus.',
    },
    {
      title: 'Dormitorul de sub acoperiș',
      text: 'Patul stă sub fereastra triunghiulară, așa că dimineața te trezești cu pădurea în față.',
    },
  ].map((s, k) => ({ ...s, from: CUES[k], to: CUES[k + 1] ?? 1.01 }));

  readonly step = signal(-1);
  readonly intro = signal(true);
  readonly still = signal(false);
  /** Filmul s-a strâns de tot: scena nu mai acoperă (nici pentru clic) secțiunea care urcă peste locul ei. */
  readonly done = signal(false);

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
      const video = host.querySelector('video')!;
      let raf = 0;
      let target = 0;

      // O singură căutare odată; la „seeked” prinde ultima poziție cerută, ca derularea rapidă să nu adune o coadă
      const seek = () => {
        if (video.seeking || !video.duration) return;
        const t = target * (video.duration - 0.05);
        if (Math.abs(video.currentTime - t) > 0.02) video.currentTime = t;
      };
      video.addEventListener('seeked', seek);
      const portrait = matchMedia('(orientation: portrait)');
      // Posterul rămâne la vedere până are filmul primul cadru, și la fiecare schimbare de fișier
      const play = (src: string) => {
        video.style.opacity = '0';
        video.addEventListener('loadeddata', () => { video.style.opacity = '1'; seek(); }, { once: true });
        video.src = src;
      };
      // Filmul (8–16 MB) se descarcă abia la prima derulare și doar cât scena e pe ecran: cine nu derulează rămâne
      // doar cu posterul, iar un salt direct mai jos (din galerie, la „Înapoi”) nu-l descarcă degeaba
      const load = () => {
        if (!window.scrollY || host.getBoundingClientRect().bottom <= window.innerHeight + 1) return;
        window.removeEventListener('scroll', load);
        video.preload = 'auto';
        play(portrait.matches ? VIDEO.tall : VIDEO.wide);
      };
      window.addEventListener('scroll', load, { passive: true });
      load();
      // Telefonul întors: varianta îngustă, întinsă pe un ecran lat, ar ieși mărită și neclară
      const rotate = () => { if (video.src) play(portrait.matches ? VIDEO.tall : VIDEO.wide); };
      portrait.addEventListener('change', rotate);

      const render = () => {
        raf = 0;
        const box = host.getBoundingClientRect();
        const screen = stage.offsetHeight;
        // Cât stă scena fixată: filmul, apoi SHRINK ecrane în care se strânge
        const film = box.height - (1 + SHRINK) * screen;
        const p = film > 0 ? clamp(-box.top / film) : 0;
        const q = clamp((-box.top - film) / (SHRINK * screen));

        host.style.setProperty('--p', p.toFixed(3));
        host.style.setProperty('--q', q.toFixed(3));
        host.style.setProperty('--qe', easeInOut(q).toFixed(3));
        this.intro.set(p < INTRO_END);
        this.step.set(q > 0 ? -1 : this.steps.findIndex(s => p >= s.from && p < s.to));
        this.done.set(q >= FADE_END);
        target = p;
        seek();
      };
      const schedule = () => { if (!raf) raf = requestAnimationFrame(render); };

      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', schedule);
      schedule();

      destroyRef.onDestroy(() => {
        cancelAnimationFrame(raf);
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('scroll', load);
        window.removeEventListener('resize', schedule);
        portrait.removeEventListener('change', rotate);
      });
    });
  }
}
