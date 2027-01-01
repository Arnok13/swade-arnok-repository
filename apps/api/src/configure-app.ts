import type { INestApplication } from '@nestjs/common';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { join } from 'node:path';

const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];

/** Réglages communs au serveur et aux tests. `webRoot` : application compilée à servir. */
export function configureApp(app: INestApplication, { webRoot }: { webRoot?: string } = {}): INestApplication {
  app.use(localOnly);
  app.use(compression());
  // Au-delà des 100 ko par défaut : les images d'univers voyagent en JSON.
  app.use(express.json({ limit: '2mb' }));
  if (webRoot) {
    app.use(express.static(webRoot));
    app.use(applicationPage(join(webRoot, 'index.html')));
  }
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  return app;
}

/** Les routes d'Angular (ni fichier, ni API) renvoient la page de l'application. */
function applicationPage(index: string) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (request.method === 'GET' && !request.path.startsWith('/api/') && !request.path.includes('.')) {
      response.sendFile(index);
    } else {
      next();
    }
  };
}

/**
 * L'API n'a pas d'authentification : on écarte les autres noms d'hôte (DNS rebinding)
 * et les corps non JSON, seuls envois qu'un site tiers peut faire sans accord CORS.
 */
function localOnly(request: Request, response: Response, next: NextFunction): void {
  if (!LOCAL_HOSTS.includes(request.hostname)) {
    response.sendStatus(403);
  } else if (['POST', 'PUT', 'PATCH'].includes(request.method) && !request.is('application/json')) {
    response.sendStatus(415);
  } else {
    next();
  }
}
