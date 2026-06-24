import { Injectable, signal } from '@angular/core';

export interface Reservation {
  id: number;
  clientName: string;
  cabinType: string;
  checkIn: string;
  checkOut: string;
  price: number;
  status: 'Confirmat' | 'În Așteptare' | 'Anulat';
}

@Injectable({ providedIn: 'root' })
export class ReservationService {
  reservationsSignal = signal<Reservation[]>([]);

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedData = localStorage.getItem('bookingCabinsData');
        this.reservationsSignal.set(savedData ? JSON.parse(savedData) : []);
      } catch {
        this.reservationsSignal.set([]);
      }
    }
  }

  private syncWithStorage(data: Reservation[]): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('bookingCabinsData', JSON.stringify(data));
    }
  }

  checkAvailability(cabinType: string, checkIn: string, checkOut: string): boolean {
    return !this.reservationsSignal().some(r =>
      r.cabinType === cabinType &&
      r.status !== 'Anulat' &&
      (checkIn < r.checkOut && checkOut > r.checkIn)
    );
  }

  addReservation(reservation: Omit<Reservation, 'id'>): void {
    this.reservationsSignal.update(res => {
      const newId = res.length > 0 ? Math.max(...res.map(r => r.id)) + 1 : 1;
      const newData = [...res, { ...reservation, id: newId } as Reservation];
      this.syncWithStorage(newData);
      return newData;
    });
  }

  updateReservation(updated: Reservation): void {
    this.reservationsSignal.update(res => {
      const newData = res.map(r => r.id === updated.id ? updated : r);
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
}
