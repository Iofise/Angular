import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';

import { tr } from '../i18n/i18n';
import { request } from './request';
import { ReservationService } from './reservation';

export interface User {
  firstName: string;
  lastName: string;
  email: string;
  role: 'admin' | 'client';
}

/** Ce întorc metodele către pagini: dacă a mers și ce mesaj afișăm. */
export interface AuthResult {
  success: boolean;
  message: string;
  role?: User['role'];
}

/** Cheile folosite de versiunea fără server; unele conțineau parole în clar. */
const LEGACY_KEYS = ['appUsersDB', 'adminPassword', 'rememberedPassword', 'token', 'userRole', 'currentUser', 'currentUserName'];

/**
 * Sesiunea stă într-un cookie httpOnly pus de server: JavaScript-ul din pagină nu o poate citi sau falsifica.
 * Aici ținem doar o copie a datelor contului, pentru afișare; rolul real îl verifică serverul la fiecare cerere.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private reservations = inject(ReservationService);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly user = signal<User | null>(null);
  private loading: Promise<User | null> | null = null;

  constructor() {
    if (!this.isBrowser) return;
    LEGACY_KEYS.forEach(key => localStorage.removeItem(key));
    sessionStorage.removeItem('token');
    void this.loadUser();
  }

  /** Întreabă serverul cine e autentificat. `refresh` ocolește răspunsul păstrat (ex. sesiune expirată între timp). */
  loadUser(refresh = false): Promise<User | null> {
    if (!this.isBrowser) return Promise.resolve(null);
    if (refresh || !this.loading) {
      this.loading = request(this.http.get<User>('/api/auth/me')).then(res => {
        const user = res.success ? res.data : null;
        this.user.set(user);
        return user;
      });
    }
    return this.loading;
  }

  private setUser(user: User | null): void {
    this.user.set(user);
    this.loading = Promise.resolve(user);
    if (!user) this.reservations.clear();
  }

  /** Serverul a răspuns 401 la o cerere făcută cu un cont deschis: sesiunea a expirat sau a fost închisă de pe alt dispozitiv. */
  sessionExpired(): void {
    if (!this.user()) return;
    this.setUser(null);
    this.router.navigate(['/login'], { queryParams: { expired: 1 } });
  }

  getCurrentUserEmail(): string {
    return this.user()?.email ?? '';
  }

  getCurrentUserName(): string {
    const user = this.user();
    return user ? `${user.firstName} ${user.lastName}` : '';
  }

  getUserRole(): string {
    return this.user()?.role ?? '';
  }

  // ==========================================
  // AUTENTIFICARE
  // ==========================================
  async login(email: string, password: string, remember: boolean): Promise<AuthResult> {
    const res = await request(
      this.http.post<{ user: User; message: string }>('/api/auth/login', { email, password, remember }),
    );
    if (!res.success) return res;

    this.setUser(res.data.user);
    // Doar emailul se reține; parola o completează managerul de parole al browserului
    if (remember) localStorage.setItem('rememberedEmail', res.data.user.email);
    else localStorage.removeItem('rememberedEmail');

    return { success: true, message: res.data.message, role: res.data.user.role };
  }

  // ==========================================
  // ÎNREGISTRARE ȘI CONFIRMAREA EMAILULUI
  // ==========================================
  register(data: { firstName: string; lastName: string; email: string; password: string }): Promise<AuthResult> {
    return this.send('/api/auth/register', data);
  }

  verifyEmail(token: string): Promise<AuthResult> {
    return this.send('/api/auth/verify-email', { token });
  }

  // ==========================================
  // RECUPERARE PAROLĂ (linkul ajunge doar pe email)
  // ==========================================
  forgotPassword(email: string): Promise<AuthResult> {
    return this.send('/api/auth/forgot-password', { email });
  }

  resetPassword(token: string, password: string): Promise<AuthResult> {
    return this.send('/api/auth/reset-password', { token, password });
  }

  // ==========================================
  // CONT
  // ==========================================
  async updateAccount(data: { firstName: string; lastName: string; password?: string; currentPassword?: string }): Promise<AuthResult> {
    const res = await request(this.http.patch<User>('/api/auth/me', data));
    if (!res.success) return res;
    this.setUser(res.data);
    return { success: true, message: tr('Datele contului au fost actualizate.') };
  }

  async logout(): Promise<void> {
    await request(this.http.post('/api/auth/logout', {}));
    this.setUser(null);
    this.router.navigate(['/landing']);
  }

  private async send(url: string, body: object): Promise<AuthResult> {
    const res = await request(this.http.post<{ message: string }>(url, body));
    return res.success ? { success: true, message: res.data.message } : res;
  }
}
