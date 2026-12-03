import { Component, inject, signal, OnInit, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';

import { AuthService } from '../../services/auth.service';

import { NzMessageService } from 'ng-zorro-antd/message';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule, RouterModule, NzButtonModule,
    NzInputModule, NzFormModule, NzCardModule, NzCheckboxModule
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush // <-- Adăugat pentru performanță
})
export class Login implements OnInit {
  loginForm: FormGroup;
  isLoading = signal(false);

  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);
  private cdr = inject(ChangeDetectorRef);

  constructor() {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', Validators.required],
      remember: [true]
    });
  }

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      const role = localStorage.getItem('userRole');

      if (token && role) {
        const cabinToSelect = this.route.snapshot.queryParams['selectedCabin'];
        if (cabinToSelect && role === 'client') {
          this.router.navigate(['/client'], { queryParams: { selectedCabin: cabinToSelect } });
        } else {
          this.router.navigate([role === 'admin' ? '/admin' : '/client']);
        }
        return;
      }

      // Doar emailul se reține; parola o completează managerul de parole al browserului
      const savedEmail = localStorage.getItem('rememberedEmail');
      if (savedEmail) {
        this.loginForm.patchValue({ email: savedEmail, remember: true });
        this.cdr.markForCheck();
      }
    }
  }

  submitForm(): void {
    if (this.loginForm.valid) {
      this.isLoading.set(true);
      const { email, password, remember } = this.loginForm.value;

      const result = this.authService.login(email, password, remember);

      if (result.success) {
        this.message.success(result.message);
        setTimeout(() => {
          const cabinToSelect = this.route.snapshot.queryParams['selectedCabin'];

          if (cabinToSelect && result.role !== 'admin') {
            this.router.navigate(['/client'], { queryParams: { selectedCabin: cabinToSelect } });
          } else {
            this.router.navigate([result.role === 'admin' ? '/admin' : '/client']);
          }
        }, 200);
      } else {
        this.isLoading.set(false);
        this.message.error(result.message);
      }
    }
  }
}
