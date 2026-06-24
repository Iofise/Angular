import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ReservationService } from '../../services/reservation';
import { AuthService } from '../../services/auth.service';

// NgZorro
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';

@Component({
  selector: 'app-client',
  standalone: true,
  imports: [
    ReactiveFormsModule, RouterModule,
    NzFormModule, NzInputModule, NzSelectModule,
    NzButtonModule, NzTableModule, NzTagModule,
    NzPopconfirmModule, NzIconModule
  ],
  templateUrl: './client.html',
  styleUrl: './client.scss'
})
export class Client implements OnInit {
  private reservationService = inject(ReservationService);
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);

  currentUserEmail = this.authService.getCurrentUserEmail() || 'Client';
  currentUserName = this.authService.getCurrentUserName() || 'Client';
  firstName = this.currentUserName.split(' ')[0];

  activeTab = signal<'rezervare' | 'cont'>('rezervare');

  bookingForm: FormGroup;
  accountForm!: FormGroup;
  todayDate = new Date().toISOString().split('T')[0];

  selectedCabin = signal<string>('');

  cabinImages: Record<string, string> = {
    'A-Frame Panoramic': 'https://images.unsplash.com/photo-1587061949409-02df41d5e562?q=80&w=800&auto=format&fit=crop',
    'Cabana Tradițională': 'https://images.unsplash.com/photo-1449844908441-8829872d2607?q=80&w=800&auto=format&fit=crop',
    'Tiny House': 'https://images.unsplash.com/photo-1521401830884-6c03c1c87ebb?q=80&w=800&auto=format&fit=crop'
  };

  myReservations = computed(() => {
    const emailLower = this.currentUserEmail.toLowerCase();
    const nameLower = this.currentUserName.toLowerCase();
    return this.reservationService.reservationsSignal().filter(
      res => res.clientName.toLowerCase() === emailLower || res.clientName.toLowerCase() === nameLower
    );
  });

  constructor() {
    this.bookingForm = this.fb.group({
      clientName: [this.currentUserName, [Validators.required]],
      cabinType: ['', [Validators.required]],
      checkIn: ['', [Validators.required]],
      checkOut: ['', [Validators.required]],
      price: [0],
      status: ['În Așteptare']
    });
  }

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      if (params['tab'] === 'cont') this.activeTab.set('cont');
      else this.activeTab.set('rezervare');
    });

    // REZOLVAREA BUG-ULUI DE RENDERING
    // Ascultam schimbarile prin Reactive Forms in loc de ngModelChange
    this.bookingForm.get('cabinType')?.valueChanges.subscribe(value => {
      if (value) {
        this.selectedCabin.set(value);
      }
    });

    const usersDB = this.authService.getUsersDB();
    const myUserData: any = usersDB.find((u: any) => u.email === this.currentUserEmail) || {};

    this.accountForm = this.fb.group({
      firstName: [myUserData.firstName || this.firstName, Validators.required],
      lastName: [myUserData.lastName || '', Validators.required],
      email: [{ value: this.currentUserEmail, disabled: true }],
      password: [myUserData.password || '', Validators.required]
    });
  }

  updateAccount(): void {
    if (this.accountForm.valid) {
      const usersDB = this.authService.getUsersDB();
      const userIndex = usersDB.findIndex((u: any) => u.email === this.currentUserEmail);

      if (userIndex !== -1) {
        usersDB[userIndex].firstName = this.accountForm.value.firstName;
        usersDB[userIndex].lastName = this.accountForm.value.lastName;
        usersDB[userIndex].password = this.accountForm.value.password;

        this.authService.saveUsersDB(usersDB);

        const newFullName = `${this.accountForm.value.firstName} ${this.accountForm.value.lastName}`;
        localStorage.setItem('currentUserName', newFullName);

        this.currentUserName = newFullName;
        this.firstName = this.accountForm.value.firstName;

        this.bookingForm.patchValue({ clientName: newFullName });
        this.message.success('Datele contului au fost actualizate!');
      }
    }
  }

  submitBooking(): void {
    if (this.bookingForm.valid) {
      const { cabinType, checkIn, checkOut } = this.bookingForm.value;
      const start = new Date(checkIn).getTime();
      const end = new Date(checkOut).getTime();
      const nights = Math.ceil((end - start) / (1000 * 3600 * 24));

      if (nights <= 0) {
        this.message.error('Data plecării trebuie să fie după data sosirii!');
        return;
      }

      if (!this.reservationService.checkAvailability(cabinType, checkIn, checkOut)) {
        this.message.error(`Unitatea "${cabinType}" este ocupată în acea perioadă!`);
        return;
      }

      let pricePerNight = 500;
      if (cabinType === 'A-Frame Panoramic') pricePerNight = 1200;
      if (cabinType === 'Cabana Tradițională') pricePerNight = 850;

      const totalPrice = pricePerNight * nights;
      this.reservationService.addReservation({ ...this.bookingForm.value, price: totalPrice });
      this.message.success(`Rezervare aprobată pentru ${nights} nopți! Total: ${totalPrice} lei.`);

      this.bookingForm.reset({ clientName: this.currentUserName, price: 0, status: 'În Așteptare' });
      this.selectedCabin.set('');
    }
  }

  deleteMyReservation(id: number, status: string): void {
    if (status === 'În Așteptare') {
      this.reservationService.deleteReservation(id);
      this.message.success('Rezervarea a fost ștearsă.');
    } else {
      this.message.error('Nu poți șterge o rezervare deja procesată!');
    }
  }

  getStatusColor(status: string): string {
    if (status === 'Confirmat') return 'green';
    if (status === 'Anulat') return 'red';
    return 'orange';
  }

  logout(): void {
    this.authService.logout();
  }
}
