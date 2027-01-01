import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

describe('/api/universes', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  const api = () => request(app.getHttpServer());
  const ferremont = {
    name: 'Ferremont',
    theme: 'fantasy',
    companions: ['fantasy'],
    rules: [{ name: 'Érudits', effects: [{ target: 'skillPoints', amount: 3 }] }],
  };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(mongo.getUri())],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('creates, reads, updates, lists and deletes a universe', async () => {
    const { body: created } = await api().post('/api/universes').send(ferremont).expect(201);
    expect(created).toEqual({
      id: expect.any(String),
      description: '',
      ...ferremont,
      rules: [{ ...ferremont.rules[0], description: '' }],
    });

    await api().get(`/api/universes/${created.id}`).expect(200, created);

    const { body: updated } = await api()
      .put(`/api/universes/${created.id}`)
      .send({ ...created, theme: 'horror', rules: [] })
      .expect(200);
    expect(updated).toMatchObject({ id: created.id, theme: 'horror', rules: [] });

    await api().get('/api/universes').expect(200, [updated]);

    await api().delete(`/api/universes/${created.id}`).expect(204);
    await api().get('/api/universes').expect(200, []);
  });

  it('lists universes in alphabetical order', async () => {
    for (const name of ['orth', 'Élysée', 'Ferremont']) {
      await api().post('/api/universes').send({ name }).expect(201);
    }

    const { body } = await api().get('/api/universes').expect(200);
    expect(body.map((universe: { name: string }) => universe.name)).toEqual(['Élysée', 'Ferremont', 'orth']);
  });

  it('rejects an invalid universe with translatable codes', async () => {
    const { body } = await api().post('/api/universes').send({ name: '' }).expect(400);

    expect(body.anomalies).toEqual([{ code: 'universe.name.required', severity: 'error' }]);
  });

  it('refuses a name already taken, whatever its case', async () => {
    await api().post('/api/universes').send({ name: 'Han Cluster' }).expect(201);

    const { body } = await api().post('/api/universes').send({ name: 'han cluster' }).expect(409);
    expect(body.anomalies).toEqual([{ code: 'universe.name.taken', severity: 'error' }]);
  });

  it.each(['000000000000000000000000', 'not-an-id'])('answers 404 for the unknown universe %s', async (id) => {
    await api().get(`/api/universes/${id}`).expect(404);
    await api().put(`/api/universes/${id}`).send(ferremont).expect(404);
    await api().delete(`/api/universes/${id}`).expect(404);
  });
});
