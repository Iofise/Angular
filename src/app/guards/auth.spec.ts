import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';

import { authGuard } from './auth';
import { ADMIN, ANA, startAuth, testProviders, unauthorized } from '../test-utils';
import { User } from '../services/auth.service';

describe('authGuard', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  /** Deschide `url` cu serverul răspunzând că sesiunea aparține lui `user` (sau nimănui). */
  async function open(url: string, user: User | null): Promise<boolean | string> {
    // Pornire curată la fiecare deschidere: AuthService își face cererea /auth/me o singură dată, la creare
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: testProviders() });
    const { http } = await startAuth(user);
    const route = { queryParams: {} } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() => authGuard(route, { url } as RouterStateSnapshot)) as Promise<boolean | UrlTree>;
    const probe = http.expectOne('/api/auth/me');
    if (user) probe.flush(user);
    else probe.flush({ message: 'Autentifică-te ca să continui.' }, unauthorized);

    const outcome = await result;
    return typeof outcome === 'boolean' ? outcome : TestBed.inject(Router).serializeUrl(outcome);
  }

  it('sends a visitor without a session to login', async () => {
    expect(await open('/client', null)).toBe('/login');
    expect(await open('/admin', null)).toBe('/login');
  });

  it('lets each role into its own panel', async () => {
    expect(await open('/client', ANA)).toBeTrue();
    expect(await open('/admin', ADMIN)).toBeTrue();
  });

  it('keeps a client out of the admin panel', async () => {
    expect(await open('/admin', ANA)).toBe('/client');
  });

  it('sends an admin to the admin panel instead of the client one', async () => {
    expect(await open('/client', ADMIN)).toBe('/admin');
  });

  it('ignores a role and token forged in the browser: only the server decides', async () => {
    localStorage.setItem('userRole', 'admin');
    localStorage.setItem('token', 'token-master-admin');
    sessionStorage.setItem('token', 'token-master-admin');

    expect(await open('/admin', null)).toBe('/login');
  });
});
