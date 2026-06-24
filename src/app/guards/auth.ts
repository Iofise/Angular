//	Email: eve.holt@reqres.in
// 	Parola: cityslicka

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

export const authGuard: CanActivateFn = (route, state) => {
  const router = inject(Router);

  // 1. Protectie SSR (lasam serverul sa randeze HTML-ul initial in pace)
  if (typeof window === 'undefined') {
    return true;
  }

  // 2. Extragem datele din seif
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  const userRole = localStorage.getItem('userRole'); // Poate fi 'admin' sau 'client'

  // 3. Daca nu are token sau rol setat, e dat afara instantaneu la Login
  if (!token || !userRole) {
    router.navigate(['/login']);
    return false;
  }

  // 4. VERIFICARE ROLURI (Role-Based Access Control)
  const targetUrl = state.url;

  // Daca cineva incearca sa intre pe /admin dar nu e admin
  if (targetUrl.includes('/admin') && userRole !== 'admin') {
    // il trimitem inapoi in panoul lui de client
    router.navigate(['/client']);
    return false;
  }

  // Daca un admin incearca sa intre pe panoul de clienti (optional, dar bun practic)
  if (targetUrl.includes('/client') && userRole !== 'client') {
    // il fortam sa stea in panoul de admin
    router.navigate(['/admin']);
    return false;
  }

  // Daca trece de toate filtrele, are unda verde!
  return true;
};
