import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { startCursorTrail } from './app/cursor-trail';

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
startCursorTrail();
