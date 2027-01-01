import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { fileURLToPath } from 'node:url';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

// `--serve-web` : usage courant. Sans lui, l'interface vient du serveur de développement.
const serveWeb = process.argv.includes('--serve-web');
const mongoUri = process.env['MONGO_URI'] ?? 'mongodb://127.0.0.1:27017/swade-arnok-repository';
const port = Number(process.env['PORT'] ?? (serveWeb ? 4200 : 3000));
const webRoot = serveWeb ? fileURLToPath(new URL('../../web/dist/web/browser', import.meta.url)) : undefined;

const app = configureApp(await NestFactory.create(AppModule.forRoot(mongoUri)), { webRoot });
// Usage local uniquement : l'API n'a pas d'authentification.
await app.listen(port, '127.0.0.1');
if (serveWeb) console.log(`\nApplication disponible sur http://localhost:${port}\n`);
