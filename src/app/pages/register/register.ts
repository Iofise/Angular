import { Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';

import { TPipe, tr } from '../../i18n/i18n';
import { LangSwitch } from '../../i18n/lang-switch';
import { AuthService } from '../../services/auth.service';
import { strongPassword } from '../../validators/password';

import { NzMessageService } from 'ng-zorro-antd/message';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { LiquidLink } from '../liquid-link';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzCardModule } from 'ng-zorro-antd/card';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    TPipe, LangSwitch, LiquidLink,
    ReactiveFormsModule, RouterModule, NzButtonModule,
    NzInputModule, NzFormModule, NzCardModule
  ],
  templateUrl: './register.html',
  styleUrls: ['../auth.scss', '../auth.motion.scss', './register.scss']
})
export class Register {
  registerForm: FormGroup;
  isLoading = signal(false);

  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private message = inject(NzMessageService);

  constructor() {
    this.registerForm = this.fb.group({
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, strongPassword()]],
      confirmPassword: ['', Validators.required]
    });
  }

  updateConfirmValidator(): void {
    Promise.resolve().then(() => this.registerForm.controls['confirmPassword']?.updateValueAndValidity());
  }

  async submitForm(): Promise<void> {
    if (!this.registerForm.valid || this.isLoading()) return;

    if (this.registerForm.value.password !== this.registerForm.value.confirmPassword) {
      this.message.error(tr('Parolele nu coincid!'));
      return;
    }

    this.isLoading.set(true);
    const { firstName, lastName, email, password } = this.registerForm.value;
    const result = await this.authService.register({ firstName, lastName, email, password });
    this.isLoading.set(false);

    if (!result.success) {
      this.message.error(result.message);
      return;
    }

    // Contul se poate folosi după confirmarea adresei, din linkul primit pe email
    this.message.success(result.message, { nzDuration: 6000 });
    this.router.navigate(['/login']);
  }
}
