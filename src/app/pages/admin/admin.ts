import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { ReservationService, Reservation } from '../../services/reservation';

// NgZorro FARA NzModalModule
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

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule, RouterModule,
    NzTableModule, NzButtonModule, NzInputModule,
    NzIconModule, NzPopconfirmModule, NzTagModule,
    NzFormModule, NzSelectModule, NzInputNumberModule
  ],
  templateUrl: './admin.html',
  styleUrl: './admin.scss'
})
export class Admin implements OnInit {
  private reservationService = inject(ReservationService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);

  currentUserEmail = typeof window !== 'undefined' ? (localStorage.getItem('currentUser') || 'Admin') : 'Admin';
  currentUserName = typeof window !== 'undefined' ? (localStorage.getItem('currentUserName') || 'Administrator Platformă') : 'Administrator Platformă';
  firstName = this.currentUserName.split(' ')[0];

  activeTab = signal<'gestiune' | 'cont'>('gestiune');

  reservationForm: FormGroup;
  accountForm!: FormGroup;

  allReservations = this.reservationService.reservationsSignal;
  searchText = signal('');

  // Inlocuim Modalul cu semnale simple
  isCustomModalVisible = signal(false);
  editingId: number | null = null;

  filteredReservations = computed(() => {
    const search = this.searchText().toLowerCase();
    return this.allReservations().filter(res =>
      res.clientName.toLowerCase().includes(search) || res.cabinType.toLowerCase().includes(search)
    );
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
      price: [0, Validators.required],
      status: ['În Așteptare', Validators.required]
    });
  }

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      if (params['tab'] === 'cont') this.activeTab.set('cont');
      else this.activeTab.set('gestiune');
    });

    const nameParts = this.currentUserName.split(' ');
    const fName = nameParts[0];
    const lName = nameParts.slice(1).join(' ') || 'Sistem';
    const savedPassword = typeof window !== 'undefined' ? (localStorage.getItem('adminPassword') || 'cityslicka') : 'cityslicka';

    this.accountForm = this.fb.group({
      firstName: [fName, Validators.required],
      lastName: [lName, Validators.required],
      email: [{ value: this.currentUserEmail, disabled: true }],
      password: [savedPassword, Validators.required]
    });
  }

  updateAccount(): void {
    if (this.accountForm.valid) {
      const newFullName = `${this.accountForm.value.firstName} ${this.accountForm.value.lastName}`;
      localStorage.setItem('currentUserName', newFullName);
      localStorage.setItem('adminPassword', this.accountForm.value.password);
      this.currentUserName = newFullName;
      this.firstName = this.accountForm.value.firstName;
      this.message.success('Datele contului de administrator au fost actualizate cu succes!');
    }
  }

  // Functiile pentru noul nostru Modal Custom
  openCustomModal(res?: Reservation): void {
    this.editingId = res ? res.id : null;
    res ? this.reservationForm.patchValue(res) : this.reservationForm.reset({price: 0, status: 'În Așteptare'});
    this.isCustomModalVisible.set(true);
  }

  closeCustomModal(): void {
    this.isCustomModalVisible.set(false);
  }

  saveCustomReservation(): void {
    if (this.reservationForm.valid) {
      this.editingId ? this.reservationService.updateReservation({...this.reservationForm.value, id: this.editingId})
        : this.reservationService.addReservation(this.reservationForm.value);
      this.isCustomModalVisible.set(false);
      this.message.success('Rezervarea a fost salvată!');
    }
  }

  delete(id: number): void {
    this.reservationService.deleteReservation(id);
    this.message.warning('Rezervarea a fost ștearsă din sistem.');
  }

  getStatusColor = (s: string) => s === 'Confirmat' ? 'green' : (s === 'Anulat' ? 'red' : 'orange');

  logout(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('currentUser');
    localStorage.removeItem('currentUserName');
    localStorage.removeItem('userRole');
    sessionStorage.removeItem('token');
    this.router.navigate(['/landing']);
  }
}
