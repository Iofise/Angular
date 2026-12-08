/**
 * Cursorul trage o dungă prin fundalul întunecat al paginii, ca printr-o suprafață fină și uscată:
 * un șanț între două muchii calde, luminat din aceeași parte ca restul paginii (sus-stânga), cu capătul rotunjit.
 * Apoi dunga se lățește, se umple și se estompează încet, până dispare.
 *
 * Pânza stă în spatele paginii (z-index negativ, deasupra doar a fundalului corpului), deci poze, film,
 * carduri pline și text o acoperă și dunga se vede doar pe fundal. Fără blur și fără lumini difuze:
 * două treceri de linii (muchiile, apoi șanțul tăiat din ele). Se desenează numai cât există puncte în viață;
 * cursorul pe loc nu costă nimic. Nu pornește pe ecrane tactile și nici cu mișcarea redusă.
 */
const LIFE = 1700;      // ms cât se mai vede o dungă
const BREAK = 120;      // ms fără mișcare după care dunga se rupe, ca să nu unească două gesturi
const MAX_POINTS = 220;
const BUCKETS = 10;     // dunga se desenează în trepte de vârstă, fiecare dintr-o singură trecere
const EDGE_ALPHA = 0.11; // cea mai luminoasă muchie rămâne sub contrastul 4.5:1 al textului mic de dedesubt
const LIGHT = 0.8;      // px: șanțul se mută spre lumină, deci muchia din partea opusă iese mai groasă și mai luminată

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

  // Un pixel pe pixel CSS: dunga e moale oricum, iar ecranele dense nu plătesc de patru ori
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

    // O cale pe treaptă de vârstă; punctele sunt în ordinea timpului, deci treptele vin una după alta fără goluri
    const paths = Array.from({ length: BUCKETS }, () => new Path2D());
    const used: boolean[] = new Array(BUCKETS).fill(false);
    let current = -1;
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      if (p.gap) { current = -1; continue; }
      const b = Math.min(BUCKETS - 1, Math.floor((1 - (now - p.t) / LIFE) * BUCKETS));
      if (b !== current) paths[b].moveTo(points[i - 1].x, points[i - 1].y);
      paths[b].lineTo(p.x, p.y);
      used[b] = true;
      current = b;
    }
    const head = used.lastIndexOf(true);
    const fresh = (b: number) => (b + 0.5) / BUCKETS;                  // 1 la capătul dungii, spre 0 la coadă
    const width = (b: number) => 9 + 6 * (1 - fresh(b));              // pe măsură ce îmbătrânește, dunga se lățește

    ctx.lineJoin = 'round';
    for (let b = 0; b < BUCKETS; b++) {      // muchiile
      if (!used[b]) continue;
      ctx.lineCap = b === head ? 'round' : 'butt';
      ctx.strokeStyle = `rgba(238, 214, 188, ${EDGE_ALPHA * fresh(b) ** 1.4})`;
      ctx.lineWidth = width(b);
      ctx.stroke(paths[b]);
    }
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';   // la `destination-out` contează doar opacitatea: plină, ca să taie șanțul de tot
    ctx.translate(-LIGHT, -LIGHT);
    for (let b = 0; b < BUCKETS; b++) {      // șanțul dintre ele, care se umple pe măsură ce dunga îmbătrânește
      if (!used[b]) continue;
      ctx.lineCap = b === head ? 'round' : 'butt';
      ctx.lineWidth = width(b) * 0.62 * fresh(b) ** 0.6;
      ctx.stroke(paths[b]);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(frame);
  };

  addEventListener('pointermove', (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || reduce.matches) return;
    // Evenimentele grupate de browser dau o linie mai netedă; unde lipsesc (Safari, evenimente sintetice) rămâne evenimentul însuși
    const batch = e.getCoalescedEvents?.() ?? [];
    for (const c of batch.length ? batch : [e]) {
      const last = points[points.length - 1];
      points.push({ x: c.clientX, y: c.clientY, t: c.timeStamp, gap: !last || c.timeStamp - last.t > BREAK });
    }
    if (points.length > MAX_POINTS) points.splice(0, points.length - MAX_POINTS);
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });
}
