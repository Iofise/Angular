import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

/**
 * Trimite vizitatorul în panoul potrivit rolului. E doar pentru navigare:
 * datele din panouri le dă serverul, care verifică sesiunea și rolul la fiecare cerere.
 */
export const authGuard: CanActivateFn = async (route, state) => {
  const router = inject(Router);
  const auth = inject(AuthService);

  // Pe server nu există sesiunea vizitatorului; panourile se randează doar în browser (app.routes.server.ts)
  if (typeof window === 'undefined') return true;

  const user = await auth.loadUser(true);
  if (!user) return router.createUrlTree(['/login'], { queryParams: route.queryParams });

  if (state.url.startsWith('/admin') && user.role !== 'admin') return router.createUrlTree(['/client']);
  if (state.url.startsWith('/client') && user.role !== 'client') return router.createUrlTree(['/admin']);

  return true;
};
