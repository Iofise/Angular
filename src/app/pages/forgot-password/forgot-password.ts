import { Component, inject, signal, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';

import { TPipe, tr } from '../../i18n/i18n';
import { LangSwitch } from '../../i18n/lang-switch';
import { AuthService } from '../../services/auth.service';
import { strongPassword } from '../../validators/password';

import { NzMessageService } from 'ng-zorro-antd/message';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { LiquidLink } from '../liquid-link';
import { NzFormModule } from 'ng-zorro-antd/form';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [TPipe, LangSwitch, LiquidLink, ReactiveFormsModule, RouterModule, NzButtonModule, NzInputModule, NzFormModule],
  templateUrl: './forgot-password.html',
  styleUrls: ['../auth.scss', '../auth.motion.scss', './forgot-password.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ForgotPassword implements OnInit {
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private message = inject(NzMessageService);

  /** 1 = cerere link pe email, 2 = parolă nouă (din linkul primit), 3 = confirmare */
  step = signal<1 | 2 | 3>(1);
  isLoading = signal(false);
  /** Mesajul serverului după ce a plecat linkul; gol cât timp formularul e afișat. */
  sentMessage = signal('');
  private token = '';

  emailForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]]
  });

  passwordForm: FormGroup = this.fb.group({
    password: ['', [Validators.required, strongPassword()]],
    confirmPassword: ['', Validators.required]
  });

  ngOnInit(): void {
    // Linkul din email deschide direct pasul 2: /forgot-password?token=...
    const token = this.route.snapshot.queryParams['token'];
    if (typeof token === 'string' && token) {
      this.token = token;
      this.step.set(2);
      // Tokenul nu rămâne în bara de adrese și în istoric
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  async sendLink(): Promise<void> {
    if (!this.emailForm.valid || this.isLoading()) return;

    this.isLoading.set(true);
    const result = await this.authService.forgotPassword(this.emailForm.value.email.trim().toLowerCase());
    this.isLoading.set(false);

    if (!result.success) {
      this.message.error(result.message);
      return;
    }
    this.sentMessage.set(result.message);
  }

  async savePassword(): Promise<void> {
    if (!this.passwordForm.valid || this.isLoading()) return;

    const { password, confirmPassword } = this.passwordForm.value;
    if (password !== confirmPassword) {
      this.message.error(tr('Parolele nu coincid.'));
      return;
    }

    this.isLoading.set(true);
    const result = await this.authService.resetPassword(this.token, password);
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
    this.token = '';
    this.sentMessage.set('');
    this.step.set(1);
    this.passwordForm.reset();
  }
}
