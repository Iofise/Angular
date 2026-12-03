import { HttpClient } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ANA, startAuth, testProviders, unauthorized } from '../test-utils';

describe('sessionExpired interceptor', () => {
  let navigate: jasmine.Spy;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: testProviders() });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  const get = (url: string) => firstValueFrom(TestBed.inject(HttpClient).get(url)).catch(() => 'failed');

  it('signs the user out and sends them to login when a protected request gets 401', async () => {
    const { auth, http } = await startAuth(ANA);

    const call = get('/api/reservations');
    http.expectOne('/api/reservations').flush({ message: 'Autentifică-te ca să continui.' }, unauthorized);
    await call;

    expect(auth.user()).toBeNull();
    expect(navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { expired: 1 } });
  });

  it('navigates only once when several requests fail together', async () => {
    const { http } = await startAuth(ANA);

    const calls = [get('/api/reservations'), get('/api/availability')];
    http.expectOne('/api/reservations').flush({}, unauthorized);
    http.expectOne('/api/availability').flush({}, unauthorized);
    await Promise.all(calls);

    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('does not treat a wrong password as an expired session', async () => {
    const { auth, http } = await startAuth(ANA);

    const result = auth.login('ana@test.ro', 'gresit', false);
    http.expectOne('/api/auth/login').flush({ message: 'Email sau parolă incorectă.' }, unauthorized);
    await result;

    expect(auth.user()).toEqual(ANA);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ignores the GET /auth/me probe used by the guard', async () => {
    const { auth, http } = await startAuth(ANA);

    const probe = auth.loadUser(true);
    http.expectOne('/api/auth/me').flush({}, unauthorized);
    await probe;

    expect(navigate).not.toHaveBeenCalled();
  });

  it('changes nothing for a visitor who is not signed in', async () => {
    const { http } = await startAuth(null);

    const call = get('/api/reservations');
    http.expectOne('/api/reservations').flush({}, unauthorized);
    await call;

    expect(navigate).not.toHaveBeenCalled();
  });

  it('passes other errors through untouched', async () => {
    const { auth, http } = await startAuth(ANA);

    const call = get('/api/reservations');
    http.expectOne('/api/reservations').flush({}, { status: 500, statusText: 'Server Error' });

    expect(await call).toBe('failed');
    expect(auth.user()).toEqual(ANA);
    expect(navigate).not.toHaveBeenCalled();
  });
});
