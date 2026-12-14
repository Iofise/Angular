import { Component, computed, inject, signal, afterNextRender, DestroyRef, ChangeDetectionStrategy, PLATFORM_ID } from '@angular/core';
import { DOCUMENT, isPlatformServer } from '@angular/common';
import { Meta } from '@angular/platform-browser';
import { RouterModule, Router } from '@angular/router';

import { AvailabilityCalendarComponent, RangeSelection } from '../../components/availability-calendar.component';
import { CabinCardComponent } from '../../components/cabin-card.component';
import { OdometerComponent } from '../../components/odometer.component';
import { ReservationService } from '../../services/reservation';
import { CabinStoryComponent } from '../../components/cabin-story.component';
import { CABIN_TYPE, DEPOSIT_RATE, SITE_PHOTOS } from '../../data/cabins';
import { CONTACT, SOCIAL } from '../../data/contact';
import { CARD_PHOTOS } from '../../data/gallery';
import { PaymentService } from '../../services/payment.service';
import { EuroPipe, LeiPipe } from '../../pipes/lei.pipe';
import { I18n, TPipe } from '../../i18n/i18n';
import { LangSwitch } from '../../i18n/lang-switch';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { AuthService } from '../../services/auth.service';

interface AmenityGroup {
  title: string;
  items: string[];
  /** Fotografia grupului, într-un cadru în picioare (4:5): lângă listă pe ecran lat, deasupra ei pe telefon */
  image: string;
  /** O a doua fotografie, sub prima: dormitorul sus, baia jos; `pos` e punctul ei de tăiere */
  pair?: { src: string; pos: string };
  /** Conturul iconului (viewBox 24), desenat cu linie, ca restul pictogramelor din pagină */
  icon: string;
}

/** Pictograme cu linie, câte un singur `d`, pentru grupurile de dotări și pentru regulile de cazare */
const ICON = {
  living: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3 M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z M6 18v2 M18 18v2',
  bed: 'M3 19V6 M3 15h18v4 M21 19v-5a3 3 0 0 0-3-3h-7v4 M6.2 10.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0',
  tree: 'M12 3l5.5 8h-3.5l4.5 6.5h-13l4.5-6.5h-3.5z M12 17.5V21',
  key: 'M8 11a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M11 12.2L20 4 M16.5 7.5l3 3',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z',
  checkIn: 'M14 4h5v16h-5 M4 12h10 M10 8l4 4-4 4',
  checkOut: 'M10 4H5v16h5 M20 12H10 M16 8l4 4-4 4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  paw: 'M12 20c-3 0-5-1.6-5-3.6 0-2 2.2-3.4 5-3.4s5 1.4 5 3.4c0 2-2 3.6-5 3.6z M5.5 10a1.3 1.8 0 1 0 2.6 0a1.3 1.8 0 1 0-2.6 0 M9.8 6.5a1.3 1.8 0 1 0 2.6 0a1.3 1.8 0 1 0-2.6 0 M13.8 6.5a1.3 1.8 0 1 0 2.6 0a1.3 1.8 0 1 0-2.6 0 M17.4 10a1.3 1.8 0 1 0 2.6 0a1.3 1.8 0 1 0-2.6 0',
  smoke: 'M3 16h13v3H3z M19 16v3 M22 16v3 M17 4c0 2 2 2.5 2 5',
  undo: 'M3 12a9 9 0 1 0 3-6.7 M3 4v5h5',
};


