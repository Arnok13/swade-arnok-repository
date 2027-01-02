import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { rm, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { createFoundry, writeModule, writeWorld } from './foundry-fixture.js';

describe('Foundry import', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let foundry: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(mongo.getUri())] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    foundry = await createFoundry();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    await rm(foundry, { recursive: true, force: true });
  });

  const core = { source: 'core', title: 'Core', version: '1.2.3' };

  it('finds the known modules from the user data folder or its Data folder', async () => {
    for (const path of [foundry, join(foundry, 'Data'), `"${foundry}"`]) {
      const { body } = await api().post('/api/foundry/scan').send({ path }).expect(200);
      expect(body).toEqual({ dataPath: join(foundry, 'Data'), modules: [core], packs: [] });
    }
  });

  it('follows the data path declared in the Foundry options', async () => {
    const appData = join(foundry, 'appdata');
    await mkdir(join(appData, 'Config'), { recursive: true });
    await writeFile(join(appData, 'Config', 'options.json'), JSON.stringify({ dataPath: foundry }));

    const { body } = await api().post('/api/foundry/scan').send({ path: appData }).expect(200);
    expect(body.modules).toEqual([core]);
  });

  it('imports the creation elements, and replaces them on a new import', async () => {
    for (let run = 0; run < 2; run++) {
      const { body } = await api()
        .post('/api/foundry/import')
        .send({ path: foundry, sources: ['core'] })
        .expect(200);
      expect(body).toEqual([{ ...core, importedAt: expect.any(String), counts: { edge: 1, skill: 1 } }]);
    }

    const { body } = await api().get('/api/foundry/imported').expect(200);
    expect(body).toHaveLength(1);
    expect(body[0].counts).toEqual({ edge: 1, skill: 1 });
  });

  it.each([
    ['/api/foundry/scan', {}, 'foundry.path.required'],
    ['/api/foundry/scan', { path: join('no', 'such', 'folder') }, 'foundry.path.invalid'],
    ['/api/foundry/import', { path: 'x', sources: [] }, 'foundry.source.required'],
    ['/api/foundry/import', { path: 'x', sources: ['horror'] }, 'foundry.source.required'],
  ])('rejects %s %o', async (url, payload, code) => {
    const { body } = await api().post(url).send(payload).expect(400);

    expect(body.anomalies).toEqual([{ code, severity: 'error' }]);
  });

  it('reads the bonuses carried by the effects of the compendiums', async () => {
    const other = await createFoundry();
    await writeModule(other, 'swade-scifi-companion', 'SF', [{ _id: 'anc0', name: 'Floaters', type: 'ancestry', system: {} }], {
      anc0: [{ changes: [{ key: 'system.attributes.vigor.die.sides', value: 2, mode: 2 }] }],
    });
    await api().post('/api/foundry/import').send({ path: other, sources: ['scifi'] }).expect(200);

    const { body: universe } = await api().post('/api/universes').send({ name: 'Floating', companions: ['scifi'] });
    const { body } = await api().get(`/api/universes/${universe.id}/catalogue`);
    const floaters = body.elements.find((element: { name: string }) => element.name === 'Floaters');
    expect(floaters).toMatchObject({
      foundryId: 'anc0',
      data: { bonuses: [{ trait: 'attribute', key: 'vigor', steps: 1 }] },
    });
    await rm(other, { recursive: true, force: true });
  });

  it('reads the cost of the ancestral abilities from the rules journal', async () => {
    const other = await createFoundry();
    await writeModule(
      other,
      'swade-fantasy-companion',
      'Fantasy',
      [{ _id: 'abc123', name: 'Thick Hide', type: 'ability', system: {} }],
      {},
      ['<h2>Positive Ancestral Abilities</h2><table><tr><td>2</td><td><strong>Thick Hide (3):</strong> Text.</td></tr></table>'],
    );
    await api().post('/api/foundry/import').send({ path: other, sources: ['fantasy'] }).expect(200);
    const universe = (await api().post('/api/universes').send({ name: 'Costs', companions: ['fantasy'] })).body.id;

    const { body } = await api().get(`/api/universes/${universe}/catalogue`).expect(200);

    expect(body.abilities).toEqual([expect.objectContaining({ name: 'Thick Hide', data: expect.objectContaining({ values: [2], max: 3 }) })]);
  });

  it('imports the chosen compendiums of a world, for the universes which ask for them', async () => {
    const other = await createFoundry();
    await writeWorld(other, 'my-world', 'My World', {
      talents: [
        { _id: 'w1', name: 'Rope Dancer', type: 'edge', system: {} },
        { _id: 'w2', name: '#[CF_tempEntity]', type: 'skill', system: {} },
      ],
      gear: [{ _id: 'w3', name: 'Rope', type: 'gear', system: {} }],
    });
    const source = 'world:my-world/talents';
    const pack = { source, world: 'My World', title: 'TALENTS', counts: { edge: 1 } };

    const scan = await api().post('/api/foundry/scan').send({ path: other }).expect(200);
    expect(scan.body.packs).toEqual([pack]);

    const imported = await api().post('/api/foundry/import').send({ path: other, sources: [source] }).expect(200);
    expect(imported.body).toEqual([{ ...pack, version: '', importedAt: expect.any(String) }]);

    const catalogue = async (packs: string[], name: string) => {
      const { body } = await api().post('/api/universes').send({ name, packs }).expect(201);
      return (await api().get(`/api/universes/${body.id}/catalogue`)).body;
    };
    const names = ({ elements }: { elements: { name: string }[] }) => elements.map((element) => element.name);

    expect(names(await catalogue([], 'Without'))).not.toContain('Rope Dancer');
    const chosen = await catalogue([source], 'With');
    expect(names(chosen)).toContain('Rope Dancer');
    expect(chosen.packs).toEqual([{ source, world: 'My World', title: 'TALENTS' }]);
    expect((await catalogue(['world:gone/talents'], 'Gone')).missingSources).toContain('world:gone/talents');
    await rm(other, { recursive: true, force: true });
  });

  it('refuses a compendium which the world does not declare', async () => {
    const { body } = await api().post('/api/foundry/import').send({ path: foundry, sources: ['world:none/talents'] }).expect(400);

    expect(body.anomalies[0].code).toBe('foundry.module.missing');
  });

  it('refuses a source whose module is not installed', async () => {
    const { body } = await api().post('/api/foundry/import').send({ path: foundry, sources: ['fantasy'] }).expect(400);

    expect(body.anomalies[0].code).toBe('foundry.module.missing');
  });

  // L'API lit des dossiers locaux : un site tiers ne doit pas pouvoir la piloter depuis le navigateur.
  it('refuses form posts and foreign host names', async () => {
    await api().post('/api/foundry/scan').type('form').send({ path: foundry }).expect(415);
    await api().get('/api/universes').set('Host', 'evil.example').expect(403);
    await api().get('/api/universes').set('Host', 'localhost:4200').expect(200);
  });
});
