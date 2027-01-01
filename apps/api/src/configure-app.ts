import type { INestApplication } from '@nestjs/common';

/** Réglages communs au serveur et aux tests. */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  return app;
}
