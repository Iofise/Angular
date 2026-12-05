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
  size: string;
  description: string;
  images: CabinImage[];
}

const PHOTO = {
  /* --- Cabana Modernă --- */
  mo_exterior: '/images/mo-exterior.webp',
  mo_garden:   '/images/mo-garden.webp',
  mo_dining:   '/images/mo-dining.webp',
  mo_living:   '/images/mo-living.webp',
  mo_lounge:   '/images/mo-lounge.webp',
  mo_bedroom:  '/images/mo-bedroom.webp',

  /* --- A-Frame Panoramic: fotografiile cazării Hai la Munte Bran, folosite cu acordul proprietarului --- */
  af_exterior: '/images/hlm-exterior-dusk.webp',
  af_glass:    '/images/hlm-facade-night.webp',
  af_pines:    '/images/hlm-forest-day.webp',
  af_terrace:  '/images/hlm-deck.webp',
  af_living:   '/images/hlm-living.webp',
  af_bedroom:  '/images/hlm-bedroom.webp',

  /* --- Tiny House --- */
  th_exterior: '/images/th-exterior.webp',
  th_forest:   '/images/th-forest.webp',
  th_winter:   '/images/th-winter.webp',
  th_deck:     '/images/th-deck.webp',
  th_living:   '/images/th-living.webp',
  th_stove:    '/images/th-stove.webp'
};

export const CABINS: Cabin[] = [
  {
    name: 'Cabana Modernă',
    slug: 'cabana-moderna',
    price: 1650,
    capacity: '6 persoane',
    maxGuests: 6,
    rooms: '3 dormitoare',
    size: '120 mp',
    description: 'Cea mai mare unitate: living generos, bucătărie completă și trei dormitoare duble.',
    images: [
      { src: PHOTO.mo_exterior, label: 'Exterior' },
      { src: PHOTO.mo_garden,   label: 'Din grădină' },
      { src: PHOTO.mo_dining,   label: 'Bucătăria și masa' },
      { src: PHOTO.mo_living,   label: 'Livingul' },
      { src: PHOTO.mo_lounge,   label: 'Salonul' },
      { src: PHOTO.mo_bedroom,  label: 'Dormitorul' }
    ]
  },
  {
    name: 'A-Frame Panoramic',
    slug: 'a-frame-panoramic',
    price: 1250,
    capacity: '4 persoane',
    maxGuests: 4,
    rooms: '2 dormitoare',
    size: '85 mp',
    description: 'A-frame spațios, cu fațadă de sticlă pe toată înălțimea și living deschis până în vârf.',
    images: [
      { src: PHOTO.af_exterior, label: 'Exterior' },
      { src: PHOTO.af_glass,    label: 'Fațada de sticlă' },
      { src: PHOTO.af_pines,    label: 'Între brazi' },
      { src: PHOTO.af_terrace,  label: 'Terasa' },
      { src: PHOTO.af_living,   label: 'Zona de zi' },
      { src: PHOTO.af_bedroom,  label: 'Dormitorul' }
    ]
  },
  {
    name: 'Tiny House',
    slug: 'tiny-house',
    price: 640,
    capacity: '2 persoane',
    maxGuests: 2,
    rooms: '1 dormitor',
    size: '28 mp',
    description: 'A-frame mic, cu strictul necesar — dar finisaje și mobilier de aceeași calitate.',
    images: [
      { src: PHOTO.th_exterior, label: 'Exterior' },
      { src: PHOTO.th_forest,   label: 'În pădure' },
      { src: PHOTO.th_winter,   label: 'Iarna' },
      { src: PHOTO.th_deck,     label: 'Terasa' },
      { src: PHOTO.th_living,   label: 'Zona de zi' },
      { src: PHOTO.th_stove,    label: 'Soba' }
    ]
  }
];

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

/** Cel mai mic preț — folosit în hero („de la X lei"). */
export const MIN_PRICE = Math.min(...CABINS.map(c => c.price));

/** Numărul maxim de oaspeți pentru o unitate; 1 dacă nu o găsim. */
export function maxGuestsFor(cabinName: string): number {
  return CABIN_BY_NAME[cabinName]?.maxGuests ?? 1;
}

/** Prima fotografie a unei unități, pentru sumare și carduri mici. */
export function coverFor(cabinName: string): string | null {
  return CABIN_BY_NAME[cabinName]?.images[0]?.src ?? null;
}

/** Imaginile generale, folosite pe landing în afara cardurilor. */
export const SITE_PHOTOS = {
  architecture: '/images/hlm-path-dusk.webp',
  interior:     '/images/hlm-glass-wall.webp',
  exterior:     '/images/hlm-patio.webp',
  comfort:      '/images/hlm-bedroom-warm.webp',
  nearby:       '/images/hlm-valley.webp'
};
