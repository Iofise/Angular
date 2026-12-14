/**
 * =========================================================
 * SURSA UNICĂ PENTRU UNITĂȚILE DE CAZARE
 * src/app/data/cabins.ts
 *
 * Orice modificare de preț, capacitate sau fotografii se face
 * DOAR aici. Landing-ul, calendarul de disponibilitate și
 * panoul de administrare citesc din acest fișier.
 * =========================================================
 */

export interface Cabin {
  /** Numele e și cheia sub care se salvează rezervările — schimbă-l cu grijă. */
  name: string;
  /** Din el se fac linkul calendarului iCal și numele variabilei ICAL_IMPORT_*; doar litere mici și cratime. */
  slug: string;
  price: number;
  capacity: string;
  maxGuests: number;
  rooms: string;
  beds: string;
  /** Poza din sumarele rezervărilor; pozele din card și din galerie sunt în gallery.ts */
  cover: string;
}

/** Ce au în comun cele trei cabane; capacitatea și paturile sunt cele din anunțurile de pe Expedia și Hotels.com. */
const A_FRAME = {
  price: 798,
  capacity: '4 persoane',
  maxGuests: 4,
  rooms: '1 dormitor',
  beds: 'Pat queen și canapea extensibilă',
  cover: '/images/gallery/02.webp'
};

/** Ce vede oaspetele: un singur card și un singur rând în calendar, pentru că toate cabanele sunt la fel. */
export const CABIN_TYPE: Omit<Cabin, 'slug'> = { name: 'Cabana', ...A_FRAME };

/** Cabanele care se rezervă: oaspetele alege doar perioada, iar rezervarea o primește prima liberă pe tot sejurul. */
export const CABINS: Cabin[] = [1, 2, 3].map(n => ({ name: `Cabana ${n}`, slug: `cabana-${n}`, ...A_FRAME }));

/** Căutare rapidă după nume, pentru locurile unde avem doar numele salvat. */
export const CABIN_BY_NAME: Record<string, Cabin> = CABINS.reduce((acc, cabin) => {
  acc[cabin.name] = cabin;
  return acc;
}, {} as Record<string, Cabin>);

/** Cursul pentru euro în versiunea în engleză. Orientativ: plata se face în lei, iar suma în euro e doar informativă. */
export const RON_PER_EUR = 5;

/** Numărul minim de nopți pentru o rezervare făcută de client. */
export const MIN_NIGHTS = 2;

/** Procentul cerut ca avans la rezervare. */
export const DEPOSIT_RATE = 0.3;

/** Numărul maxim de oaspeți pentru o unitate; 1 dacă nu o găsim. */
export function maxGuestsFor(cabinName: string): number {
  return CABIN_BY_NAME[cabinName]?.maxGuests ?? 1;
}

/** Prima fotografie a unei unități, pentru sumare și carduri mici. */
export function coverFor(cabinName: string): string | null {
  return (cabinName === CABIN_TYPE.name ? CABIN_TYPE : CABIN_BY_NAME[cabinName])?.cover ?? null;
}

/**
 * Fotografiile din afara cardului cabanei și a galeriei, toate din galerie. Fiecare fotografie apare într-un singur loc din site:
 * nu e nici în card, nici în altă secțiune, nici pe altă pagină (galeria întreagă e singura care le are pe toate).
 * Paginile de cont și pagina 404 și le iau din CSS (login.scss, register.scss, forgot-password.scss, not-found.ts): 06, 08, 25 și 12;
 * `cover` de mai sus e 02. Testul din e2e/photos.spec.ts citește paginile și verifică să nu se repete nimic.
 */
export const SITE_PHOTOS = {
  /** „De ce arată locul așa”: afară, înăuntru, seara */
  about: ['/images/gallery/03.webp', '/images/gallery/10.webp', '/images/gallery/05.webp'],
  /** Dotări și facilități: câte una pe grup (dormitorul și baia au două, una sub alta) */
  amenities: {
    living:  '/images/gallery/14.webp',
    bedroom: '/images/gallery/17.webp',
    bath:    '/images/gallery/22.webp',
    outside: '/images/gallery/23.webp',
    comfort: '/images/gallery/07.webp',
    nearby:  '/images/gallery/27.webp',
  },
};
