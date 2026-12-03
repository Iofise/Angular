import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../services/auth.service';

/**
 * Un 401 la o cerere făcută cu un cont deschis înseamnă că sesiunea nu mai e valabilă pe server:
 * golim contul și trimitem vizitatorul la login, în loc să-i arătăm doar o eroare.
 */
export const sessionExpired: HttpInterceptorFn = (req, next) => {
  // AuthService se ia abia la eroare: el însuși face o cerere din constructor, iar luat aici ar crea o dependență circulară
  const injector = inject(Injector);

  return next(req).pipe(
    catchError(err => {
      // Parola greșită la login și sondajul GET /auth/me (garda) dau 401 în mod normal
      const expected = req.url === '/api/auth/login' || (req.method === 'GET' && req.url === '/api/auth/me');
      if (err instanceof HttpErrorResponse && err.status === 401 && !expected) {
        injector.get(AuthService).sessionExpired();
      }
      return throwError(() => err);
    }),
  );
};
