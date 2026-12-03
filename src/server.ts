import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { createApi, ensureAdmin } from './api/api';
import { openDb } from './api/db';
import { createMailer } from './api/mail';

// Secretele stau în .env (ignorat de git), niciodată în codul care ajunge în browser
if (existsSync('.env')) process.loadEnvFile('.env');

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');

// În spatele unui proxy (nginx, Render etc.), rate limiting-ul are nevoie de IP-ul real al vizitatorului
const trustProxy = process.env['TRUST_PROXY'];
if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
});

/**
 * API-ul: conturi, sesiuni, roluri și rezervări (src/api).
 */
async function startApi(): Promise<express.Router> {
  const appUrl = process.env['APP_URL'] || 'http://localhost:4200';
  if (!process.env['APP_URL']) console.warn(`[config] APP_URL lipsește: linkurile din emailuri folosesc ${appUrl}.`);

  const db = openDb(process.env['DATABASE_PATH'] || 'data/bookingcabins.db');
  const adminEmail = process.env['ADMIN_EMAIL'];
  const adminPassword = process.env['ADMIN_PASSWORD'];
  if (adminEmail && adminPassword) {
    await ensureAdmin(db, adminEmail, adminPassword)
      .then(created => created && console.info(`[config] Contul de administrator ${adminEmail} a fost creat.`))
      .catch(err => console.error(`[config] ${err.message}`));
  }

  return createApi({ db, sendMail: createMailer(), appUrl });
}

// Baza se deschide la pornire sau la prima cerere /api, nu la import:
// `ng build` importă acest fișier în mai multe procese pentru prerender, care ar deschide baza în paralel
let api: Promise<express.Router> | undefined;
function ensureApi(): Promise<express.Router> {
  return (api ??= startApi().catch(err => {
    api = undefined; // o eroare trecătoare (ex. disc plin) nu blochează API-ul până la repornire
    throw err;
  }));
}

app.use('/api', (req, res, next) => {
  ensureApi().then(router => router(req, res, next), next);
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Orice eroare scăpată mai sus: doar un mesaj generic, fără stack trace (care ar apărea fără NODE_ENV=production).
 */
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).type('text/plain; charset=utf-8').send('A apărut o eroare pe server. Încearcă din nou.');
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  ensureApi().catch(err => console.error('[api] Pornirea a eșuat; se reîncearcă la prima cerere:', err));
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
