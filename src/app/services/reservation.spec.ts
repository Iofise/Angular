import { TestBed } from '@angular/core/testing';

// Importam SERVICIUL real, nu doar interfața
import { ReservationService } from './reservation';

describe('ReservationService', () => {
  let service: ReservationService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    // Injectam serviciul, nu interfața!
    service = TestBed.inject(ReservationService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
