import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Paginile care depind de sesiune sau de un token din link se randează doar în browser
  { path: 'admin', renderMode: RenderMode.Client },
  { path: 'client', renderMode: RenderMode.Client },
  { path: 'forgot-password', renderMode: RenderMode.Client },
  { path: 'rezervare', renderMode: RenderMode.Client },
  { path: 'rezervare/:token', renderMode: RenderMode.Client },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
