import { HttpErrorResponse } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';

import { tr } from '../i18n/i18n';

export type Result<T> =
  | { success: true; data: T }
  | { success: false; status: number; message: string };

/** Rulează o cerere către API și întoarce datele sau mesajul de eroare al serverului, gata de afișat. */
export async function request<T>(call: Observable<T>): Promise<Result<T>> {
  try {
    return { success: true, data: await firstValueFrom(call) };
  } catch (err) {
    const status = err instanceof HttpErrorResponse ? err.status : 0;
    const serverMessage = err instanceof HttpErrorResponse ? err.error?.message : undefined;

    if (status === 0) {
      return { success: false, status, message: tr('Nu ne-am putut conecta la server. Verifică conexiunea și încearcă din nou.') };
    }
    return { success: false, status, message: typeof serverMessage === 'string' ? serverMessage : tr('A apărut o eroare. Încearcă din nou.') };
  }
}
