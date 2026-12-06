/** Datele de contact Hai la Munte, primite de la proprietar în decembrie 2026: un singur loc pentru pagină, JSON-LD și chitanță. */
export const CONTACT = {
  street: 'Calea Zănoaga 21',
  phone: '0724 263 486',
  phoneHref: 'tel:+40724263486',
  email: 'booking@hailamuntebran.ro',
  /** Pentru hartă și traseu: adresa duce direct la pinul „Hai La Munte Bran” din Google Maps (cu „, Brașov” la final, nu îl mai găsește) */
  mapQuery: encodeURIComponent('Calea Zănoaga 21, Bran'),
};

/** Rețelele sociale, cu iconuri de contur desenate pe o grilă de 24, ca restul iconurilor din site */
export const SOCIAL = [
  {
    name: 'Instagram',
    url: 'https://www.instagram.com/hai_la_munte_bran/',
    icon: 'M7.5 3.5h9a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4ZM12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5ZM17.25 6.9v.01',
  },
  {
    name: 'TikTok',
    url: 'https://www.tiktok.com/@hailamuntebran.ro',
    icon: 'M13.75 3.5v11.75a3.5 3.5 0 1 1-3.5-3.5M13.75 3.5c.35 2.7 2.15 4.45 5 4.75',
  },
  {
    name: 'Facebook',
    url: 'https://www.facebook.com/HailamunteBran/',
    icon: 'M15.5 3.5h-2.25A3.75 3.75 0 0 0 9.5 7.25V20.5M6.5 10.75h8',
  },
];
