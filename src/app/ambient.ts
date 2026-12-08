/**
 * Fundalul maro al paginii: petele moi din `index.html` (`.ambient`) se umflă și se apropie de cursor
 * în zona în care ajunge, apoi își revin când pleacă.
 *
 * JavaScript-ul doar alege cât de aproape e cursorul de fiecare pată și scrie două-trei proprietăți CSS,
 * și numai când s-a schimbat ceva; mișcarea o face CSS (transform și opacity, pe compozitor).
 * Nu rulează nimic cât timp cursorul stă pe loc. Pe ecrane tactile petele rămân nemișcate,
 * la fel și cu mișcarea redusă.
 */
const REACH = 1.4;   // de la câte raze de centrul petei începe să simtă cursorul
const STEPS = 24;    // `--p` se rotunjește la aceste trepte, ca să nu rescriem stilul la fiecare pixel
const DRAG = 0.05;   // cât se trage pata spre cursor, din distanța până la el

interface Blob { el: HTMLElement; x: number; y: number; r: number; p: number; dx: number; dy: number; }

export function startAmbient(): void {
  const num = (el: HTMLElement, name: string) => parseFloat(el.style.getPropertyValue(name));
  const blobs: Blob[] = Array.from(document.querySelectorAll<HTMLElement>('.ambient > i'), el => (
    { el, x: num(el, '--x') / 100, y: num(el, '--y') / 100, r: num(el, '--s') / 200, p: 0, dx: 0, dy: 0 }
  ));
  if (!blobs.length || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  let cursor: { x: number; y: number } | null = null;
  let raf = 0;

  const apply = () => {
    raf = 0;
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    const unit = Math.max(w, h);   // dimensiunea petelor e în vmax
    for (const b of blobs) {
      let p = 0, dx = 0, dy = 0;
      if (cursor && !reduce.matches) {
        const cx = b.x * w, cy = b.y * h;
        const t = 1 - Math.min(1, Math.hypot(cursor.x - cx, cursor.y - cy) / (b.r * unit * REACH));
        p = Math.round(t * t * (3 - 2 * t) * STEPS) / STEPS;
        dx = Math.round((cursor.x - cx) * DRAG * p / 2) * 2;
        dy = Math.round((cursor.y - cy) * DRAG * p / 2) * 2;
      }
      if (p !== b.p) { b.p = p; b.el.style.setProperty('--p', String(p)); }
      if (dx !== b.dx) { b.dx = dx; b.el.style.setProperty('--dx', `${dx}px`); }
      if (dy !== b.dy) { b.dy = dy; b.el.style.setProperty('--dy', `${dy}px`); }
    }
  };
  const schedule = () => { raf ||= requestAnimationFrame(apply); };

  addEventListener('pointermove', (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    cursor = { x: e.clientX, y: e.clientY };
    schedule();
  }, { passive: true });
  // Cursorul a ieșit din pagină: petele își revin
  document.documentElement.addEventListener('mouseleave', () => { cursor = null; schedule(); });
}
