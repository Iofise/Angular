import { Component, inject, signal, afterNextRender, DestroyRef, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule, Router } from '@angular/router';

import { CabinCardComponent } from '../../components/cabin-card.component';
import { CABINS, MIN_PRICE, SITE_PHOTOS } from '../../data/cabins';
import { LeiPipe } from '../../pipes/lei.pipe';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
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
    RouterModule,
    CabinCardComponent,
    NzButtonModule,
    NzDropdownModule,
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

  activeAmenity = signal(0);

  /** Bara de sus dispare când derulezi în jos și revine când derulezi în sus. */
  navHidden = signal(false);
  /** Cât timp meniul de pe telefon e deschis, bara rămâne la locul ei. */
  menuOpen = signal(false);

  private destroyRef = inject(DestroyRef);

  constructor() {
    // Ascultătorul se montează doar în browser (aplicația se randează și pe server)
    afterNextRender(() => {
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

  aboutImage = SITE_PHOTOS.architecture;

  /** Unitățile vin din sursa unică. */
  cabins = CABINS;

  readonly minPrice = MIN_PRICE;

  amenityGroups: AmenityGroup[] = [
    {
      title: 'Interior',
      image: SITE_PHOTOS.fireplace,
      items: [
        'Bucătărie complet utilată',
        'Espressor, prăjitor, microunde',
        'Șemineu cu lemne la discreție',
        'Lenjerie și prosoape incluse'
      ]
    },
    {
      title: 'Exterior',
      image: SITE_PHOTOS.hotTub,
      items: [
        'Ciubăr încălzit (contra cost)',
        'Grătar și masă afară',
        'Curte proprie de 3.000 m²',
        'Parcare privată la ușă'
      ]
    },
    {
      title: 'Confort',
      image: SITE_PHOTOS.comfort,
      items: [
        'Internet Starlink',
        'Self check-in cu cod propriu',
        'Încălzire în pardoseală',
        'Stație de încărcare electrică'
      ]
    },
    {
      title: 'Prin apropiere',
      image: SITE_PHOTOS.trail,
      items: [
        'Castelul Bran – 3 km',
        'Cetatea Râșnov – 15 km',
        'Pârtia Zănoaga – 9 km',
        'Magazin și restaurant – 2 km'
      ]
    }
  ];

  setAmenity(index: number): void {
    this.activeAmenity.set(index);
  }

  onLogout(): void {
    this.authService.logout();
    this.router.navigate(['/landing']);
  }

  handleCardClick(cabinName: string): void {
    this.router.navigate(['/client'], { queryParams: { selectedCabin: cabinName } });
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
