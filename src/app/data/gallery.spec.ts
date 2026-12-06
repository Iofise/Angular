import { GALLERY, tileRatio, toColumns } from './gallery';

describe('toColumns', () => {
  const height = (col: { w: number; h: number }[], lead: number) => col.reduce((s, p) => s + tileRatio(p) + 0.08, lead);

  it('keeps every photo once, in list order inside each column, with the first one top left', () => {
    for (const group of GALLERY) {
      const cols = toColumns(group.photos);
      expect(cols.length).toBe(4);
      expect(cols[0][0]).toBe(group.photos[0]);
      expect(cols.flat().length).toBe(group.photos.length);
      expect(new Set(cols.flat()).size).toBe(group.photos.length);
      for (const col of cols) {
        const order = col.map(p => group.photos.indexOf(p));
        expect(order).toEqual([...order].sort((a, b) => a - b));
      }
    }
  });

  it('keeps the columns of each room close in height (the last photo of a shorter column stretches the rest)', () => {
    for (const group of GALLERY) {
      const heights = toColumns(group.photos).map((col, i) => height(col, [0, 0.2, 0.08, 0.14][i]));
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.6);
    }
  });

  it('returns no columns for an empty room', () => {
    expect(toColumns([])).toEqual([]);
  });
});
