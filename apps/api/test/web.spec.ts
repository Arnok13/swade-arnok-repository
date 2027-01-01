import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

describe('serving the web application', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let webRoot: string;
  const get = (url: string) => request(app.getHttpServer()).get(url);

  beforeAll(async () => {
    webRoot = await mkdtemp(join(tmpdir(), 'web-'));
    await writeFile(join(webRoot, 'index.html'), '<app-root></app-root>');
    await writeFile(join(webRoot, 'main.js'), `// ${'x'.repeat(5000)}`);
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(mongo.getUri())] }).compile();
    app = configureApp(moduleRef.createNestApplication(), { webRoot });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    await rm(webRoot, { recursive: true, force: true });
  });

  it('serves the files, and the application for its own routes', async () => {
    await get('/main.js').expect(200);
    for (const url of ['/', '/universes/1/catalogue']) {
      expect((await get(url).expect(200)).text).toBe('<app-root></app-root>');
    }
  });

  it('keeps answering the API, including for unknown routes', async () => {
    await get('/api/health').expect(200);
    await get('/api/nothing').expect(404);
  });

  it('compresses large responses', async () => {
    const response = await get('/main.js').set('Accept-Encoding', 'gzip');

    expect(response.headers['content-encoding']).toBe('gzip');
  });
});
