import { ApplicationConfig, LOCALE_ID, importProvidersFrom, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router'; // Am eliminat withHashLocation
import { routes } from './app.routes';
import { ro_RO, provideNzI18n } from 'ng-zorro-antd/i18n';
import { registerLocaleData } from '@angular/common';
import ro from '@angular/common/locales/ro';
import { FormsModule } from '@angular/forms';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { sessionExpired } from './interceptors/session-expired';

registerLocaleData(ro);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    // „Înapoi” din galerie revine unde erai (la card), iar /galerie#dormitorul sare direct la încăpere
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })),
    provideNzI18n(ro_RO),
    { provide: LOCALE_ID, useValue: 'ro' },
    importProvidersFrom(FormsModule),
    provideAnimations(),
    provideHttpClient(withFetch(), withInterceptors([sessionExpired]))
  ]
};
