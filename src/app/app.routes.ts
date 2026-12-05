import { Routes } from '@angular/router';
import { authGuard } from './guards/auth';

export const routes: Routes = [
  // Redirecționare automata la deschiderea aplicației
  { path: '', redirectTo: 'landing', pathMatch: 'full' },

  {
    path: 'landing',
    title: 'Hai la Munte — cabane A-frame lângă Bran',
    loadComponent: () => import('./pages/landing/landing').then(m => m.Landing)
  },
  {
    path: 'login',
    title: 'Autentificare | Hai la Munte',
    loadComponent: () => import('./pages/login/login').then(m => m.Login)
  },
  {
    path: 'register',
    title: 'Cont nou | Hai la Munte',
    loadComponent: () => import('./pages/register/register').then(m => m.Register)
  },
  {
    path: 'forgot-password',
    title: 'Resetare parolă | Hai la Munte',
    loadComponent: () => import('./pages/forgot-password/forgot-password').then(m => m.ForgotPassword)
  },

  // PAGINI SECURIZATE (Cu Guard)
  {
    path: 'admin',
    title: 'Panou de control | Hai la Munte',
    loadComponent: () => import('./pages/admin/admin').then(m => m.Admin),
    canActivate: [authGuard]
  },
  {
    path: 'client',
    title: 'Contul meu | Hai la Munte',
    loadComponent: () => import('./pages/client/client').then(m => m.Client),
    canActivate: [authGuard]
  },

  // Fallback pentru rute inexistente
  {
    path: '**',
    title: 'Pagină negăsită | Hai la Munte',
    loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFound)
  }
];
