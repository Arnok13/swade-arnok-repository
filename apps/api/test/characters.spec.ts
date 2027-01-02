import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { newCharacter } from '@swade-repo/rules';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { createFoundry } from './foundry-fixture.js';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

describe('characters', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let universe: string;
  const api = () => request(app.getHttpServer());
  const url = (path = '') => `/api/universes/${universe}/characters${path}`;
  const add = (body: object) => api().post(url()).send(body);
  const list = async () => (await api().get(url()).expect(200)).body;
  const own = (body: object) => api().post(`/api/universes/${universe}/elements`).send(body).expect(201);

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(mongo.getUri())] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    universe = (await api().post('/api/universes').send({ name: 'Orth' })).body.id;
    await own({ kind: 'ancestry', name: 'Folk', data: { grants: [{ name: 'Adaptable', cost: 2 }] } });
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  let id: string;

  it('saves a character, even non conforming, and reads it back', async () => {
    const created = (await add({ ...newCharacter('pc', ' Riko '), ancestry: 'ancestry:folk' }).expect(201)).body;
    id = created.id;

    const read = (await api().get(url(`/${id}`)).expect(200)).body;
    expect(read).toEqual({ id, ...newCharacter('pc', 'Riko'), ancestry: 'ancestry:folk' });
  });

  it('refuses an unreadable character', async () => {
    const response = await add(newCharacter('pc', '')).expect(400);

    expect(response.body.anomalies).toEqual([{ code: 'character.name.required', severity: 'error' }]);
  });

  it('lists the characters with their conformity', async () => {
    await add(newCharacter('npc', 'Guard')).expect(201);

    expect(await list()).toEqual([
      expect.objectContaining({ name: 'Guard', kind: 'npc', status: 'compliant' }),
      { id, name: 'Riko', kind: 'pc', rank: 0, ancestry: 'Folk', status: 'incomplete' },
    ]);
  });

  it('checks them again when the rules of the universe change', async () => {
    await api().put(`/api/universes/${universe}/bans`).send({ ref: 'ancestry:folk', banned: true }).expect(204);

    expect((await list()).find((c: { id: string }) => c.id === id).status).toBe('non-compliant');
  });

  it('updates and deletes', async () => {
    await api().put(url(`/${id}`)).send(newCharacter('pc', 'Reg')).expect(200);
    expect((await list()).map((c: { name: string }) => c.name)).toEqual(['Guard', 'Reg']);

    await api().delete(url(`/${id}`)).expect(204);
    await api().get(url(`/${id}`)).expect(404);
  });

  it('does not reach a character through another universe, and deletes them with their universe', async () => {
    const other = (await api().post('/api/universes').send({ name: 'Other' })).body.id;
    const [guard] = await list();
    await api().get(`/api/universes/${other}/characters/${guard.id}`).expect(404);
    await api().get(`/api/universes/nope/characters`).expect(404);

    await api().delete(`/api/universes/${universe}`).expect(204);
    await api().get(url()).expect(404);
  });
});

describe('composed ancestries', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(mongo.getUri())] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('must total what the universe expects', async () => {
    const universe = (await api().post('/api/universes').send({ name: 'Points', ancestryPoints: 4 }).expect(201)).body;
    const add = (cost: number) => api().post(`/api/universes/${universe.id}/elements`).send({ kind: 'ancestry', name: `A${cost}`, data: { grants: [{ name: 'Wings', cost }] } });

    expect(universe.ancestryPoints).toBe(4);
    const refused = await add(2).expect(400);
    expect(refused.body.anomalies).toEqual([{ code: 'element.ancestry.points', severity: 'error' }]);
    const created = await add(4).expect(201);
    await api().put(`/api/universes/${universe.id}/elements/${created.body.id}`).send({ name: 'A4', data: { grants: [] } }).expect(400);
  });
});

describe('export of a character to Foundry VTT', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let foundry: string;
  let universe: string;
  const api = () => request(app.getHttpServer());
  const save = async (body: object) => (await api().post(`/api/universes/${universe}/characters`).send(body).expect(201)).body.id;
  const download = (id: string) => api().get(`/api/universes/${universe}/characters/${id}/foundry`);

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(mongo.getUri())] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    foundry = await createFoundry();
    await api().post('/api/foundry/import').send({ path: foundry, sources: ['core'] }).expect(200);
    universe = (await api().post('/api/universes').send({ name: 'Export' })).body.id;
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    await rm(foundry, { recursive: true, force: true });
  });

  it('downloads an actor with the original items', async () => {
    const id = await save({ ...newCharacter('npc', 'Élie la Rouge'), edges: ['edge:skydancer'] });

    const response = await download(id).expect(200);

    expect(response.headers['content-disposition']).toBe('attachment; filename=elie-la-rouge.json');
    expect(response.body).toMatchObject({ name: 'Élie la Rouge', type: 'npc' });
    expect(response.body.items.map((item: { name: string }) => item.name)).toContain('Sky Dancer');
  });

  it('gives the Torgan Stat Bloc, translated by the local lexicon when there is one', async () => {
    const id = await save({ ...newCharacter('npc', 'Reg'), wildcard: true, edges: ['edge:skydancer'] });
    const bloc = () => api().get(`/api/universes/${universe}/characters/${id}/stat-bloc`).expect(200);

    process.env['STAT_BLOC_LEXICON'] = join(foundry, 'absent.json');
    expect((await bloc()).body.text).toContain('(J) Reg');

    const lexicon = join(foundry, 'lexicon.json');
    await writeFile(lexicon, JSON.stringify({ edges: { 'sky dancer': 'Danseur du ciel' } }));
    process.env['STAT_BLOC_LEXICON'] = lexicon;
    expect((await bloc()).body.html).toContain('Danseur du ciel');
    delete process.env['STAT_BLOC_LEXICON'];
  });

  it('refuses an unfinished player character', async () => {
    const response = await download(await save(newCharacter('pc', 'Riko'))).expect(409);

    expect(response.body.anomalies).toEqual([{ code: 'export.not-allowed', severity: 'error' }]);
  });
});
