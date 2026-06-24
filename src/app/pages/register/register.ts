import { Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';

import { AuthService } from '../../services/auth.service'; // Am importat serviciul creat

import { NzMessageService } from 'ng-zorro-antd/message';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzCardModule } from 'ng-zorro-antd/card';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    ReactiveFormsModule, RouterModule, NzButtonModule,
    NzInputModule, NzFormModule, NzCardModule
  ],
  templateUrl: './register.html',
  styleUrl: './register.scss'
})
export class Register {
  registerForm: FormGroup;
  isLoading = signal(false);

  private authService = inject(AuthService); // Injectam serviciul
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private message = inject(NzMessageService);

  constructor() {
    this.registerForm = this.fb.group({
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', Validators.required],
      confirmPassword: ['', Validators.required]
    });
  }

  updateConfirmValidator(): void {
    Promise.resolve().then(() => this.registerForm.controls['confirmPassword']?.updateValueAndValidity());
  }

  submitForm(): void {
    if (this.registerForm.valid) {
      this.isLoading.set(true);

      if (this.registerForm.value.password !== this.registerForm.value.confirmPassword) {
        this.message.error('Parolele nu coincid!');
        this.isLoading.set(false);
        return;
      }

      // Folosim direct noul nostru serviciu!
      const newUser = {
        firstName: this.registerForm.value.firstName,
        lastName: this.registerForm.value.lastName,
        email: this.registerForm.value.email,
        password: this.registerForm.value.password,
        role: 'client' as const
      };

      const result = this.authService.register(newUser);

      if (result.success) {
        this.isLoading.set(false);
        this.message.success(result.message);
        this.router.navigate(['/client']);
      } else {
        this.isLoading.set(false);
        this.message.error(result.message);
      }
    }
  }
}
