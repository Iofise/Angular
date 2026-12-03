import { Component, computed, inject, signal, OnInit, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { ReservationService, Reservation } from '../../services/reservation';
import { AuthService } from '../../services/auth.service';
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
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);

  // Garda a încărcat deja contul de la server
  currentUserEmail = this.authService.getCurrentUserEmail();
  currentUserName = this.authService.getCurrentUserName() || 'Administrator Platformă';
  firstName = this.authService.user()?.firstName ?? 'Administrator';

  /** Unitățile vin din sursa unică — și pentru select, și pentru prețuri. */
  readonly cabins = CABINS;

  profileImageUrl = signal<string | null>(null);
  activeTab = signal<'gestiune' | 'calendar' | 'cont'>('gestiune');
  searchText = signal('');

  reservationForm: FormGroup;
  accountForm!: FormGroup;

  allReservations = this.reservationService.reservationsSignal;
  listState = this.reservationService.listState;
  listError = this.reservationService.listError;
  isCustomModalVisible = signal(false);
  isSaving = signal(false);
  isSavingAccount = signal(false);
  editingId: string | null = null;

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
      phone: ['', Validators.maxLength(30)],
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

    const user = this.authService.user();

    if (isBrowser) {
      this.loadReservations();
      const savedAvatar = localStorage.getItem(`avatar_${this.currentUserEmail}`);
      if (savedAvatar) this.profileImageUrl.set(savedAvatar);
    }

    this.accountForm = this.fb.group({
      firstName: [user?.firstName ?? '', Validators.required],
      lastName: [user?.lastName ?? '', Validators.required],
      email: [{ value: this.currentUserEmail, disabled: true }],
      password: ['', strongPassword()]
    });
  }

  loadReservations(): void {
    void this.reservationService.loadAll();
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
      phone: '',
      cabinType: range.cabin,
      checkIn: range.checkIn,
      checkOut: range.checkOut,
      guests: Math.min(2, range.maxGuests),
      price: range.total,
      status: 'Confirmat'
    });
    this.isCustomModalVisible.set(true);
  }

  async updateAccount(): Promise<void> {
    if (!this.accountForm.valid || this.isSavingAccount()) return;

    const { firstName, lastName, password } = this.accountForm.value;
    this.isSavingAccount.set(true);
    // Parola se schimbă doar dacă a fost completată; o verifică și o salvează serverul (hash)
    const result = await this.authService.updateAccount({ firstName, lastName, password: (password || '').trim() });
    this.isSavingAccount.set(false);

    if (!result.success) {
      this.message.error(result.message);
      return;
    }

    this.currentUserName = this.authService.getCurrentUserName();
    this.firstName = this.authService.user()?.firstName ?? firstName;
    this.accountForm.patchValue({ password: '' });
    this.message.success(result.message);
  }

  openCustomModal(res?: Reservation): void {
    this.editingId = res ? res.id : null;
    if (res) {
      this.reservationForm.patchValue(res);
    } else {
      this.reservationForm.reset({ phone: '', guests: 2, price: 0, status: 'În Așteptare' });
    }
    this.isCustomModalVisible.set(true);
  }

  closeCustomModal(): void {
    this.isCustomModalVisible.set(false);
  }

  async saveCustomReservation(): Promise<void> {
    if (!this.reservationForm.valid || this.isSaving()) return;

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

    // Serverul reface toate verificările de mai sus și refuză suprapunerile
    this.isSaving.set(true);
    const result = await this.reservationService.saveAsAdmin(this.reservationForm.value, this.editingId);
    this.isSaving.set(false);

    if (!result.success) {
      this.message.error(result.message);
      return;
    }

    this.isCustomModalVisible.set(false);
    this.message.success('Rezervarea a fost salvată.');
  }

  async delete(id: string): Promise<void> {
    const result = await this.reservationService.deleteAsAdmin(id);
    if (result.success) this.message.warning('Rezervarea a fost ștearsă.');
    else this.message.error(result.message);
  }

  logout(): void {
    void this.authService.logout();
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
