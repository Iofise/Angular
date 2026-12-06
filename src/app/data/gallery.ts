/**
 * Galeria completă, pe încăperi, ca turul foto de pe platformele de cazare. Fotografiile vin din anunțul public
 * (cu acordul proprietarului); `NN.webp` are maximum 1600px pentru fereastra pe tot ecranul, `NN-sm.webp` 720px
 * pentru grilă. Legendele spun doar ce se vede în poză.
 */
export interface GalleryPhoto {
  src: string;
  thumb: string;
  label: string;
  /** Mărimea miniaturii, în pixeli: dă forma plăcii din colaj (în picioare sau culcată) */
  w: number;
  h: number;
}

export interface GalleryGroup {
  title: string;
  photos: GalleryPhoto[];
}

const photo = (n: string, label: string, w: number, h: number): GalleryPhoto =>
  ({ src: `/images/gallery/${n}.webp`, thumb: `/images/gallery/${n}-sm.webp`, label, w, h });

export const GALLERY: GalleryGroup[] = [
  {
    title: 'Exteriorul',
    photos: [
      photo('01', 'Cabana, văzută din grădină', 720, 480),
      photo('02', 'Cabana și poteca pavată', 720, 480),
      photo('03', 'Intrarea, seara', 480, 720),
      photo('04', 'Cabana seara, cu lumina aprinsă', 720, 480),
      photo('05', 'Grădina luminată, seara', 720, 480),
      photo('06', 'Fațada de sticlă, seara', 589, 720),
      photo('07', 'Balconul, lângă peretele de sticlă', 480, 720),
      photo('08', 'Balconul, spre pădure', 480, 720),
    ],
  },
  {
    title: 'Zona de zi și bucătăria',
    photos: [
      photo('09', 'Zona de zi, cu peretele de sticlă în capăt', 720, 576),
      photo('10', 'Canapeaua și scaunul suspendat', 720, 480),
      photo('11', 'Peretele de sticlă, spre pădure', 720, 480),
      photo('12', 'Masa din zona de zi', 720, 480),
      photo('13', 'Bucătăria, cu chiuvetă și plită', 480, 720),
      photo('14', 'Colțul de bucătărie, cu rafturi', 480, 720),
      photo('15', 'Masa, bucătăria și scara roșie spre dormitor', 720, 576),
      photo('16', 'Interiorul, de la intrare spre sticlă', 720, 576),
    ],
  },
  {
    title: 'Dormitorul și baia',
    photos: [
      photo('19', 'Patul, cu geamul triunghiular în spate', 720, 480),
      photo('17', 'Patul de sub acoperiș', 720, 480),
      photo('18', 'Dormitorul, cu balustrada roșie', 720, 576),
      photo('21', 'Vârful peretelui de sticlă', 480, 720),
      photo('22', 'Baia, cu chiuvetă și toaletă', 576, 720),
    ],
  },
  {
    title: 'Grădina și împrejurimile',
    photos: [
      photo('24', 'Masa de afară, pe dalele din grădină', 720, 480),
      photo('23', 'Masa de afară, lângă cabană', 480, 720),
      photo('25', 'Grădina dintre cabane, în lumina de seară', 480, 720),
      photo('26', 'Trepte din lemn vechi, între pietre', 720, 480),
      photo('27', 'Priveliștea din apropiere', 720, 480),
    ],
  },
];

/** Forma plăcii din colaj, înălțime pe lățime: pozele în picioare se taie la 4:5, ca să nu iasă coloane prea lungi */
export const tileRatio = (p: { w: number; h: number }): number => Math.min(p.h / p.w, 1.25);

/**
 * Împarte fotografiile unei încăperi în `lead.length` coloane de colaj cât mai egale ca înălțime. Fiecare coloană
 * păstrează ordinea din listă, iar prima fotografie rămâne sus în stânga. Înălțimile se măsoară în lățimi de coloană:
 * forma plăcii (`tileRatio`), plus `gap` pentru spațiul de sub ea; `lead` e cât pornește fiecare coloană mai jos (ca în CSS).
 * Le încearcă pe toate: la cel mult 8 poze și 4 coloane sunt 16.384 de variante, o singură dată la pornire.
 */
export function toColumns<T extends { w: number; h: number }>(photos: T[], lead = [0, 0.2, 0.08, 0.14], gap = 0.08): T[][] {
  const n = lead.length;
  if (!photos.length) return [];
  let best: T[][] = [];
  let bestSpread = Infinity;
  for (let code = 0; code < n ** (photos.length - 1); code++) {
    const cols: T[][] = Array.from({ length: n }, () => []);
    cols[0].push(photos[0]);
    let c = code;
    for (const p of photos.slice(1)) { cols[c % n].push(p); c = Math.floor(c / n); }
    const heights = cols.map((col, i) => col.reduce((sum, p) => sum + tileRatio(p) + gap, lead[i]));
    const spread = Math.max(...heights) - Math.min(...heights);
    if (spread < bestSpread - 1e-9) { best = cols; bestSpread = spread; }
  }
  return best;
}
