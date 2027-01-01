import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { rm } from 'node:fs/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { createFoundry } from './foundry-fixture.js';

describe('universe catalogue', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let foundry: string;
  let universe: string;
  const api = () => request(app.getHttpServer());
  const url = (path = '') => `/api/universes/${universe}${path}`;
  const catalogue = async () => (await api().get(url('/catalogue')).expect(200)).body;
  const names = async () => (await catalogue()).elements.map((element: { name: string }) => element.name);
  const dancer = { kind: 'hindrance', name: 'Clumsy Dancer', data: { severity: 'minor' } };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(mongo.getUri())] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    foundry = await createFoundry();
    universe = (await api().post('/api/universes').send({ name: 'Orth', companions: ['scifi'] })).body.id;
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    await rm(foundry, { recursive: true, force: true });
  });

  const importCore = () => api().post('/api/foundry/import').send({ path: foundry, sources: ['core'] }).expect(200);

  it('says which sources are not imported yet', async () => {
    expect(await catalogue()).toEqual({ elements: [], missingSources: ['core', 'scifi'] });
  });

  it('lists the imported elements', async () => {
    await importCore();

    const body = await catalogue();
    expect(body.missingSources).toEqual(['scifi']);
    expect(body.elements).toEqual([
      expect.objectContaining({ ref: 'skill:juggling', name: 'Juggling', source: 'core', banned: false }),
      expect.objectContaining({ ref: 'edge:sky-dancer', name: 'Sky Dancer', source: 'core', banned: false }),
    ]);
  });

  it('bans and allows an element, even across a new import or an edit of the universe', async () => {
    const banned = async () => (await catalogue()).elements.filter((e: { banned: boolean }) => e.banned).length;

    await api().put(url('/bans')).send({ ref: 'edge:sky-dancer', banned: true }).expect(204);
    await importCore();
    await api().put(url()).send({ name: 'Orth' }).expect(200);
    expect(await banned()).toBe(1);

    await api().put(url('/bans')).send({ ref: 'edge:sky-dancer', banned: false }).expect(204);
    expect(await banned()).toBe(0);
    await api().put(url('/bans')).send({ ref: 'nonsense', banned: true }).expect(400);
  });

  it('adds, changes and removes elements of its own', async () => {
    const { body: created } = await api().post(url('/elements')).send(dancer).expect(201);
    expect(created).toMatchObject({ id: expect.any(String), source: 'universe', key: 'clumsy-dancer' });
    expect(await names()).toContain('Clumsy Dancer');

    const { body: duplicate } = await api().post(url('/elements')).send(dancer).expect(409);
    expect(duplicate.anomalies[0].code).toBe('element.name.taken');

    const { body: renamed } = await api()
      .put(url(`/elements/${created.id}`))
      .send({ ...dancer, name: 'Two Left Feet' })
      .expect(200);
    expect(renamed).toMatchObject({ name: 'Two Left Feet', key: 'clumsy-dancer' });

    await api().delete(url(`/elements/${created.id}`)).expect(204);
    expect(await names()).not.toContain('Two Left Feet');
    await api().delete(url(`/elements/${created.id}`)).expect(404);
  });

  it('rejects an invalid element', async () => {
    const { body } = await api().post(url('/elements')).send({ kind: 'skill', name: '' }).expect(400);

    expect(body.anomalies.map((a: { code: string }) => a.code)).toContain('element.name.required');
  });

  it('keeps the elements of a universe out of the others, and deletes them with it', async () => {
    await api().post(url('/elements')).send(dancer).expect(201);
    const { body: other } = await api().post('/api/universes').send({ name: 'Other' });
    const { body } = await api().get(`/api/universes/${other.id}/catalogue`);
    expect(body.elements.map((e: { name: string }) => e.name)).not.toContain('Clumsy Dancer');

    await api().delete(url()).expect(204);
    await api().get(url('/catalogue')).expect(404);
    const { default: mongoose } = await import('mongoose');
    const connection = await mongoose.createConnection(mongo.getUri()).asPromise();
    expect(await connection.collection('elements').countDocuments({ source: 'universe' })).toBe(0);
    await connection.close();
  });
});
