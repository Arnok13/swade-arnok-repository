import { ClassicLevel } from 'classic-level';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Fausse installation Foundry, au contenu entièrement inventé. */
export async function createFoundry(edges = ['Sky Dancer']): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'foundry-'));
  await writeModule(root, 'swade-core-rules', 'Core', [
    ...edges.map((name, index) => ({ _id: `edge${index}`, name, type: 'edge', system: {} })),
    { _id: 'skill0', name: 'Juggling', type: 'skill', system: { attribute: 'agility' } },
    { _id: 'gun', name: 'Blaster', type: 'weapon', system: {} },
  ]);
  await writeModule(root, 'unrelated-module', 'Other', []);
  return root;
}

export async function writeModule(
  root: string,
  id: string,
  title: string,
  items: ({ _id: string } & Record<string, unknown>)[],
  effects: Record<string, object[]> = {},
) {
  const directory = join(root, 'Data', 'modules', id);
  await mkdir(join(directory, 'packs'), { recursive: true });
  await writeFile(
    join(directory, 'module.json'),
    JSON.stringify({ id, title, version: '1.2.3', packs: [{ name: 'items', type: 'Item', path: 'packs/items' }] }),
  );
  const db = new ClassicLevel<string, object>(join(directory, 'packs', 'items'), { valueEncoding: 'json' });
  for (const item of items) await db.put(`!items!${item._id}`, item);
  await db.put('!folders!f', { name: 'Folder' });
  for (const [item, list] of Object.entries(effects)) {
    for (const [index, effect] of list.entries()) await db.put(`!items.effects!${item}.${index}`, effect);
  }
  await db.close();
}
