import { ApplicationConfig, LOCALE_ID, importProvidersFrom, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router'; // Am eliminat withHashLocation
import { routes } from './app.routes';
import { ro_RO, provideNzI18n } from 'ng-zorro-antd/i18n';
import { registerLocaleData } from '@angular/common';
import ro from '@angular/common/locales/ro';
import { FormsModule } from '@angular/forms';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';

registerLocaleData(ro);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(routes),
    provideNzI18n(ro_RO),
    { provide: LOCALE_ID, useValue: 'ro' },
    importProvidersFrom(FormsModule),
    provideAnimations(),
    provideHttpClient()
  ]
};
