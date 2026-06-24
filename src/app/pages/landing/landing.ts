import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterModule, Router } from '@angular/router';

// NgZorro
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMenuModule } from 'ng-zorro-antd/menu';

// Am corectat litera 'D' in 'd' mic: NzDropdownDirective
import { NzDropdownDirective, NzDropdownMenuComponent } from 'ng-zorro-antd/dropdown';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [
    RouterModule,
    NzButtonModule,
    NzCardModule,
    NzIconModule,
    NzMenuModule,
    NzDropdownDirective,     // <-- Actualizat aici
    NzDropdownMenuComponent
  ],
  templateUrl: './landing.html',
  styleUrl: './landing.scss'
})
export class Landing implements OnInit {
  private router = inject(Router);

  isLoggedIn = signal(false);
  userRole = signal('');

  cabins = [
    {
      title: 'A-Frame Panoramic',
      price: '1200',
      image: 'https://images.unsplash.com/photo-1587061949409-02df41d5e562?q=80&w=800&auto=format&fit=crop'
    },
    {
      title: 'Cabana Tradițională',
      price: '850',
      image: 'https://images.unsplash.com/photo-1449844908441-8829872d2607?q=80&w=800&auto=format&fit=crop'
    },
    {
      title: 'Tiny House',
      price: '500',
      image: 'https://images.unsplash.com/photo-1521401830884-6c03c1c87ebb?q=80&w=800&auto=format&fit=crop'
    }
  ];

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      const role = localStorage.getItem('userRole');

      if (token && role) {
        this.isLoggedIn.set(true);
        this.userRole.set(role);
      }
    }
  }

  async goToDashboard(tabName: string = 'rezervare'): Promise<void> {
    if (this.userRole() === 'admin') {
      await this.router.navigate(['/admin'], { queryParams: { tab: tabName } });
    } else {
      await this.router.navigate(['/client'], { queryParams: { tab: tabName } });
    }
  }
}
