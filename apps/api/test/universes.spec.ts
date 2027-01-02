import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { newCharacter } from '@swade-repo/rules';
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
    packs: [],
    rules: [{ name: 'Érudits', effects: [{ target: 'skillPoints', amount: 3 }] }],
  };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(mongo.getUri())],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    // Le serveur écoute une seule fois : ouvert et fermé à chaque requête, il bloquait par moments
    // l'envoi des réponses volumineuses.
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('keeps a background picture apart from the universe, and serves it', async () => {
    const { body: created } = await api().post('/api/universes').send({ name: 'Fond' }).expect(201);
    const url = `/api/universes/${created.id}`;
    // Plus lourd que la limite par défaut du serveur (100 ko).
    const image = `data:image/jpeg;base64,${'QUJD'.repeat(100_000)}`;

    await api().put(`${url}/background`).send({ image }).expect(204);
    await api().put(url).send({ name: 'Fond' }).expect(200);
    const { body: universe } = await api().get(url);
    expect(universe.background).toMatch(new RegExp(`^${url}/background\\?v=\\d+$`));

    // `fetch` plutôt que supertest : ce dernier restait par moments bloqué sur cette réponse binaire.
    const served = await fetch(`${await app.getUrl()}${universe.background}`);
    expect(served.headers.get('content-type')).toBe('image/jpeg');
    expect((await served.arrayBuffer()).byteLength).toBe(300_000);

    await api().put(`${url}/background`).send({ image: null }).expect(204);
    expect((await api().get(url)).body).not.toHaveProperty('background');
    await api().get(`${url}/background`).expect(404);
    await api().put(`${url}/background`).send({ image: 'data:image/svg+xml;base64,PHN2Zz4=' }).expect(400);
    await api().delete(url).expect(204);
  });

  it('keeps a custom logo across edits, and removes it', async () => {
    const { body: created } = await api().post('/api/universes').send({ name: 'Logo' }).expect(201);
    const url = `/api/universes/${created.id}`;
    const logo = 'data:image/png;base64,iVBORw0KGgo=';

    await api().put(`${url}/logo`).send({ logo }).expect(204);
    await api().put(url).send({ name: 'Logo' }).expect(200);
    expect((await api().get(url)).body.logo).toBe(logo);

    await api().put(`${url}/logo`).send({ logo: null }).expect(204);
    expect((await api().get(url)).body).not.toHaveProperty('logo');
    await api().delete(url).expect(204);
  });

  it.each([
    'data:image/svg+xml;base64,PHN2Zz4=',
    'https://example.org/logo.png',
    `data:image/png;base64,${'A'.repeat(95_000)}`,
    42,
  ])('refuses an unusable logo (%#)', async (logo) => {
    const { body: created } = await api().post('/api/universes').send({ name: `Logo ${String(logo).length}` }).expect(201);
    const response = await api().put(`/api/universes/${created.id}/logo`).send({ logo }).expect(400);

    expect(response.body.anomalies[0].code).toBe('universe.logo.invalid');
    await api().delete(`/api/universes/${created.id}`).expect(204);
  });

  it('creates, reads, updates, lists and deletes a universe', async () => {
    const { body: created } = await api().post('/api/universes').send(ferremont).expect(201);
    expect(created).toEqual({
      id: expect.any(String),
      description: '',
      ancestryPoints: 2,
      backgroundEdgesLater: false,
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

  describe('duplication', () => {
    const image = 'data:image/png;base64,QUJD';
    let original: string;
    const duplicate = (body: object, id = original) => api().post(`/api/universes/${id}/duplicate`).send(body);
    const catalogue = async (id: string) => (await api().get(`/api/universes/${id}/catalogue`).expect(200)).body.elements;
    const characters = async (id: string) => (await api().get(`/api/universes/${id}/characters`).expect(200)).body;

    beforeAll(async () => {
      original = (await api().post('/api/universes').send({ ...ferremont, name: 'Source', ancestryPoints: 3, backgroundEdgesLater: true })).body.id;
      const url = `/api/universes/${original}`;
      await api().put(`${url}/logo`).send({ logo: image }).expect(204);
      await api().put(`${url}/background`).send({ image }).expect(204);
      await api().post(`${url}/elements`).send({ kind: 'edge', name: 'Veilleur' }).expect(201);
      await api().put(`${url}/bans`).send({ ref: 'edge:brave', banned: true }).expect(204);
      await api().put(`${url}/versions`).send({ ref: 'edge:brave', source: 'core' }).expect(204);
      await api().post(`${url}/characters`).send({ ...newCharacter('pc', 'Riko'), portrait: image }).expect(201);
    });

    it('copies the universe, its rules, images and own elements, without the characters', async () => {
      const { body: copy } = await duplicate({ name: ' Copie ', characters: false }).expect(201);
      const { body: source } = await api().get(`/api/universes/${original}`);

      expect(copy).toEqual({ ...source, id: copy.id, name: 'Copie', background: expect.stringContaining(copy.id) });
      expect(await catalogue(copy.id)).toEqual([expect.objectContaining({ name: 'Veilleur', source: 'universe' })]);
      expect(await characters(copy.id)).toEqual([]);
      await api().get(`/api/universes/${copy.id}/background`).expect(200);
    });

    it('copies the characters on demand, and leaves the original alone', async () => {
      const { body: copy } = await duplicate({ name: 'Avec personnages', characters: true }).expect(201);
      const [riko] = await characters(copy.id);

      expect(riko.name).toBe('Riko');
      expect((await api().get(`/api/universes/${copy.id}/characters/${riko.id}`)).body.portrait).toBe(image);
      await api().delete(`/api/universes/${copy.id}`).expect(204);
      expect(await characters(original)).toHaveLength(1);
      expect(await catalogue(original)).toHaveLength(1);
    });

    it('copies the default skills', async () => {
      const skill = { kind: 'skill', name: 'Pistage', data: { attribute: 'smarts' } };
      await api().post(`/api/universes/${original}/elements`).send(skill).expect(201);
      await api().put(`/api/universes/${original}/core-skills`).send({ ref: 'skill:pistage', core: true }).expect(204);
      const { body: copy } = await duplicate({ name: 'Compétences', characters: false }).expect(201);

      const pistage = (await catalogue(copy.id)).find((element: { name: string }) => element.name === 'Pistage');
      expect(pistage.data.universeCore).toBe(true);
    });

    it('refuses a missing or taken name, and an unknown universe', async () => {
      await duplicate({ name: ' ' }).expect(400);
      await duplicate({ name: 'source' }).expect(409);
      await duplicate({ name: 'Autre' }, '000000000000000000000000').expect(404);
    });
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
