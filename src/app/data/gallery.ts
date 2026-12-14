/**
 * Galeria completă, pe încăperi, ca turul foto de pe platformele de cazare. Fotografiile vin din anunțul public
 * (cu acordul proprietarului); `NN.webp` are maximum 1600px pentru fereastra pe tot ecranul, `NN-sm.webp` 720px
 * pentru grilă. Legendele spun doar ce se vede în poză.
 * Pozele care apar mai mari decât fișierul pe ecrane retina (08 și 25 pe paginile de cont, 17 și 27 la dotări, 09 și 15 în galerie) au fost mărite de 1,5 ori
 * cu Lanczos și o ușoară accentuare, ca să nu se vadă moi: ffmpeg -vf "scale=1.5x:flags=lanczos,unsharp=5:5:0.7:5:5:0.0" apoi cwebp -q 70 -m 6 -sharp_yuv.
 */
export interface GalleryPhoto {
  src: string;
  thumb: string;
  label: string;
  /** Mărimea miniaturii, în pixeli: dă forma plăcii din colaj (în picioare sau culcată) */
  w: number;
  h: number;
  /** Unde stă subiectul poză, când cadrul o taie (object-position): doar pentru pozele pe care centrul geometric nu le prinde bine */
  focus?: string;
}

export interface GalleryGroup {
  /** Ancora din adresă: /galerie#dormitorul */
  id: string;
  title: string;
  /** Numele de pe butoanele din cardul cabanei, unde titlul întreg nu încape */
  short?: string;
  /** Prima poză e cea mare a încăperii; restul intră în colaj */
  photos: GalleryPhoto[];
}

const photo = (n: string, label: string, w: number, h: number, focus?: string): GalleryPhoto =>
  ({ src: `/images/gallery/${n}.webp`, thumb: `/images/gallery/${n}-sm.webp`, label, w, h, focus });

export const GALLERY: GalleryGroup[] = [
  {
    id: 'exterior',
    title: 'Exteriorul',
    photos: [
      photo('04', 'Cabana seara, cu lumina aprinsă', 720, 480),
      photo('01', 'Cabana, văzută din grădină', 720, 480),
      photo('02', 'Cabana și poteca pavată', 720, 480),
      photo('03', 'Intrarea, seara', 480, 720),
      photo('05', 'Grădina luminată, seara', 720, 480),
      photo('06', 'Fațada de sticlă, seara', 589, 720),
      photo('07', 'Balconul, lângă peretele de sticlă', 480, 720),
      photo('08', 'Balconul, spre pădure', 480, 720),
    ],
  },
  {
    id: 'zona-de-zi',
    title: 'Zona de zi',
    photos: [
      photo('09', 'Zona de zi, cu peretele de sticlă în capăt', 720, 576),
      photo('10', 'Canapeaua și scaunul suspendat', 720, 480),
      photo('11', 'Peretele de sticlă, spre pădure', 720, 480),
      photo('12', 'Masa din zona de zi', 720, 480),
      photo('16', 'Interiorul, de la intrare spre sticlă', 720, 576),
    ],
  },
  {
    id: 'bucataria',
    title: 'Bucătăria',
    photos: [
      photo('15', 'Masa, bucătăria și scara roșie spre dormitor', 720, 576),
      photo('14', 'Colțul de bucătărie, cu rafturi', 480, 720),
      photo('13', 'Bucătăria, cu chiuvetă și plită', 480, 720),
    ],
  },
  {
    id: 'dormitorul',
    title: 'Dormitorul',
    photos: [
      photo('19', 'Patul, cu geamul triunghiular în spate', 720, 480),
      // Poza înaltă întâi: în colaj stă singură pe prima coloană, iar celelalte două ies la fel de înalte
      photo('21', 'Vârful peretelui de sticlă', 480, 720),
      photo('17', 'Patul de sub acoperiș', 720, 480),
      photo('18', 'Dormitorul, cu balustrada roșie', 720, 576),
    ],
  },
  {
    id: 'baia',
    title: 'Baia',
    photos: [
      // Singura poză a băii e în picioare: în cadrele culcate rămân chiuvetele și toaleta, nu tavanul și gresia
      photo('22', 'Baia, cu chiuvetă și toaletă', 576, 720, '50% 55%'),
    ],
  },
  {
    id: 'gradina',
    title: 'Grădina și împrejurimile',
    short: 'Grădina',
    photos: [
      photo('24', 'Masa de afară, pe dalele din grădină', 720, 480),
      photo('23', 'Masa de afară, lângă cabană', 480, 720),
      photo('25', 'Grădina dintre cabane, în lumina de seară', 480, 720),
      photo('26', 'Trepte din lemn vechi, între pietre', 720, 480),
      photo('27', 'Priveliștea din apropiere', 720, 480),
    ],
  },
];

export const PHOTO_COUNT = GALLERY.reduce((n, g) => n + g.photos.length, 0);

/** O poză din cardul cabanei, cu încăperea ei (butonul de sus și ancora din galerie). */
export interface CardPhoto extends GalleryPhoto {
  roomId: string;
  room: string;
}

/**
 * Pozele pentru cardul cabanei: câteva din fiecare încăpere, în ordinea galeriei, toate în același cadru 4:3. De aceea sunt culcate:
 * cele în picioare s-ar tăia la jumătate și le găsești întregi în /galerie. Nu sunt aici pozele pe care le are altă parte din site
 * (evantaiul, dotările, paginile de cont, sumarul rezervării; vezi SITE_PHOTOS), ca nicio fotografie să nu se repete: de aceea baia (22) lipsește din card.
 */
const KEY = ['04', '01', '09', '11', '16', '15', '19', '18', '24'];
export const CARD_PHOTOS: CardPhoto[] = GALLERY.flatMap(g =>
  g.photos.filter(p => KEY.some(n => p.src.endsWith(`/${n}.webp`))).map(p => ({ ...p, roomId: g.id, room: g.short ?? g.title })),
);

/** Forma plăcii din colaj, înălțime pe lățime: pozele în picioare se taie la 4:5, ca să nu iasă coloane prea lungi */
export const tileRatio = (p: { w: number; h: number }): number => Math.min(p.h / p.w, 1.25);

/**
 * Împarte fotografiile unei încăperi în `lead.length` coloane de colaj cât mai egale ca înălțime. Fiecare coloană
 * păstrează ordinea din listă, iar prima fotografie rămâne sus în stânga. Înălțimile se măsoară în lățimi de coloană:
 * forma plăcii (`tileRatio`), plus `gap` pentru spațiul de sub ea; `lead` e cât pornește fiecare coloană mai jos (ca în CSS).
 * Le încearcă pe toate: la cel mult 7 poze și 3 coloane sunt 729 de variante, o singură dată la pornire.
 */
export function toColumns<T extends { w: number; h: number }>(photos: T[], lead = [0, 0.2, 0.08], gap = 0.08): T[][] {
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
