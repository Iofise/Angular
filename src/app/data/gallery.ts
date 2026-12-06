/**
 * Galeria completă, pe încăperi, ca turul foto de pe platformele de cazare. Fotografiile vin din anunțul public
 * (cu acordul proprietarului); `NN.webp` are maximum 1600px pentru fereastra pe tot ecranul, `NN-sm.webp` 720px
 * pentru grilă. Legendele spun doar ce se vede în poză.
 */
export interface GalleryPhoto {
  src: string;
  thumb: string;
  label: string;
}

export interface GalleryGroup {
  title: string;
  photos: GalleryPhoto[];
}

const photo = (n: string, label: string): GalleryPhoto =>
  ({ src: `/images/gallery/${n}.webp`, thumb: `/images/gallery/${n}-sm.webp`, label });

export const GALLERY: GalleryGroup[] = [
  {
    title: 'Exteriorul',
    photos: [
      photo('01', 'Cabana, văzută din grădină'),
      photo('02', 'Cabana și poteca pavată'),
      photo('03', 'Intrarea, seara'),
      photo('04', 'Cabana seara, cu lumina aprinsă'),
      photo('05', 'Grădina luminată, seara'),
      photo('06', 'Fațada de sticlă, seara'),
      photo('07', 'Balconul, lângă peretele de sticlă'),
      photo('08', 'Balconul, spre pădure'),
    ],
  },
  {
    title: 'Zona de zi și bucătăria',
    photos: [
      photo('09', 'Zona de zi, cu peretele de sticlă în capăt'),
      photo('10', 'Canapeaua și scaunul suspendat'),
      photo('11', 'Peretele de sticlă, spre pădure'),
      photo('12', 'Masa din zona de zi'),
      photo('13', 'Bucătăria, cu chiuvetă și plită'),
      photo('14', 'Colțul de bucătărie, cu rafturi'),
      photo('15', 'Masa, bucătăria și scara roșie spre dormitor'),
      photo('16', 'Interiorul, de la intrare spre sticlă'),
    ],
  },
  {
    title: 'Dormitorul și baia',
    photos: [
      photo('19', 'Patul, cu geamul triunghiular în spate'),
      photo('17', 'Patul de sub acoperiș'),
      photo('18', 'Dormitorul, cu balustrada roșie'),
      photo('21', 'Vârful peretelui de sticlă'),
      photo('22', 'Baia, cu chiuvetă și toaletă'),
    ],
  },
  {
    title: 'Grădina și împrejurimile',
    photos: [
      photo('24', 'Masa de afară, pe dalele din grădină'),
      photo('23', 'Masa de afară, lângă cabană'),
      photo('25', 'Grădina dintre cabane, în lumina de seară'),
      photo('26', 'Trepte din lemn vechi, între pietre'),
      photo('27', 'Priveliștea din apropiere'),
    ],
  },
];
