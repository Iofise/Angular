import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { RangeSelection } from './availability-calendar.component';
import { StayChoice, StaySummaryComponent } from './stay-summary.component';
import { PaymentService } from '../services/payment.service';
import { testProviders } from '../test-utils';

describe('StaySummaryComponent', () => {
  const stay: RangeSelection = { cabin: 'Cabana A-frame', checkIn: '2030-01-10', checkOut: '2030-01-12', nights: 2, pricePerNight: 1000, total: 2000, maxGuests: 3 };

  function setup(askContact: boolean) {
    // Mesajele de eroare (ng-zorro) au animații
    TestBed.configureTestingModule({ providers: [...testProviders(), provideNoopAnimations()] });
    const fixture = TestBed.createComponent(StaySummaryComponent);
    fixture.componentRef.setInput('selection', stay);
    fixture.componentRef.setInput('askContact', askContact);
    const card = fixture.componentInstance;
    const sent: StayChoice[] = [];
    card.book.subscribe(choice => sent.push(choice));
    return { card, sent };
  }

  it('without an account: sends nothing until the name and a valid email are there', () => {
    const { card, sent } = setup(true);
    card.phone.set('0722 123 456');

    card.submit();
    card.name.set(' Ioana ');
    card.email.set('nu-e-email');
    card.submit();
    expect(sent).toEqual([]);

    card.email.set('ioana@test.ro');
    card.submit();
    expect(sent).toEqual([{ guests: 2, phone: '0722123456', choice: 'deposit', name: 'Ioana', email: 'ioana@test.ro' }]);
  });

  it('with an account: no name or email asked; a bad phone sends nothing', () => {
    const { card, sent } = setup(false);
    card.phone.set('12');
    card.submit();
    expect(sent).toEqual([]);

    card.phone.set('0722123456');
    card.submit();
    expect(sent.length).toBe(1);
  });

  it('keeps guests within the unit and falls back to paying on site when online payment is off', () => {
    const { card, sent } = setup(false);
    TestBed.inject(PaymentService).mode.set('off');
    card.guests.set(6);
    card.phone.set('0722123456');
    card.submit();
    expect(sent[0].guests).toBe(3);
    expect(sent[0].choice).toBe('onsite');
  });
});
