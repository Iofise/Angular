import { Component, computed, inject, signal, afterNextRender, DestroyRef, ChangeDetectionStrategy, PLATFORM_ID } from '@angular/core';
import { DOCUMENT, isPlatformServer } from '@angular/common';
import { Meta } from '@angular/platform-browser';
import { RouterModule, Router } from '@angular/router';

import { AvailabilityCalendarComponent, RangeSelection } from '../../components/availability-calendar.component';
import { CabinCardComponent } from '../../components/cabin-card.component';
import { ReservationService } from '../../services/reservation';
import { CabinStoryComponent } from '../../components/cabin-story.component';
import { CABIN_TYPE, DEPOSIT_RATE, SITE_PHOTOS } from '../../data/cabins';
import { CONTACT, SOCIAL } from '../../data/contact';
import { GALLERY } from '../../data/gallery';
import { PhotoGalleryComponent } from '../../components/photo-gallery.component';
import { PaymentService } from '../../services/payment.service';
import { LeiPipe } from '../../pipes/lei.pipe';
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
  image: string;
}


@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [
    TPipe,
    LangSwitch,
    RouterModule,
    CabinCardComponent,
    PhotoGalleryComponent,
    AvailabilityCalendarComponent,
    CabinStoryComponent,
    NzButtonModule,
    NzDropDownModule,
    NzIconModule,
    NzMenuModule,
    LeiPipe
  ],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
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

  /** În ordinea textului de alături: poteca, grădina, parterul, sticla, seara. Cinci, cât numără și landing.scss */
  readonly aboutPhotos = [
    { src: SITE_PHOTOS.architecture, caption: 'Cabana A-frame, văzută dinspre potecă' },
    { src: '/images/hlm-forest-light-tall.webp', caption: 'Grădina dintre cabane, în lumina de seară' },
    { src: '/images/hlm-living.webp', caption: 'Zona de zi, deschisă spre balcon' },
    { src: '/images/hlm-glass-deck-tall.webp', caption: 'Balconul, lângă peretele de sticlă' },
    { src: '/images/hlm-facade-night-tall.webp', caption: 'Fațada de sticlă, seara' },
  ];
  readonly galleryCount = GALLERY.reduce((n, g) => n + g.photos.length, 0);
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
      image: SITE_PHOTOS.interior,
      items: [
        'Bucătărie complet utilată',
        'Espressor, prăjitor, microunde',
        'Masă de luat masa, lângă peretele de sticlă',
        'Canapea extensibilă pentru al treilea oaspete',
        'Scaun suspendat din macrame',
        'Televizor pe perete',
        'Șemineu cu lemne la discreție'
      ]
    },
    {
      title: 'Dormitorul și baia',
      image: '/images/gallery/19.webp',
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
      image: SITE_PHOTOS.exterior,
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
      image: '/images/hlm-living.webp',
      items: [
        'Internet Starlink',
        'Self check-in cu cod propriu',
        'Încălzire în pardoseală',
        'Stație de încărcare electrică'
      ]
    },
    {
      title: 'Prin apropiere',
      image: SITE_PHOTOS.nearby,
      items: [
        'Pârtia Bran-Zănoaga, aproape de cabane',
        'Castelul Bran – 3 km',
        'Cetatea Râșnov – 15 km',
        'Magazin și restaurant – 2 km'
      ]
    }
  ];

  setAmenity(index: number): void {
    this.activeAmenity.set(index);
  }

  private reservations = inject(ReservationService);
  /** Perioada aleasă în calendarul de sub card, cu prețul; contul se cere abia la final. */
  readonly stay = signal<RangeSelection | null>(null);

  private payments = inject(PaymentService);
  readonly depositPercent = Math.round(DEPOSIT_RATE * 100);

  /** Doar ce face site-ul sau scrie deja pe pagină; {0} e procentul avansului. */
  readonly faq = computed(() => [
    {
      q: 'Am nevoie de cont ca să văd prețul?',
      a: 'Nu. Alegi nopțile în calendarul de mai sus și vezi imediat totalul. Contul îl faci abia la final, ca să trimiți cererea și să o urmărești.',
    },
    {
      q: 'Cum plătesc?',
      a: (this.payments.mode() ?? 'off') === 'off'
        ? 'Plătești la sosire. Nu ți se cere niciun card ca să trimiți cererea.'
        : 'La final alegi: un avans de {0}% cu cardul, toată suma online sau plata la sosire.',
    },
    {
      q: 'Când e confirmată rezervarea?',
      a: 'Cererea apare în contul tău ca „În așteptare” până o confirmăm. Până atunci o poți anula gratuit, din același loc.',
    },
    {
      q: 'Putem veni mai mulți?',
      a: 'Da. Fiecare cabană primește până la 3 persoane, iar pentru aceleași nopți se pot rezerva toate trei, câte o cerere pentru fiecare cabană.',
    },
    {
      q: 'Cum intru în cabană?',
      a: 'Primești codul de acces cu o zi înainte și intri singur. Nu există recepție, așa că nu aștepți pe nimeni.',
    },
  ]);

  /** „Rezervă” duce întâi la calendar: oaspetele vede zilele libere și prețul înainte de cont. */
  goToDates(): void {
    this.doc.getElementById('perioada')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /** Perioada rămâne în browser prin autentificare sau înregistrare; pagina clientului o preia. */
  continueBooking(): void {
    const s = this.stay();
    if (!s) return;
    this.reservations.rememberStay(s);
    void this.router.navigate(['/client']);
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
