import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { strongPassword } from '../../validators/password';

import { NzMessageService } from 'ng-zorro-antd/message';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzFormModule } from 'ng-zorro-antd/form';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterModule, NzButtonModule, NzInputModule, NzFormModule],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ForgotPassword {
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private message = inject(NzMessageService);

  /** 1 = identificare cont, 2 = parolă nouă, 3 = confirmare */
  step = signal<1 | 2 | 3>(1);
  isLoading = signal(false);
  email = signal('');

  emailForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]]
  });

  passwordForm: FormGroup = this.fb.group({
    password: ['', [Validators.required, strongPassword()]],
    confirmPassword: ['', Validators.required]
  });

  checkAccount(): void {
    if (!this.emailForm.valid) return;

    this.isLoading.set(true);
    const email = this.emailForm.value.email.trim().toLowerCase();

    if (!this.authService.accountExists(email)) {
      this.isLoading.set(false);
      this.message.error('Nu există niciun cont cu această adresă.');
      return;
    }

    this.email.set(email);
    this.isLoading.set(false);
    this.step.set(2);
  }

  savePassword(): void {
    if (!this.passwordForm.valid) return;

    const { password, confirmPassword } = this.passwordForm.value;
    if (password !== confirmPassword) {
      this.message.error('Parolele nu coincid.');
      return;
    }

    this.isLoading.set(true);
    const result = this.authService.resetPassword(this.email(), password);
    this.isLoading.set(false);

    if (!result.success) {
      this.message.error(result.message);
      return;
    }

    this.step.set(3);
  }

  goToLogin(): void {
    this.router.navigate(['/login']);
  }

  back(): void {
    this.step.set(1);
    this.passwordForm.reset();
  }
}
