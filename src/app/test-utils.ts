import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { sessionExpired } from './interceptors/session-expired';
import { AuthService, User } from './services/auth.service';

export const ANA: User = { firstName: 'Ana', lastName: 'Test', email: 'ana@test.ro', role: 'client' };
export const ADMIN: User = { firstName: 'Administrator', lastName: 'Platformă', email: 'admin@test.ro', role: 'admin' };

/** Aceeași configurare ca aplicația: client HTTP cu interceptorul de sesiune, dar cu răspunsurile date de test. */
export const testProviders = () => [
  provideZonelessChangeDetection(),
  provideRouter([]),
  provideHttpClient(withInterceptors([sessionExpired])),
  provideHttpClientTesting(),
];

export const unauthorized = { status: 401, statusText: 'Unauthorized' };

/** Pornește AuthService și răspunde la cererea /auth/me pe care o face din constructor (cu `null` = nu e nimeni autentificat). */
export async function startAuth(user: User | null) {
  const http = TestBed.inject(HttpTestingController);
  const auth = TestBed.inject(AuthService);

  const probe = http.expectOne('/api/auth/me');
  if (user) probe.flush(user);
  else probe.flush({ message: 'Autentifică-te ca să continui.' }, unauthorized);

  await auth.loadUser();
  return { auth, http };
}
