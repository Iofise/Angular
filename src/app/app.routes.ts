import { Routes } from '@angular/router';
import { authGuard } from './guards/auth';

export const routes: Routes = [
  // Redirecționare automata la deschiderea aplicației
  { path: '', redirectTo: 'landing', pathMatch: 'full' },

  {
    path: 'landing',
    title: 'BookingCabins — cabane în Bran',
    loadComponent: () => import('./pages/landing/landing').then(m => m.Landing)
  },
  {
    path: 'login',
    title: 'Autentificare | BookingCabins',
    loadComponent: () => import('./pages/login/login').then(m => m.Login)
  },
  {
    path: 'register',
    title: 'Cont nou | BookingCabins',
    loadComponent: () => import('./pages/register/register').then(m => m.Register)
  },
  {
    path: 'forgot-password',
    title: 'Resetare parolă | BookingCabins',
    loadComponent: () => import('./pages/forgot-password/forgot-password').then(m => m.ForgotPassword)
  },

  // PAGINI SECURIZATE (Cu Guard)
  {
    path: 'admin',
    title: 'Panou de control | BookingCabins',
    loadComponent: () => import('./pages/admin/admin').then(m => m.Admin),
    canActivate: [authGuard]
  },
  {
    path: 'client',
    title: 'Contul meu | BookingCabins',
    loadComponent: () => import('./pages/client/client').then(m => m.Client),
    canActivate: [authGuard]
  },

  // Fallback pentru rute inexistente
  {
    path: '**',
    title: 'Pagină negăsită | BookingCabins',
    loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFound)
  }
];
