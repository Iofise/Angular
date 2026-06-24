import { Component, inject, signal, OnInit, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';

import { AuthService } from '../../services/auth.service'; // Am importat serviciul creat!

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
  styleUrl: './login.scss'
})
export class Login implements OnInit {
  loginForm: FormGroup;
  isLoading = signal(false);

  private authService = inject(AuthService); // Injectam serviciul
  private fb = inject(FormBuilder);
  private router = inject(Router);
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
        this.router.navigate([role === 'admin' ? '/admin' : '/client']);
        return;
      }

      const savedEmail = localStorage.getItem('rememberedEmail');
      const savedPassword = localStorage.getItem('rememberedPassword');
      if (savedEmail && savedPassword) {
        this.loginForm.patchValue({ email: savedEmail, password: savedPassword, remember: true });
        this.cdr.markForCheck();
      }
    }
  }

  submitForm(): void {
    if (this.loginForm.valid) {
      this.isLoading.set(true);
      const { email, password, remember } = this.loginForm.value;

      // Un singur apel curat catre AuthService!
      const result = this.authService.login(email, password, remember);

      if (result.success) {
        this.message.success(result.message);
        setTimeout(() => {
          this.router.navigate([result.role === 'admin' ? '/admin' : '/client']);
        }, 200);
      } else {
        this.isLoading.set(false);
        this.message.error(result.message);
      }
    }
  }
}
