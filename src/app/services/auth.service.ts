import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

// 1. Definim clar cum arata un Utilizator in platforma noastra (Tipizare Stricta)
export interface User {
  firstName: string;
  lastName: string;
  email: string;
  password?: string;
  role: 'admin' | 'client';
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private router = inject(Router);

  // Verificam daca suntem in browser (Protectie SSR)
  private get isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  // Citim Baza de Date
  getUsersDB(): User[] {
    if (!this.isBrowser) return [];
    return JSON.parse(localStorage.getItem('appUsersDB') || '[]');
  }

  // Salvam in Baza de Date
  saveUsersDB(users: User[]): void {
    if (this.isBrowser) localStorage.setItem('appUsersDB', JSON.stringify(users));
  }

  // ==========================================
  // CITIRE DATE SESIUNE CURENTA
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

  // ==========================================
  // LOGICA DE AUTENTIFICARE CENTRALIZATA
  // ==========================================
  login(email: string, pass: string, remember: boolean): { success: boolean, message: string, role?: string } {
    const normalizedEmail = email.toLowerCase();

    // 1. Verificare Super-Admin (Hardcodat)
    if (normalizedEmail === 'eve.holt@reqres.in' && pass === 'cityslicka') {
      this.setSession(normalizedEmail, 'Administrator Platformă', 'admin', 'token-master-admin', pass, remember);
      return { success: true, message: 'Autentificare admin reușită!', role: 'admin' };
    }

    // 2. Verificare Clienti
    const user = this.getUsersDB().find(u => u.email === normalizedEmail && u.password === pass);
    if (user) {
      const fullName = `${user.firstName} ${user.lastName}`;
      this.setSession(normalizedEmail, fullName, user.role, 'token-client-' + user.firstName, pass, remember);
      return { success: true, message: `Bine ai venit, ${user.firstName}!`, role: user.role };
    }

    return { success: false, message: 'Eroare: Email sau parolă incorectă!' };
  }

  // ==========================================
  // LOGICA DE INREGISTRARE
  // ==========================================
  register(userData: User): { success: boolean, message: string } {
    const normalizedEmail = userData.email.toLowerCase();
    const usersDB = this.getUsersDB();

    // Verificam daca email-ul exista deja
    if (normalizedEmail === 'eve.holt@reqres.in' || usersDB.some(u => u.email === normalizedEmail)) {
      return { success: false, message: 'Acest email este deja asociat unui cont!' };
    }

    // Salvam noul utilizator
    usersDB.push(userData);
    this.saveUsersDB(usersDB);

    // Il logam automat
    const fullName = `${userData.firstName} ${userData.lastName}`;
    this.setSession(normalizedEmail, fullName, 'client', 'local-token-' + Date.now(), userData.password!, true);

    return { success: true, message: `Cont creat! Bine ai venit, ${userData.firstName}!` };
  }

  // ==========================================
  // GESTIUNEA SESIUNILOR
  // ==========================================
  private setSession(email: string, name: string, role: string, token: string, pass: string, remember: boolean): void {
    if (!this.isBrowser) return;

    localStorage.setItem('currentUser', email);
    localStorage.setItem('currentUserName', name);
    localStorage.setItem('userRole', role);
    if (role === 'admin') localStorage.setItem('adminPassword', pass);

    if (remember) {
      localStorage.setItem('rememberedEmail', email);
      localStorage.setItem('rememberedPassword', pass);
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('rememberedEmail');
      localStorage.removeItem('rememberedPassword');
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
