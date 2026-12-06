import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CABIN_TYPE } from '../data/cabins';
import { Reservation, ReservationService } from './reservation';

const RESERVATION: Reservation = {
  id: '6ebc6505-571f-4413-a56e-5ebb5a902149',
  clientName: 'Ana Test',
  clientEmail: 'ana@test.ro',
  cabinType: 'Cabana 1',
  checkIn: '2027-01-10',
  checkOut: '2027-01-12',
  guests: 2,
  price: 1280,
  status: 'În Așteptare',
  paymentStatus: 'Neachitat',
  amountPaid: 0
};

describe('ReservationService', () => {
  let service: ReservationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(ReservationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('is loading until the server answers, then ready with the list', async () => {
    const load = service.loadMine();
    expect(service.listState()).toBe('loading');

    http.expectOne('/api/reservations').flush([RESERVATION]);
    await load;

    expect(service.listState()).toBe('ready');
    expect(service.reservationsSignal()).toEqual([RESERVATION]);
  });

  it('does not show the previous list while it loads again', async () => {
    service.reservationsSignal.set([RESERVATION]);

    const load = service.loadAll();
    expect(service.reservationsSignal()).toEqual([]);

    http.expectOne('/api/admin/reservations').flush([]);
    await load;
  });

  it('ends in "error" with the server message, never in an empty-but-fine list', async () => {
    const load = service.loadMine();
    http.expectOne('/api/reservations').flush({ message: 'A apărut o eroare pe server.' }, { status: 500, statusText: 'Server Error' });
    await load;

    expect(service.listState()).toBe('error');
    expect(service.listError()).toBe('A apărut o eroare pe server.');
    expect(service.reservationsSignal()).toEqual([]);
  });

  it('explains a missing connection', async () => {
    const load = service.loadMine();
    http.expectOne('/api/reservations').error(new ProgressEvent('error'));
    await load;

    expect(service.listState()).toBe('error');
    expect(service.listError()).toContain('conecta');
  });

  it('flags a failed availability load and clears the flag on retry', async () => {
    const first = service.loadAvailability();
    http.expectOne('/api/availability').error(new ProgressEvent('error'));
    await first;
    expect(service.availabilityFailed()).toBeTrue();

    const retry = service.loadAvailability();
    http.expectOne('/api/availability').flush([{ cabinType: 'Cabana 1', checkIn: '2027-01-10', checkOut: '2027-01-12' }]);
    await retry;
    expect(service.availabilityFailed()).toBeFalse();
    expect(service.busySignal().length).toBe(1);
  });

  it('forgets the list on clear()', () => {
    service.reservationsSignal.set([RESERVATION]);
    service.listState.set('ready');

    service.clear();

    expect(service.reservationsSignal()).toEqual([]);
    expect(service.listState()).toBe('loading');
  });

  it('treats a stay that starts on the departure day as free, and an overlap as busy', () => {
    service.busySignal.set([{ cabinType: 'Cabana 1', checkIn: '2027-01-10', checkOut: '2027-01-12' }]);

    expect(service.checkAvailability('Cabana 1', '2027-01-12', '2027-01-14')).toBeTrue();
    expect(service.checkAvailability('Cabana 1', '2027-01-11', '2027-01-13')).toBeFalse();
    expect(service.checkAvailability('Cabana 2', '2027-01-11', '2027-01-13')).toBeTrue();
  });

  it('treats the cabin type as free while one cabin is free for the whole stay', () => {
    service.busySignal.set([
      { cabinType: 'Cabana 1', checkIn: '2027-01-10', checkOut: '2027-01-12' },
      { cabinType: 'Cabana 2', checkIn: '2027-01-12', checkOut: '2027-01-14' },
      { cabinType: 'Cabana 3', checkIn: '2027-01-10', checkOut: '2027-01-14' },
    ]);

    // Fiecare noapte are o cabană liberă, dar niciuna nu e liberă pe tot sejurul
    expect(service.checkAvailability(CABIN_TYPE.name, '2027-01-11', '2027-01-13')).toBeFalse();
    expect(service.checkAvailability(CABIN_TYPE.name, '2027-01-12', '2027-01-14')).toBeTrue();
  });

  it('keeps a cancelled request in the list, marked as cancelled', async () => {
    service.reservationsSignal.set([RESERVATION]);

    const cancel = service.cancelReservation(RESERVATION.id);
    const req = http.expectOne(`/api/reservations/${RESERVATION.id}`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ ...RESERVATION, status: 'Anulat' });
    await cancel;
    http.expectOne('/api/availability').flush([]);

    expect(service.reservationsSignal()).toEqual([{ ...RESERVATION, status: 'Anulat' }]);
  });

  it('hands over the dates picked before sign-in once, and ignores anything that is not a stay', () => {
    service.rememberStay({ checkIn: '2027-01-10', checkOut: '2027-01-12' });
    expect(service.takeStay()).toEqual({ checkIn: '2027-01-10', checkOut: '2027-01-12' });
    expect(service.takeStay()).toBeNull();

    for (const raw of ['{nu e json', '"2027-01-10"', '{"checkIn":"2027-01-12","checkOut":"2027-01-10"}', '{"checkIn":"10.01.2027","checkOut":"2027-01-12"}', '{"checkIn":"2027-01-10"}']) {
      localStorage.setItem('pendingStay', raw);
      expect(service.takeStay()).withContext(raw).toBeNull();
      expect(localStorage.getItem('pendingStay')).toBeNull();
    }
  });

  it('computes the deposit and what is left to pay', () => {
    expect(service.depositFor(1000)).toBe(300);
    expect(service.remainingFor({ ...RESERVATION, price: 1280, amountPaid: 384 })).toBe(896);
    expect(service.remainingFor({ ...RESERVATION, price: 1280, amountPaid: 2000 })).toBe(0);
  });
});
