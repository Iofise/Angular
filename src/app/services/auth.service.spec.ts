import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';

import { AuthService } from './auth.service';
import { ANA, startAuth, testProviders, unauthorized } from '../test-utils';

describe('AuthService', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: testProviders() });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('removes the accounts and passwords the old browser-only version left in localStorage', async () => {
    const legacy = ['appUsersDB', 'adminPassword', 'rememberedPassword', 'token', 'userRole', 'currentUser', 'currentUserName'];
    legacy.forEach(key => localStorage.setItem(key, 'x'));
    sessionStorage.setItem('token', 'x');

    await startAuth(null);

    legacy.forEach(key => expect(localStorage.getItem(key)).withContext(key).toBeNull());
    expect(sessionStorage.getItem('token')).toBeNull();
  });

  it('keeps only the e-mail in localStorage after a login with "remember me"', async () => {
    const { auth, http } = await startAuth(null);

    const result = auth.login('ana@test.ro', 'Munte#2026', true);
    http.expectOne('/api/auth/login').flush({ user: ANA, message: 'Bine ai venit, Ana!' });

    expect(await result).toEqual({ success: true, message: 'Bine ai venit, Ana!', role: 'client' });
    expect(auth.user()).toEqual(ANA);
    expect(Object.keys(localStorage)).toEqual(['rememberedEmail']);
    expect(sessionStorage.length).toBe(0);
  });

  it('forgets the e-mail when "remember me" is off', async () => {
    localStorage.setItem('rememberedEmail', 'ana@test.ro');
    const { auth, http } = await startAuth(null);

    const result = auth.login('ana@test.ro', 'Munte#2026', false);
    http.expectOne('/api/auth/login').flush({ user: ANA, message: 'ok' });
    await result;

    expect(localStorage.getItem('rememberedEmail')).toBeNull();
  });

  it('shows the server message on a wrong password and stays signed out', async () => {
    const { auth, http } = await startAuth(null);

    const result = auth.login('ana@test.ro', 'gresit', false);
    http.expectOne('/api/auth/login').flush({ message: 'Email sau parolă incorectă.' }, unauthorized);

    expect(await result).toEqual(jasmine.objectContaining({ success: false, message: 'Email sau parolă incorectă.' }));
    expect(auth.user()).toBeNull();
  });

  it('explains a missing connection', async () => {
    const { auth, http } = await startAuth(null);

    const result = auth.login('ana@test.ro', 'Munte#2026', false);
    http.expectOne('/api/auth/login').error(new ProgressEvent('error'));

    const outcome = await result;
    expect(outcome.success).toBeFalse();
    expect(outcome.message).toContain('conecta');
  });

  it('signs out on the server, clears the account and goes to the landing page', async () => {
    const { auth, http } = await startAuth(ANA);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    const done = auth.logout();
    http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    await done;

    expect(auth.user()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/landing']);
  });

  it('keeps the account details returned by the server after an update', async () => {
    const { auth, http } = await startAuth(ANA);

    const result = auth.updateAccount({ firstName: 'Anca', lastName: 'Test', password: 'Brad#2027x', currentPassword: 'Munte#2026' });
    const req = http.expectOne('/api/auth/me');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body.currentPassword).toBe('Munte#2026');
    req.flush({ ...ANA, firstName: 'Anca' });

    expect((await result).success).toBeTrue();
    expect(auth.getCurrentUserName()).toBe('Anca Test');
  });

  it('is created by the injector at all (no circular dependency with the interceptor)', () => {
    expect(TestBed.inject(AuthService)).toBeTruthy();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/me').flush(null, unauthorized);
  });
});
