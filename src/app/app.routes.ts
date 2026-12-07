import { Routes } from '@angular/router';
import { authGuard } from './guards/auth';

export const routes: Routes = [
  // Redirecționare automata la deschiderea aplicației
  { path: '', redirectTo: 'landing', pathMatch: 'full' },

  {
    path: 'landing',
    title: 'HaiLaMunte Bran',
    loadComponent: () => import('./pages/landing/landing').then(m => m.Landing)
  },
  {
    path: 'galerie',
    title: 'Galerie foto | HaiLaMunte Bran',
    loadComponent: () => import('./pages/gallery/gallery').then(m => m.Gallery)
  },
  // Rezervarea fără cont și pagina ei din linkul privat
  {
    path: 'rezervare',
    title: 'Rezervare | HaiLaMunte Bran',
    loadComponent: () => import('./pages/booking/checkout').then(m => m.Checkout)
  },
  {
    path: 'rezervare/:token',
    title: 'Rezervarea ta | HaiLaMunte Bran',
    loadComponent: () => import('./pages/booking/booking').then(m => m.Booking)
  },
  {
    path: 'login',
    title: 'Autentificare | HaiLaMunte Bran',
    loadComponent: () => import('./pages/login/login').then(m => m.Login)
  },
  {
    path: 'register',
    title: 'Cont nou | HaiLaMunte Bran',
    loadComponent: () => import('./pages/register/register').then(m => m.Register)
  },
  {
    path: 'forgot-password',
    title: 'Resetare parolă | HaiLaMunte Bran',
    loadComponent: () => import('./pages/forgot-password/forgot-password').then(m => m.ForgotPassword)
  },

  // PAGINI SECURIZATE (Cu Guard)
  {
    path: 'admin',
    title: 'Panou de control | HaiLaMunte Bran',
    loadComponent: () => import('./pages/admin/admin').then(m => m.Admin),
    canActivate: [authGuard]
  },
  {
    path: 'client',
    title: 'Contul meu | HaiLaMunte Bran',
    loadComponent: () => import('./pages/client/client').then(m => m.Client),
    canActivate: [authGuard]
  },

  // Fallback pentru rute inexistente
  {
    path: '**',
    title: 'Pagină negăsită | HaiLaMunte Bran',
    loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFound)
  }
];
