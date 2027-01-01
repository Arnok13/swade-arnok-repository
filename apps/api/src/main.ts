import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

const mongoUri = process.env['MONGO_URI'] ?? 'mongodb://127.0.0.1:27017/swade-arnok-repository';
const port = Number(process.env['PORT'] ?? 3000);

const app = configureApp(await NestFactory.create(AppModule.forRoot(mongoUri)));
// Usage local uniquement : l'API n'a pas d'authentification.
await app.listen(port, '127.0.0.1');
