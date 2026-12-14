import { CABIN_TYPE, SITE_PHOTOS } from './cabins';
import { CARD_PHOTOS, GALLERY, tileRatio, toColumns } from './gallery';

/** În galerie, prima poză a încăperii e cea mare; colajul primește restul. */
const collages = GALLERY.map(g => g.photos.slice(1)).filter(rest => rest.length);

describe('toColumns', () => {
  const LEAD = [0, 0.2, 0.08];
  const height = (col: { w: number; h: number }[], lead: number) => col.reduce((s, p) => s + tileRatio(p) + 0.08, lead);

  it('keeps every photo once, in list order inside each column, with the first one top left', () => {
    for (const rest of collages) {
      const cols = toColumns(rest);
      expect(cols.length).toBe(3);
      expect(cols[0][0]).toBe(rest[0]);
      expect(cols.flat().length).toBe(rest.length);
      expect(new Set(cols.flat()).size).toBe(rest.length);
      for (const col of cols) {
        const order = col.map(p => rest.indexOf(p));
        expect(order).toEqual([...order].sort((a, b) => a - b));
      }
    }
  });

  it('keeps the columns close in height when a room has a photo for each column (the last photo of a shorter column stretches the rest)', () => {
    for (const rest of collages.filter(r => r.length >= 3)) {
      const heights = toColumns(rest).map((col, i) => height(col, LEAD[i]));
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.6);
    }
  });

  it('returns no columns for an empty room', () => {
    expect(toColumns([])).toEqual([]);
  });
});

describe('CARD_PHOTOS', () => {
  it('takes a few photos from every room, in gallery order, starting with the evening exterior', () => {
    const all = GALLERY.flatMap(g => g.photos.map(p => p.src));
    expect(CARD_PHOTOS[0].src).toBe('/images/gallery/04.webp');
    expect(CARD_PHOTOS.map(p => all.indexOf(p.src))).toEqual([...CARD_PHOTOS.map(p => all.indexOf(p.src))].sort((a, b) => a - b));
    // Baia are o singură poză, în picioare, și e la dotări
    expect([...new Set(CARD_PHOTOS.map(p => p.roomId))]).toEqual(['exterior', 'zona-de-zi', 'bucataria', 'dormitorul', 'gradina']);
  });

  it('shares no photo with the rest of the site', () => {
    const elsewhere = [CABIN_TYPE.cover, ...SITE_PHOTOS.about, ...Object.values(SITE_PHOTOS.amenities)];
    expect(new Set(elsewhere).size).withContext('a photo used twice outside the card').toBe(elsewhere.length);
    for (const p of CARD_PHOTOS) expect(elsewhere).withContext(p.src).not.toContain(p.src);
  });

  it('keeps every card photo whole in the 4:3 frame: landscape, or standing with a focal point', () => {
    for (const p of CARD_PHOTOS) expect(p.w >= p.h || !!p.focus).withContext(p.src).toBe(true);
  });
});
