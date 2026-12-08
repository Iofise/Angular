/**
 * Dâra subțire și luminoasă pe care o lasă cursorul pe fundalul maro al paginii.
 *
 * Pânza stă în spatele întregii pagini (z-index negativ, deasupra doar a fundalului corpului),
 * așa că poze, filmul, cardurile și textul o acoperă singure: dâra se vede numai pe maro.
 * Costul e mic: o singură pânză, desenată doar cât timp există puncte în viață,
 * fără blur și fără `shadowBlur`; când cursorul stă pe loc, nu rulează nimic.
 * Nu pornește pe ecrane tactile și nici cu mișcarea redusă.
 */
const LIFE = 520;       // ms cât trăiește un punct al dârei
const BREAK = 120;      // ms fără mișcare după care dâra se rupe, ca să nu unească două gesturi
const MAX_POINTS = 72;
const BUCKETS = 7;      // dâra se desenează în trepte de vârstă: o trecere pe treaptă, fără margini îngroșate la îmbinări

interface Point { x: number; y: number; t: number; gap: boolean; }

export function startCursorTrail(): void {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'cursor-trail';
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // O pânză cu un pixel pe pixel CSS: lumina e moale oricum, iar ecranele dense nu plătesc de patru ori
  const resize = () => {
    canvas.width = document.documentElement.clientWidth;
    canvas.height = document.documentElement.clientHeight;
  };
  resize();
  addEventListener('resize', resize, { passive: true });

  const points: Point[] = [];
  let raf = 0;

  const frame = (now: number) => {
    raf = 0;
    while (points.length && now - points[0].t > LIFE) points.shift();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!points.length) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let b = 0; b < BUCKETS; b++) {
      const path = new Path2D();
      let any = false;
      for (let i = 1; i < points.length; i++) {
        const p = points[i];
        if (p.gap) continue;
        const bucket = Math.min(BUCKETS - 1, Math.floor((1 - (now - p.t) / LIFE) * BUCKETS));
        if (bucket !== b) continue;
        path.moveTo(points[i - 1].x, points[i - 1].y);
        path.lineTo(p.x, p.y);
        any = true;
      }
      if (!any) continue;
      const f = (b + 1) / BUCKETS;   // 1 la capul dârei, spre 0 la coadă
      ctx.strokeStyle = `rgba(184, 112, 56, ${0.13 * f * f})`;
      ctx.lineWidth = 3 + 6 * f;
      ctx.stroke(path);
      ctx.strokeStyle = `rgba(214, 160, 110, ${0.5 * f * f})`;
      ctx.lineWidth = 0.7 + 1.5 * f;
      ctx.stroke(path);
    }
    raf = requestAnimationFrame(frame);
  };

  addEventListener('pointermove', (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || reduce.matches) return;
    // Evenimentele grupate de browser dau o dâră mai netedă; unde lipsesc (Safari, evenimente sintetice) rămâne evenimentul însuși
    const batch = e.getCoalescedEvents?.() ?? [];
    for (const c of batch.length ? batch : [e]) {
      const last = points[points.length - 1];
      points.push({ x: c.clientX, y: c.clientY, t: c.timeStamp, gap: !last || c.timeStamp - last.t > BREAK });
    }
    if (points.length > MAX_POINTS) points.splice(0, points.length - MAX_POINTS);
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });
}