@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [
    TPipe,
    LangSwitch,
    RouterModule,
    CabinCardComponent,
    OdometerComponent,
    AvailabilityCalendarComponent,
    CabinStoryComponent,
    NzButtonModule,
    NzDropDownModule,
    NzIconModule,
    NzMenuModule,
    LeiPipe,
    EuroPipe
  ],
  templateUrl: './landing.html',
  styleUrls: ['./landing.scss', './landing.motion.scss', './landing.motifs.scss', './landing.entrance.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Landing {
  router = inject(Router);
  authService = inject(AuthService);
  i18n = inject(I18n);

  activeAmenity = signal(0);

  /** Bara de sus dispare când derulezi în jos și revine când derulezi în sus. */
  navHidden = signal(false);
  /** Cât timp meniul de pe telefon e deschis, bara rămâne la locul ei. */
  menuOpen = signal(false);

  private destroyRef = inject(DestroyRef);
  private doc = inject(DOCUMENT);
  private meta = inject(Meta);
  private isServer = isPlatformServer(inject(PLATFORM_ID));

  constructor() {
    this.addSearchTags();

    // Ascultătorul se montează doar în browser (aplicația se randează și pe server)
    afterNextRender(() => {
      // Răspunsul despre plată depinde de plata cu cardul: pornită sau nu pe server
      void this.payments.loadMode();
      let lastY = window.scrollY;

      const onScroll = () => {
        const y = window.scrollY;
        // Sub 8px e zgomot (inerție, rubber-band pe iOS), nu o intenție
        if (Math.abs(y - lastY) < 8) return;
        this.navHidden.set(y > lastY && y > 120 && !this.menuOpen());
        lastY = y;
      };

      window.addEventListener('scroll', onScroll, { passive: true });
      this.destroyRef.onDestroy(() => window.removeEventListener('scroll', onScroll));
    });
  }

  /**
   * Adresa canonică și datele structurate pentru Google. Pagina se prerandează, deci etichetele ajung în HTML-ul servit;
   * pe client există deja acolo. `__APP_URL__` îl înlocuiește server.ts cu adresa din APP_URL.
   */
  private addSearchTags(): void {
    if (!this.isServer) return;
    const url = '__APP_URL__/landing';

    const canonical = this.doc.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = url;
    this.doc.head.appendChild(canonical);
    this.meta.updateTag({ property: 'og:url', content: url });

    const data = this.doc.createElement('script');
    data.type = 'application/ld+json';
    data.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'LodgingBusiness',
      name: 'Hai la Munte',
      description: 'Trei cabane la marginea pădurii, în Bran. Rezervă direct, vezi zilele libere în calendar.',
      url,
      image: '__APP_URL__/images/og.jpg',
      address: { '@type': 'PostalAddress', streetAddress: CONTACT.street, addressLocality: 'Bran', addressRegion: 'Brașov', addressCountry: 'RO' },
      telephone: CONTACT.phoneHref.replace('tel:', ''),
      email: CONTACT.email,
      sameAs: SOCIAL.map(s => s.url),
      priceRange: `${CABIN_TYPE.price} lei pe noapte`,
    });
    this.doc.head.appendChild(data);
  }

  /** Evantaiul din „De ce arată locul așa”: afară, înăuntru, seara */
  readonly aboutPhotos: { src: string; caption: string; pos?: string }[] = [
    { src: SITE_PHOTOS.about[0], caption: 'Cabana, văzută dinspre potecă' },
    // Poza e culcată, cadrul în picioare: centrul cadrului stă pe scaunul suspendat și canapea, nu pe mijlocul geometric
    { src: SITE_PHOTOS.about[1], caption: 'Zona de zi, deschisă spre balcon', pos: '30% 50%' },
    { src: SITE_PHOTOS.about[2], caption: 'Cabana, luminată seara', pos: '30% 50%' },
  ];
  /**
   * Câte un capitol pentru fiecare fotografie din evantai: cu scena fixată se schimbă odată cu poza din față, altfel stau unul sub altul.
   * Scrise doar din ce se vede în fotografii sau e în anunț; proprietarul le confirmă sau le corectează.
   */
  readonly aboutChapters = [
    {
      title: 'Afară, la poteca din grădină',
      text: 'Acoperișul din șindrilă neagră coboară până aproape de poteca pavată, iar fațada e îmbrăcată tot în șindrilă de lemn. În grădină, treptele sunt din lemn vechi, așezat între pietre mari, iar potecile au lumini care se aprind seara.',
      note: 'Materialele sunt puține și alese pe termen lung.',
    },
    {
      title: 'Înăuntru, lemnul la vedere',
      text: 'Scândurile acoperișului, grinzile și scara spre dormitor rămân la vedere. Colțul de zi are o canapea extensibilă, un scaun suspendat și masa lângă peretele de sticlă, care se deschide spre balcon.',
      note: 'Ideea a fost ca bariera dintre interiorul cald și pădurea de afară să fie cât mai subțire.',
    },
    {
      title: 'Seara, lumina de pe fațadă',
      text: 'O linie de lumină de pe marginea fațadei desenează cabana pe cer, iar prin sticlă se vede lumina dinăuntru. Din pat, geamul triunghiular arată pădurea, iar lămpile de perete de lângă pat dau o lumină caldă.',
      note: 'Interiorul nu concurează cu peisajul, ci îl lasă să intre.',
    },
  ];
  /** Pozele importante din fiecare încăpere; toate sunt în /galerie. */
  readonly cardPhotos = CARD_PHOTOS;
  readonly contact = CONTACT;
  readonly social = SOCIAL;

  /** Linkul „Sari la conținut": cu <base href="/"> un #fragment ar încărca altă adresă, așa că mutăm focusul direct. */
  skipToContent(event: Event): void {
    event.preventDefault();
    const main = this.doc.getElementById('continut');
    main?.focus();
    main?.scrollIntoView();
  }

  /** Cele trei cabane sunt la fel, așa că pagina arată un singur card. */
  readonly cabin = CABIN_TYPE;

  /** Ce se vede în fotografii sau e scris în anunț; restul (șemineu, ciubăr, Starlink…) așteaptă confirmarea proprietarului */
  amenityGroups: AmenityGroup[] = [
    {
      title: 'Zona de zi și bucătăria',
      icon: ICON.living,
      image: SITE_PHOTOS.amenities.living,
      items: [
        'Bucătărie complet utilată',
        'Espressor, prăjitor, microunde',
        'Masă de luat masa, lângă peretele de sticlă',
        'Canapea extensibilă pentru oaspeții în plus',
        'Scaun suspendat din macrame',
        'Televizor pe perete',
        'Șemineu cu lemne la discreție'
      ]
    },
    {
      title: 'Dormitorul și baia',
      icon: ICON.bed,
      // Patul cu lampa și geamul triunghiular, iar dedesubt chiuvetele și toaleta (geamul singur nu arăta nimic din ce spune lista)
      image: SITE_PHOTOS.amenities.bedroom,
      pair: { src: SITE_PHOTOS.amenities.bath, pos: '50% 58%' },
      items: [
        'Pat queen sub acoperiș',
        'Geam triunghiular spre pădure, lângă pat',
        'Lămpi de perete lângă pat',
        'Scară de lemn până în dormitor',
        'Baie cu toaletă, chiuvetă și calorifer pentru prosoape',
        'Lenjerie și prosoape incluse'
      ]
    },
    {
      title: 'Exterior',
      icon: ICON.tree,
      image: SITE_PHOTOS.amenities.outside,
      items: [
        'Balcon cu canapea și măsuță, spre pădure',
        'Grătar și masă afară',
        'Ciubăr încălzit (contra cost)',
        'Grădină cu poteci pavate',
        'Lumini pe poteci, seara',
        'Parcare gratuită'
      ]
    },
    {
      title: 'Confort',
      icon: ICON.key,
      image: SITE_PHOTOS.amenities.comfort,
      items: [
        'Internet Starlink',
        'Self check-in cu cod propriu',
        'Curățenia, inclusă în preț',
        'Încălzire în pardoseală',
        'Stație de încărcare electrică'
      ]
    },
    {
      title: 'Prin apropiere',
      icon: ICON.pin,
      image: SITE_PHOTOS.amenities.nearby,
      items: [
        'Pârtia Bran-Zănoaga, aproape de cabane',
        'Castelul Bran – 3 km',
        'Drum asfaltat până aproape de poartă',
        'Cetatea Râșnov – 15 km',
        'Magazin și restaurant – 2 km'
      ]
    }
  ];

  /** Regulile casei, într-un rând, sub dotări */
  readonly rules = [
    { label: 'Check-in', value: 'de la 13:00', icon: ICON.checkIn },
    { label: 'Check-out', value: 'până la 11:00', icon: ICON.checkOut },
    { label: 'Sejur minim', value: '2 nopți', icon: ICON.moon },
    { label: 'Animale', value: 'acceptate, fără taxă', icon: ICON.paw },
    { label: 'Fumat', value: 'doar în exterior', icon: ICON.smoke },
    { label: 'Anulare', value: 'gratuită până la confirmare', icon: ICON.undo },
  ];

  setAmenity(index: number): void {
    this.activeAmenity.set(index);
  }

  /** Cea mai lungă listă de dotări: fiecare grup deschis ocupă cât ea, ca rândurile să nu sară sub cursor. */
  readonly longestAmenityList = Math.max(...this.amenityGroups.map(g => g.items.length));
  private amenityHover?: ReturnType<typeof setTimeout>;

  /** Cursorul care trece în grabă peste rânduri nu le deschide: abia când se oprește. */
  hoverAmenity(index: number): void {
    clearTimeout(this.amenityHover);
    this.amenityHover = setTimeout(() => this.setAmenity(index), 90);
  }

  leaveAmenity(): void {
    clearTimeout(this.amenityHover);
  }

  private reservations = inject(ReservationService);
  /** Perioada aleasă în calendarul de sub card, cu prețul; contul se cere abia la final. */
  readonly stay = signal<RangeSelection | null>(null);

  private payments = inject(PaymentService);
  readonly depositPercent = Math.round(DEPOSIT_RATE * 100);

  /**
   * Doar ce face site-ul sau scrie deja pe pagină; {0} e procentul avansului.
   * Fiecare răspuns e o listă de paragrafe scurte. Orele și regulile din rândul de sub dotări nu se repetă aici.
   */
  readonly faq = computed(() => {
    const payOnline = (this.payments.mode() ?? 'off') !== 'off';
    return [
      {
        q: 'Pot rezerva fără cont?',
        a: [
          'Da. Alegi perioada în calendar, apoi lași numele și datele de contact. Nu trebuie să-ți faci cont și nu ai de ales nicio parolă.',
          payOnline
            ? 'Rezervarea are pagina ei, la un link privat pe care îl primești și pe email: de acolo plătești avansul sau anulezi cererea. Un cont îți trebuie doar dacă vrei să-ți vezi rezervările într-un singur loc.'
            : 'Rezervarea are pagina ei, la un link privat pe care îl primești și pe email: de acolo vezi cererea sau o anulezi. Un cont îți trebuie doar dacă vrei să-ți vezi rezervările într-un singur loc.',
        ],
      },
      {
        q: 'De ce nu pot alege anumite zile?',
        a: [
          'Zilele trecute și nopțile ocupate nu se pot alege. Ziua plecării se poate alege și când în ea începe alt sejur, pentru că noaptea ei nu mai e a ta. Cele trei cabane sunt la fel, așa că o noapte e liberă cât timp cel puțin una dintre ele e liberă.',
          'Sejurul se petrece însă într-o singură cabană, de la început până la sfârșit. Dacă nicio cabană nu e liberă pe toată perioada, calendarul îți spune și alegi alte nopți.',
        ],
      },
      {
        q: 'Cum plătesc?',
        a: payOnline
          ? [
              'La final alegi: un avans de {0}% cu cardul, toată suma online sau plata la sosire.',
              'Cardul se plătește pe pagina securizată a procesatorului de plăți, iar noi nu vedem datele cardului. Totalul îl vezi în calendar, înainte să lași vreun nume, și nu se schimbă după aceea.',
            ]
          : [
              'Plătești la sosire. Nu ți se cere niciun card ca să trimiți cererea.',
              'Totalul îl vezi în calendar, înainte să lași vreun nume, și nu se schimbă după aceea.',
            ],
      },
      {
        q: 'Când e confirmată rezervarea?',
        a: [
          'Cererea rămâne „În așteptare” până o confirmăm noi. Cât timp e în așteptare o poți anula gratuit, din pagina ei sau din cont.',
          'O cerere făcută fără cont, fără avans plătit și neconfirmată, își ține zilele o oră și apoi expiră, iar zilele se eliberează din nou. După confirmare, anularea nu se mai face de acolo: ne scrii sau ne suni.',
        ],
      },
      {
        q: 'Putem veni mai mulți?',
        a: [
          'Da. Fiecare cabană primește până la 4 persoane.',
          'Pentru un grup mai mare se pot rezerva toate trei cabanele pe aceleași nopți, câte o cerere pentru fiecare.',
        ],
      },
      {
        q: 'Cum intru în cabană?',
        a: [
          'Primești codul de acces cu o zi înainte și intri singur, din ora de check-in. Nu există recepție, așa că nu aștepți pe nimeni.',
        ],
      },
    ];
  });

  /** „Rezervă” duce întâi la calendar: oaspetele vede zilele libere și prețul înainte de cont. */
  goToDates(): void {
    this.doc.getElementById('perioada')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /** Perioada rămâne în browser prin autentificare sau înregistrare; pagina clientului o preia. */
  continueBooking(): void {
    const s = this.stay();
    if (!s) return;
    this.reservations.rememberStay(s);
    // Fără cont se rezervă direct; cu cont, rezervarea apare în cont
    void this.router.navigate([this.authService.getCurrentUserEmail() ? '/client' : '/rezervare']);
  }

  /**
   * Derulează astfel încât TITLUL secțiunii să ajungă sub navbar, nu marginea ei.
   */
  navigateTo(sectionId: string): void {
    if (sectionId === 'acasa') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const section = document.getElementById(sectionId);
    if (!section) return;

    const target = (section.querySelector('.section-head') as HTMLElement) ?? section;
    const navbar = document.querySelector('.navbar') as HTMLElement | null;
    const navHeight = navbar?.offsetHeight ?? 64;

    const top = target.getBoundingClientRect().top + window.scrollY - navHeight - 28;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }
}
