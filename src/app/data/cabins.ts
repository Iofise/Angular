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

export interface CabinImage {
  src: string;
  label: string;
}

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
  description: string;
  images: CabinImage[];
}

/** Fotografiile cazării Hai la Munte Bran, folosite cu acordul proprietarului. */
const PHOTOS: CabinImage[] = [
  { src: '/images/hlm-exterior-dusk.webp', label: 'Exterior' },
  { src: '/images/hlm-facade-night.webp',  label: 'Fațada de sticlă' },
  { src: '/images/hlm-forest-day.webp',    label: 'Între brazi' },
  { src: '/images/hlm-deck.webp',          label: 'Terasa' },
  { src: '/images/hlm-living.webp',        label: 'Zona de zi' },
  { src: '/images/hlm-bedroom.webp',       label: 'Dormitorul' }
];

/** Ce au în comun cele trei cabane; capacitatea și paturile sunt cele din anunțurile de pe Expedia și Hotels.com. */
const A_FRAME = {
  price: 1000,
  capacity: '3 persoane',
  maxGuests: 3,
  rooms: '1 dormitor',
  beds: 'Pat queen și canapea extensibilă',
  description: 'Un dormitor cu pat queen și o canapea extensibilă de o persoană. Fiecare cabană are balcon spre grădină.',
  images: PHOTOS
};

/** Ce vede oaspetele: un singur card și un singur rând în calendar, pentru că toate cabanele sunt la fel. */
export const CABIN_TYPE: Omit<Cabin, 'slug'> = { name: 'Cabana A-frame', ...A_FRAME };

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
  return (cabinName === CABIN_TYPE.name ? CABIN_TYPE : CABIN_BY_NAME[cabinName])?.images[0]?.src ?? null;
}

/** Imaginile generale, folosite pe landing în afara cardurilor. */
export const SITE_PHOTOS = {
  architecture: '/images/hlm-path-dusk.webp',
  interior:     '/images/hlm-glass-wall.webp',
  exterior:     '/images/hlm-garden-dusk.webp',
  comfort:      '/images/hlm-bedroom-warm.webp',
  nearby:       '/images/hlm-valley.webp'
};
