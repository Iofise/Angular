import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { PaymentService } from './payment.service';
import { ReservationService } from './reservation';
import { testProviders } from '../test-utils';

describe('PaymentService', () => {
  let service: PaymentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: testProviders() });
    service = TestBed.inject(PaymentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends only the payment kind: amount and status are the server\'s decision', async () => {
    const result = service.pay('abc', 'deposit');
    const req = http.expectOne('/api/reservations/abc/pay');
    expect(req.request.body).toEqual({ kind: 'deposit' });
    req.flush({ checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_1' });

    const paid = await result;
    expect(paid.success).toBeTrue();
    expect(paid.checkoutUrl).toBe('https://checkout.stripe.com/c/pay/cs_test_1');
  });

  it('returns the simulated payment as before (no checkout page)', async () => {
    const result = service.pay('abc', 'full');
    http.expectOne('/api/reservations/abc/pay').flush({ reservation: { id: 'abc' }, reference: 'PL-1', message: 'Plată înregistrată.' });

    const paid = await result;
    expect(paid.checkoutUrl).toBeUndefined();
    expect(paid.reference).toBe('PL-1');
  });

  it('passes the server\'s message through when the payment is refused', async () => {
    const result = service.pay('abc', 'full');
    http.expectOne('/api/reservations/abc/pay').flush({ message: 'Plata online nu este disponibilă momentan.' }, { status: 503, statusText: 'Service Unavailable' });

    const paid = await result;
    expect(paid.success).toBeFalse();
    expect(paid.message).toContain('nu este disponibilă');
  });

  it('pays a booking without an account through its link (token encoded)', async () => {
    const result = service.payBooking('a/b', 'deposit');
    const req = http.expectOne('/api/bookings/a%2Fb/pay');
    expect(req.request.body).toEqual({ kind: 'deposit' });
    req.flush({ checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_2' });
    expect((await result).checkoutUrl).toBe('https://checkout.stripe.com/c/pay/cs_test_2');
  });

  it('learns from the server whether online payment is on', async () => {
    expect(service.mode()).toBeNull();
    const loading = service.loadMode();
    http.expectOne('/api/payments/mode').flush({ mode: 'off' });
    await loading;
    expect(service.mode()).toBe('off');
  });
});

describe('ReservationService quiet reload', () => {
  it('keeps the list on screen while it refreshes after a payment', async () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const service = TestBed.inject(ReservationService);
    const http = TestBed.inject(HttpTestingController);

    const first = service.loadMine();
    http.expectOne('/api/reservations').flush([{ id: 'r1' }]);
    await first;

    const again = service.loadMine(true);
    expect(service.listState()).toBe('ready');
    expect(service.reservationsSignal().length).toBe(1);
    http.expectOne('/api/reservations').flush([{ id: 'r1', amountPaid: 990 }]);
    await again;
    expect(service.reservationsSignal()[0].amountPaid).toBe(990);

    // O reîncărcare tăcută eșuată nu golește lista și nu arată eroare
    const failing = service.loadMine(true);
    http.expectOne('/api/reservations').error(new ProgressEvent('error'));
    await failing;
    expect(service.listState()).toBe('ready');
    expect(service.reservationsSignal().length).toBe(1);
    http.verify();
  });
});
