import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

export interface User {
  firstName: string;
  lastName: string;
  email: string;
  password?: string;
  profileImage?: string;
  role: 'admin' | 'client';
}

const ADMIN_EMAIL = 'eve.holt@reqres.in';
const ADMIN_DEFAULT_PASSWORD = 'cityslicka';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private router = inject(Router);

  constructor() {
    // Versiunile vechi salvau parola în clar pentru „ține-mă minte": o ștergem
    if (this.isBrowser) localStorage.removeItem('rememberedPassword');
  }

  private get isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  getUsersDB(): User[] {
    if (!this.isBrowser) return [];
    return JSON.parse(localStorage.getItem('appUsersDB') || '[]');
  }

  saveUsersDB(users: User[]): void {
    if (this.isBrowser) localStorage.setItem('appUsersDB', JSON.stringify(users));
  }

  // ==========================================
  // SESIUNEA CURENTĂ
  // ==========================================
  getCurrentUserEmail(): string {
    return this.isBrowser ? (localStorage.getItem('currentUser') || '') : '';
  }

  getCurrentUserName(): string {
    return this.isBrowser ? (localStorage.getItem('currentUserName') || '') : '';
  }

  getUserRole(): string {
    return this.isBrowser ? (localStorage.getItem('userRole') || '') : '';
  }

  /** Parola de administrator, dacă a fost schimbată din panou. */
  private getAdminPassword(): string {
    if (!this.isBrowser) return ADMIN_DEFAULT_PASSWORD;
    return localStorage.getItem('adminPassword') || ADMIN_DEFAULT_PASSWORD;
  }

  // ==========================================
  // AUTENTIFICARE
  // ==========================================
  login(email: string, pass: string, remember: boolean): { success: boolean, message: string, role?: string } {
    const normalizedEmail = email.toLowerCase();

    // Administrator — acceptă și parola schimbată din panou, nu doar cea implicită
    if (normalizedEmail === ADMIN_EMAIL && pass === this.getAdminPassword()) {
      this.setSession(normalizedEmail, 'Administrator Platformă', 'admin', 'token-master-admin', remember);
      return { success: true, message: 'Autentificare reușită.', role: 'admin' };
    }

    const user = this.getUsersDB().find(u => u.email === normalizedEmail && u.password === pass);
    if (user) {
      const fullName = `${user.firstName} ${user.lastName}`;
      this.setSession(normalizedEmail, fullName, user.role, 'token-client-' + user.firstName, remember);
      return { success: true, message: `Bine ai venit, ${user.firstName}!`, role: user.role };
    }

    return { success: false, message: 'Email sau parolă incorectă.' };
  }

  // ==========================================
  // ÎNREGISTRARE
  // ==========================================
  register(userData: User): { success: boolean, message: string } {
    const normalizedEmail = userData.email.toLowerCase();
    const usersDB = this.getUsersDB();

    if (normalizedEmail === ADMIN_EMAIL || usersDB.some(u => u.email === normalizedEmail)) {
      return { success: false, message: 'Acest email este deja asociat unui cont.' };
    }

    usersDB.push({ ...userData, email: normalizedEmail });
    this.saveUsersDB(usersDB);

    const fullName = `${userData.firstName} ${userData.lastName}`;
    this.setSession(normalizedEmail, fullName, 'client', 'local-token-' + Date.now(), true);

    return { success: true, message: `Cont creat. Bine ai venit, ${userData.firstName}!` };
  }

  // ==========================================
  // RECUPERARE PAROLĂ
  //
  // ATENȚIE: fără server, resetarea se face local, direct în browser.
  // Într-o aplicație reală pasul următor ar fi: generezi un token cu
  // expirare, îl trimiți pe email și abia linkul din email deschide
  // formularul de parolă nouă. Aici oricine cu acces la browser poate
  // schimba parola oricărui cont salvat local.
  // ==========================================
  accountExists(email: string): boolean {
    const normalizedEmail = email.toLowerCase();
    if (normalizedEmail === ADMIN_EMAIL) return true;
    return this.getUsersDB().some(u => u.email === normalizedEmail);
  }

  resetPassword(email: string, newPassword: string): { success: boolean, message: string } {
    const normalizedEmail = email.toLowerCase();

    if (normalizedEmail === ADMIN_EMAIL) {
      if (this.isBrowser) localStorage.setItem('adminPassword', newPassword);
      return { success: true, message: 'Parola de administrator a fost schimbată.' };
    }

    const usersDB = this.getUsersDB();
    const index = usersDB.findIndex(u => u.email === normalizedEmail);
    if (index === -1) {
      return { success: false, message: 'Nu există niciun cont cu acest email.' };
    }

    usersDB[index].password = newPassword;
    this.saveUsersDB(usersDB);

    return { success: true, message: 'Parola a fost schimbată. Te poți autentifica.' };
  }

  // ==========================================
  // SESIUNI
  // ==========================================
  private setSession(email: string, name: string, role: string, token: string, remember: boolean): void {
    if (!this.isBrowser) return;

    localStorage.setItem('currentUser', email);
    localStorage.setItem('currentUserName', name);
    localStorage.setItem('userRole', role);

    if (remember) {
      localStorage.setItem('rememberedEmail', email);
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('rememberedEmail');
      sessionStorage.setItem('token', token);
    }
  }

  logout(): void {
    if (!this.isBrowser) return;
    localStorage.removeItem('token');
    localStorage.removeItem('currentUser');
    localStorage.removeItem('currentUserName');
    localStorage.removeItem('userRole');
    sessionStorage.removeItem('token');
    this.router.navigate(['/landing']);
  }
}
