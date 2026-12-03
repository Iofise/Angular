import { Component, computed, inject, signal, OnInit, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { ReservationService, Reservation } from '../../services/reservation';
import { AvailabilityCalendarComponent, RangeSelection } from '../../components/availability-calendar.component';
import { CABINS, maxGuestsFor } from '../../data/cabins';
import { LeiPipe } from '../../pipes/lei.pipe';
import { strongPassword } from '../../validators/password';

import { NzTableModule } from 'ng-zorro-antd/table';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzMessageService } from 'ng-zorro-antd/message';

const isBrowser = typeof window !== 'undefined';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule, RouterModule,
    AvailabilityCalendarComponent, LeiPipe,
    NzTableModule, NzButtonModule, NzInputModule,
    NzIconModule, NzPopconfirmModule, NzTagModule,
    NzFormModule, NzSelectModule, NzInputNumberModule
  ],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Admin implements OnInit {
  private reservationService = inject(ReservationService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);

  currentUserEmail = isBrowser ? (localStorage.getItem('currentUserEmail') || 'admin@booking.ro') : 'admin@booking.ro';
  currentUserName = isBrowser ? (localStorage.getItem('currentUserName') || 'Administrator Platformă') : 'Administrator Platformă';
  firstName = this.currentUserName.split(' ')[0];

  /** Unitățile vin din sursa unică — și pentru select, și pentru prețuri. */
  readonly cabins = CABINS;

  profileImageUrl = signal<string | null>(null);
  activeTab = signal<'gestiune' | 'calendar' | 'cont'>('gestiune');
  searchText = signal('');

  reservationForm: FormGroup;
  accountForm!: FormGroup;

  allReservations = this.reservationService.reservationsSignal;
  isCustomModalVisible = signal(false);
  editingId: number | null = null;

  readonly statusColors: Record<string, string> = {
    'Confirmat': 'green',
    'Anulat': 'red',
    'În Așteptare': 'orange'
  };

  readonly paymentColors: Record<string, string> = {
    'Achitat integral': 'green',
    'Avans achitat': 'gold',
    'Neachitat': 'default'
  };

  filteredReservations = computed(() => {
    const search = this.searchText().toLowerCase();
    return this.allReservations().filter(res =>
      res.clientName.toLowerCase().includes(search) || res.cabinType.toLowerCase().includes(search)
    );
  });

  /** Cifre rapide pentru capul paginii. */
  stats = computed(() => {
    const list = this.allReservations().filter(r => r.status !== 'Anulat');
    const incasat = list.reduce((sum, r) => sum + (r.amountPaid ?? 0), 0);
    const deIncasat = list.reduce((sum, r) => sum + Math.max(0, r.price - (r.amountPaid ?? 0)), 0);
    return { active: list.length, incasat, deIncasat };
  });

  sortByName = (a: Reservation, b: Reservation) => a.clientName.localeCompare(b.clientName);
  sortByType = (a: Reservation, b: Reservation) => a.cabinType.localeCompare(b.cabinType);
  sortByPrice = (a: Reservation, b: Reservation) => a.price - b.price;

  constructor() {
    this.reservationForm = this.fb.group({
      clientName: ['', Validators.required],
      cabinType: ['', Validators.required],
      checkIn: ['', Validators.required],
      checkOut: ['', Validators.required],
      guests: [2, [Validators.required, Validators.min(1)]],
      price: [0, Validators.required],
      status: ['În Așteptare', Validators.required]
    });
  }

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      const tab = params['tab'];
      this.activeTab.set(tab === 'cont' ? 'cont' : tab === 'calendar' ? 'calendar' : 'gestiune');
    });

    const nameParts = this.currentUserName.split(' ');
    const fName = nameParts[0];
    const lName = nameParts.slice(1).join(' ') || 'Sistem';

    if (isBrowser) {
      const savedAvatar = localStorage.getItem(`avatar_${this.currentUserEmail}`);
      if (savedAvatar) this.profileImageUrl.set(savedAvatar);
    }

    this.accountForm = this.fb.group({
      firstName: [fName, Validators.required],
      lastName: [lName, Validators.required],
      email: [{ value: this.currentUserEmail, disabled: true }],
      password: ['', strongPassword()]
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isCustomModalVisible()) this.closeCustomModal();
  }

  /** Capacitatea maximă a unității alese în formular. */
  get maxGuests(): number {
    return maxGuestsFor(this.reservationForm.value.cabinType);
  }

  /** Selecția din calendarul de admin deschide direct formularul, precompletat. */
  onCalendarRange(range: RangeSelection | null): void {
    if (!range) return;

    this.editingId = null;
    this.reservationForm.reset({
      clientName: '',
      cabinType: range.cabin,
      checkIn: range.checkIn,
      checkOut: range.checkOut,
      guests: Math.min(2, range.maxGuests),
      price: range.total,
      status: 'Confirmat'
    });
    this.isCustomModalVisible.set(true);
  }

  updateAccount(): void {
    if (!this.accountForm.valid) return;

    const newFullName = `${this.accountForm.value.firstName} ${this.accountForm.value.lastName}`;
    if (isBrowser) {
      localStorage.setItem('currentUserName', newFullName);
      const newPassword = (this.accountForm.value.password || '').trim();
      if (newPassword) localStorage.setItem('adminPassword', newPassword);
    }

    this.currentUserName = newFullName;
    this.firstName = this.accountForm.value.firstName;
    this.accountForm.patchValue({ password: '' });

    this.message.success('Datele contului au fost actualizate.');
  }

  openCustomModal(res?: Reservation): void {
    this.editingId = res ? res.id : null;
    if (res) {
      this.reservationForm.patchValue(res);
    } else {
      this.reservationForm.reset({ guests: 2, price: 0, status: 'În Așteptare' });
    }
    this.isCustomModalVisible.set(true);
  }

  closeCustomModal(): void {
    this.isCustomModalVisible.set(false);
  }

  saveCustomReservation(): void {
    if (!this.reservationForm.valid) return;

    const { cabinType, checkIn, checkOut, guests } = this.reservationForm.value;

    if (checkOut <= checkIn) {
      this.message.error('Data plecării trebuie să fie după data sosirii.');
      return;
    }

    const max = maxGuestsFor(cabinType);
    if (guests > max) {
      this.message.error(`${cabinType} primește maximum ${max} oaspeți.`);
      return;
    }

    // Verificarea care lipsea: adminul putea crea rezervări suprapuse
    const conflict = this.reservationService.findConflict(cabinType, checkIn, checkOut, this.editingId);
    if (conflict) {
      this.message.error(
        `Suprapunere cu rezervarea lui ${conflict.clientName} (${conflict.checkIn} → ${conflict.checkOut}).`
      );
      return;
    }

    if (this.editingId) {
      this.reservationService.updateReservation({ ...this.reservationForm.value, id: this.editingId });
    } else {
      this.reservationService.addReservation(this.reservationForm.value);
    }

    this.isCustomModalVisible.set(false);
    this.message.success('Rezervarea a fost salvată.');
  }

  delete(id: number): void {
    this.reservationService.deleteReservation(id);
    this.message.warning('Rezervarea a fost ștearsă.');
  }

  logout(): void {
    if (isBrowser) {
      localStorage.removeItem('token');
      localStorage.removeItem('currentUser');
      localStorage.removeItem('currentUserName');
      localStorage.removeItem('userRole');
      sessionStorage.removeItem('token');
    }
    this.router.navigate(['/landing']);
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !isBrowser) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 150;
        canvas.height = 150;
        ctx?.drawImage(img, 0, 0, 150, 150);

        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);
        this.profileImageUrl.set(compressedBase64);
        localStorage.setItem(`avatar_${this.currentUserEmail}`, compressedBase64);
        this.message.success('Poza de profil a fost actualizată.');
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  }
}
