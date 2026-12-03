import { Injectable, signal } from '@angular/core';

export type ReservationStatus = 'Confirmat' | 'În Așteptare' | 'Anulat';
export type PaymentStatus = 'Neachitat' | 'Avans achitat' | 'Achitat integral';

export interface Reservation {
  id: number;
  clientName: string;
  /** Contul care a făcut rezervarea. Lipsește la rezervările create de admin sau înainte ca acest câmp să existe. */
  clientEmail?: string;
  cabinType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  price: number;
  status: ReservationStatus;

  paymentStatus: PaymentStatus;
  amountPaid: number;
  paidAt?: string;
  paymentRef?: string;
}

/**
 * Ce trebuie trimis ca să creezi o rezervare.
 * Câmpurile tehnice (id, plată) și `guests` sunt opționale — le completează serviciul.
 */
export type NewReservation =
  Omit<Reservation, 'id' | 'guests' | 'paymentStatus' | 'amountPaid'> &
  Partial<Pick<Reservation, 'guests' | 'paymentStatus' | 'amountPaid'>>;

/** Procentul cerut ca avans la rezervare. */
export const DEPOSIT_RATE = 0.3;

@Injectable({ providedIn: 'root' })
export class ReservationService {
  reservationsSignal = signal<Reservation[]>([]);

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedData = localStorage.getItem('bookingCabinsData');
        const parsed: Reservation[] = savedData ? JSON.parse(savedData) : [];
        this.reservationsSignal.set(parsed.map(r => this.normalize(r)));
      } catch {
        this.reservationsSignal.set([]);
      }
    }
  }

  /** Completează câmpurile apărute ulterior, pentru înregistrările vechi. */
  private normalize(r: Reservation): Reservation {
    return {
      ...r,
      guests: r.guests ?? 2,
      paymentStatus: r.paymentStatus ?? 'Neachitat',
      amountPaid: r.amountPaid ?? 0
    };
  }

  private syncWithStorage(data: Reservation[]): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('bookingCabinsData', JSON.stringify(data));
    }
  }

  depositFor(total: number): number {
    return Math.round(total * DEPOSIT_RATE);
  }

  remainingFor(res: Reservation): number {
    return Math.max(0, res.price - (res.amountPaid ?? 0));
  }

  /**
   * Verifică dacă intervalul e liber.
   * `ignoreId` permite editarea unei rezervări fără ca ea să se blocheze singură.
   */
  checkAvailability(cabinType: string, checkIn: string, checkOut: string, ignoreId?: number | null): boolean {
    return !this.findConflict(cabinType, checkIn, checkOut, ignoreId);
  }

  /** Rezervarea care se suprapune peste interval, dacă există. */
  findConflict(cabinType: string, checkIn: string, checkOut: string, ignoreId?: number | null): Reservation | undefined {
    return this.reservationsSignal().find(r =>
      r.cabinType === cabinType &&
      r.status !== 'Anulat' &&
      (ignoreId == null || r.id !== ignoreId) &&
      (checkIn < r.checkOut && checkOut > r.checkIn)
    );
  }

  addReservation(reservation: NewReservation): Reservation {
    let created!: Reservation;

    this.reservationsSignal.update(res => {
      const newId = res.length > 0 ? Math.max(...res.map(r => r.id)) + 1 : 1;

      // Valorile implicite vin DUPĂ spread. Invers, TypeScript semnalează
      // corect că spread-ul le suprascrie oricum (TS2783).
      created = {
        ...reservation,
        id: newId,
        guests: reservation.guests ?? 2,
        paymentStatus: reservation.paymentStatus ?? 'Neachitat',
        amountPaid: reservation.amountPaid ?? 0
      };

      const newData = [...res, created];
      this.syncWithStorage(newData);
      return newData;
    });

    return created;
  }

  updateReservation(updated: Reservation): void {
    this.reservationsSignal.update(res => {
      const newData = res.map(r => r.id === updated.id ? this.normalize({ ...r, ...updated }) : r);
      this.syncWithStorage(newData);
      return newData;
    });
  }

  deleteReservation(id: number): void {
    this.reservationsSignal.update(res => {
      const newData = res.filter(r => r.id !== id);
      this.syncWithStorage(newData);
      return newData;
    });
  }

  registerPayment(id: number, amount: number, reference: string): void {
    this.reservationsSignal.update(res => {
      const newData = res.map(r => {
        if (r.id !== id) return r;

        const paid = (r.amountPaid ?? 0) + amount;
        const paymentStatus: PaymentStatus = paid >= r.price ? 'Achitat integral' : 'Avans achitat';

        return {
          ...r,
          amountPaid: paid,
          paymentStatus,
          paidAt: new Date().toISOString(),
          paymentRef: reference
        };
      });

      this.syncWithStorage(newData);
      return newData;
    });
  }
}
