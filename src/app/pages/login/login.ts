import { Component, inject, signal, OnInit, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';

import { TPipe, tr } from '../../i18n/i18n';
import { LangSwitch } from '../../i18n/lang-switch';
import { LiquidLink } from '../liquid-link';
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
    TPipe, LangSwitch, LiquidLink, ReactiveFormsModule, RouterModule, NzButtonModule,
    NzInputModule, NzFormModule, NzCardModule, NzCheckboxModule
  ],
  templateUrl: './login.html',
  styleUrls: ['../auth.scss', '../auth.motion.scss', './login.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush // <-- Adăugat pentru performanță
})
export class Login implements OnInit {
  loginForm: FormGroup;
  isLoading = signal(false);
  /** O parolă greșită zguduie formularul o dată (clasa `wobble`, scoasă când se termină mișcarea) */
  failed = signal(false);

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

  async ngOnInit(): Promise<void> {
    if (typeof window === 'undefined') return;

    if (this.route.snapshot.queryParams['expired']) {
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
      this.message.warning(tr('Sesiunea a expirat. Autentifică-te din nou.'));
    }

    // Linkul de confirmare din email ajunge aici: /login?verify=...
    const verifyToken = this.route.snapshot.queryParams['verify'];
    if (verifyToken) {
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
      const result = await this.authService.verifyEmail(verifyToken);
      if (result.success) this.message.success(result.message);
      else this.message.error(result.message);
    }

    const user = await this.authService.loadUser();
    if (user) {
      this.goToPanel(user.role);
      return;
    }

    // Doar emailul se reține; parola o completează managerul de parole al browserului
    const savedEmail = localStorage.getItem('rememberedEmail');
    if (savedEmail) {
      this.loginForm.patchValue({ email: savedEmail, remember: true });
      this.cdr.markForCheck();
    }
  }

  async submitForm(): Promise<void> {
    if (!this.loginForm.valid || this.isLoading()) return;

    this.isLoading.set(true);
    const { email, password, remember } = this.loginForm.value;
    const result = await this.authService.login(email, password, remember);
    this.isLoading.set(false);

    if (!result.success) {
      this.message.error(result.message);
      this.failed.set(true);
      return;
    }

    this.message.success(result.message);
    this.goToPanel(result.role);
  }

  private goToPanel(role: string | undefined): void {
    this.router.navigate([role === 'admin' ? '/admin' : '/client']);
  }
}
