import { Routes } from '@angular/router';
import { authGuard } from './guards/auth';

export const routes: Routes = [
  // Redirecționare automata la deschiderea aplicației
  { path: '', redirectTo: 'landing', pathMatch: 'full' },

  {
    path: 'landing',
    loadComponent: () => import('./pages/landing/landing').then(m => m.Landing)
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then(m => m.Login)
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register').then(m => m.Register)
  },

  // PAGINI SECURIZATE (Cu Guard)
  {
    path: 'admin',
    loadComponent: () => import('./pages/admin/admin').then(m => m.Admin),
    canActivate: [authGuard]
  },
  {
    path: 'client',
    loadComponent: () => import('./pages/client/client').then(m => m.Client),
    canActivate: [authGuard]
  },

  // Fallback pentru rute inexistente
  { path: '**', redirectTo: 'landing' }
];
