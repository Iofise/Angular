import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import compression from 'compression';
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createApi, ensureAdmin } from './api/api';
import { CABINS } from './app/data/cabins';
import { openDb } from './api/db';
import { createMailer } from './api/mail';

// Secretele stau în .env (ignorat de git), niciodată în codul care ajunge în browser
if (existsSync('.env')) process.loadEnvFile('.env');

const browserDistFolder = join(import.meta.dirname, '../browser');

// Adresa publică a site-ului: linkuri din emailuri, robots.txt, sitemap și etichetele pentru Google și rețele sociale
const appUrl = (process.env['APP_URL'] || 'http://localhost:4200').replace(/\/+$/, '');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');

// CSS-ul, JS-ul și HTML-ul pleacă comprimate (brotli sau gzip); pozele și filmul sunt deja comprimate și trec neatinse
app.use(compression());

// În spatele unui proxy (nginx, Render etc.), rate limiting-ul are nevoie de IP-ul real al vizitatorului
const trustProxy = process.env['TRUST_PROXY'];
if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  // Conturile, panourile și formularele nu au ce căuta în rezultatele Google
  if (/^\/(admin|client|login|register|forgot-password|rezervare)(\/|$)/.test(req.path)) res.set('X-Robots-Tag', 'noindex, nofollow');
  // Adresa paginii unei rezervări fără cont e cheia ei: nu pleacă spre alte site-uri în antetul Referer
  if (req.path.startsWith('/rezervare')) res.set('Referrer-Policy', 'no-referrer');
  next();
});

/**
 * API-ul: conturi, sesiuni, roluri și rezervări (src/api).
 */
async function startApi(): Promise<express.Router> {
  if (!process.env['APP_URL']) console.warn(`[config] APP_URL lipsește: linkurile din emailuri folosesc ${appUrl}.`);

  const db = openDb(process.env['DATABASE_PATH'] || 'data/bookingcabins.db');
  const adminEmail = process.env['ADMIN_EMAIL'];
  const adminPassword = process.env['ADMIN_PASSWORD'];
  if (adminEmail && adminPassword) {
    await ensureAdmin(db, adminEmail, adminPassword)
      .then(created => created && console.info(`[config] Contul de administrator ${adminEmail} a fost creat.`))
      .catch(err => console.error(`[config] ${err.message}`));
  }

  const stripeKey = process.env['STRIPE_SECRET_KEY'];
  const stripeWebhook = process.env['STRIPE_WEBHOOK_SECRET'];
  // Cheia fără secretul webhook-ului ar încasa bani pe care site-ul nu i-ar înregistra niciodată
  if (!!stripeKey !== !!stripeWebhook) {
    console.error('[config] STRIPE_SECRET_KEY și STRIPE_WEBHOOK_SECRET trebuie setate împreună; plata cu cardul rămâne oprită.');
  }
  const stripe = stripeKey && stripeWebhook ? { secretKey: stripeKey, webhookSecret: stripeWebhook } : undefined;
  const simulatePayments = !stripeKey && !stripeWebhook && process.env['SIMULATE_PAYMENTS'] === 'true' && process.env['NODE_ENV'] !== 'production';
  console.info(`[config] Plăți: ${stripe ? 'Stripe' : simulatePayments ? 'simulate (nu se încasează bani)' : 'oprite (setează STRIPE_SECRET_KEY și STRIPE_WEBHOOK_SECRET)'}.`);

  // Calendarele din platforme: ICAL_IMPORT_CABANA_1=https://... (mai multe adrese separate prin virgulă)
  const imports = CABINS.flatMap(c =>
    (process.env[`ICAL_IMPORT_${c.slug.toUpperCase().replaceAll('-', '_')}`] ?? '').split(',').map(u => u.trim()).filter(Boolean).map(url => ({ cabinType: c.name, url })),
  );
  const icalSecret = process.env['ICAL_SECRET'] || undefined;
  if (imports.length && !icalSecret) console.warn('[config] ICAL_SECRET lipsește: calendarele se citesc din platforme, dar linkurile de export rămân oprite.');

  const router = createApi({ db, sendMail: createMailer(), appUrl, stripe, simulatePayments, ical: { secret: icalSecret, imports } });
  router.icalSync.start();
  return router;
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

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /api/\n\nSitemap: ${appUrl}/sitemap.xml\n`);
});

// Doar paginile de prezentare sunt de indexat; restul sunt conturi și formulare
app.get('/sitemap.xml', (req, res) => {
  res
    .type('application/xml')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${appUrl}/landing</loc></url>\n  <url><loc>${appUrl}/galerie</loc></url>\n</urlset>\n`);
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
    // Fișierele de build au hash în nume; pozele nu, iar una înlocuită sub același nume trebuie să ajungă la vizitatori
    setHeaders: (res, path) => {
      if (path.includes('/images/')) res.setHeader('Cache-Control', 'public, max-age=2592000');
    },
  }),
);

/** Paginile au `__APP_URL__` în adresele absolute (canonical, og:image); aici primesc domeniul din APP_URL. */
async function withAppUrl(response: Response): Promise<Response> {
  if (!response.headers.get('content-type')?.includes('text/html')) return response;
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  const html = (await response.text()).replaceAll('__APP_URL__', appUrl);
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then(async (response) =>
      response ? writeResponseToNodeResponse(await withAppUrl(response), res) : next(),
    )
    .catch(next);
});

/**
 * Adresă necunoscută: aplicația se încarcă în browser și arată pagina „nu există", dar cu statusul 404 (Google nu o indexează).
 * În locul paginii goale „Cannot GET".
 */
app.use((req, res, next) => {
  const page = join(browserDistFolder, 'index.csr.html');
  if (req.method !== 'GET' || !existsSync(page)) return next();
  res
    .status(404)
    .set('X-Robots-Tag', 'noindex')
    .type('html')
    .send(readFileSync(page, 'utf8').replaceAll('__APP_URL__', appUrl));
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
