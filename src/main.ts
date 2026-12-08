import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { startAmbient } from './app/ambient';

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
startAmbient();
