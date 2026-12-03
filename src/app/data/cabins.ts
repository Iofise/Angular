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
  mo_exterior: 'https://images.unsplash.com/photo-1595521624992-48a59aef95e3?q=80&w=1200&auto=format&fit=crop',
  mo_garden:   'https://images.unsplash.com/photo-1595877244574-e90ce41ce089?q=80&w=1200&auto=format&fit=crop',
  mo_dining:   'https://images.unsplash.com/photo-1704902949428-65e05241291a?q=80&w=1200&auto=format&fit=crop',
  mo_living:   'https://images.unsplash.com/photo-1664369058082-ee8e36028106?q=80&w=1200&auto=format&fit=crop',
  mo_lounge:   'https://images.unsplash.com/photo-1680962884378-b69a04b9969c?q=80&w=1200&auto=format&fit=crop',
  mo_bedroom:  'https://images.unsplash.com/photo-1727706572437-4fcda0cbd66f?q=80&w=1200&auto=format&fit=crop',

  /* --- A-Frame Panoramic --- */
  af_exterior: 'https://images.unsplash.com/photo-1666934209851-aeecb19afb4a?q=80&w=1200&auto=format&fit=crop',
  af_glass:    'https://images.unsplash.com/photo-1666934209832-f8daf644f622?q=80&w=1200&auto=format&fit=crop',
  af_pines:    'https://images.unsplash.com/photo-1723663561534-9b129f182785?q=80&w=1200&auto=format&fit=crop',
  af_terrace:  'https://images.unsplash.com/photo-1697462248408-25479e5acfb0?q=80&w=1200&auto=format&fit=crop',
  af_living:   'https://images.unsplash.com/photo-1697462247859-4c490d6c5c88?q=80&w=1200&auto=format&fit=crop',
  af_table:    'https://images.unsplash.com/photo-1697807713040-b5fb60d6f012?q=80&w=1200&auto=format&fit=crop',

  /* --- Tiny House --- */
  th_exterior: 'https://images.unsplash.com/photo-1525113990976-399835c43838?q=80&w=1200&auto=format&fit=crop',
  th_forest:   'https://images.unsplash.com/photo-1723663758069-f62e8a5db92e?q=80&w=1200&auto=format&fit=crop',
  th_winter:   'https://images.unsplash.com/photo-1638985787285-46f05ff063f2?q=80&w=1200&auto=format&fit=crop',
  th_deck:     'https://images.unsplash.com/photo-1697807650304-907257330a3e?q=80&w=1200&auto=format&fit=crop',
  th_living:   'https://images.unsplash.com/photo-1591825729269-caeb344f6df2?q=80&w=1200&auto=format&fit=crop',
  th_stove:    'https://images.unsplash.com/photo-1631630259742-c0f0b17c6c10?q=80&w=1200&auto=format&fit=crop'
};

export const CABINS: Cabin[] = [
  {
    name: 'Cabana Modernă',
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
      { src: PHOTO.af_terrace,  label: 'Terasa cu foc' },
      { src: PHOTO.af_living,   label: 'Zona de zi' },
      { src: PHOTO.af_table,    label: 'Masa lungă' }
    ]
  },
  {
    name: 'Tiny House',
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
  hero:         'https://images.unsplash.com/photo-1542718610-a1d656d1884c?q=80&w=2000&auto=format&fit=crop',
  architecture: 'https://images.unsplash.com/photo-1666934209851-aeecb19afb4a?q=80&w=1400&auto=format&fit=crop',
  fireplace:    'https://images.unsplash.com/photo-1680703486830-1b5af60635d7?q=80&w=1200&auto=format&fit=crop',
  hotTub:       'https://images.unsplash.com/photo-1647481259677-6c7fd7c0b00c?q=80&w=1200&auto=format&fit=crop',
  comfort:      'https://images.unsplash.com/photo-1727271173705-c9c6fad3acbb?q=80&w=1200&auto=format&fit=crop',
  trail:        'https://images.unsplash.com/photo-1601919297600-8ffbfd160d2d?q=80&w=1200&auto=format&fit=crop'
};
