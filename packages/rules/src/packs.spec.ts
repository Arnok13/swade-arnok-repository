import { describe, expect, it } from 'vitest';
import { isPackSource, parseUniverse, resolveCatalogue, type StoredElement } from './index.js';

const element = (source: StoredElement['source'], name: string): StoredElement => ({
  source,
  kind: 'edge',
  key: name.toLowerCase(),
  name,
  description: '',
  data: {},
});

describe('personal compendiums', () => {
  it('are named after their world and pack, never a path', () => {
    expect(isPackSource('world:the-after/atouts')).toBe(true);
    for (const source of ['core', 'world:etu', 'world:../etu', 'world:etu/..', 'world:etu/a/b', 'world:etu/a\\b']) {
      expect(isPackSource(source)).toBe(false);
    }
  });

  it('are chosen universe by universe', () => {
    const input = { name: 'Orth', packs: ['world:etu/atouts', 'world:etu/atouts'] };

    expect(parseUniverse(input).universe?.packs).toEqual(['world:etu/atouts']);
    expect(parseUniverse({ name: 'Orth' }).universe?.packs).toEqual([]);
    expect(parseUniverse({ name: 'Orth', packs: ['core'] }).anomalies.map(({ code }) => code)).toEqual(['universe.pack.unknown']);
  });

  it('replace the official elements, but not those of the universe', () => {
    const all = [
      element('core', 'Brave'),
      element('universe', 'Alert'),
      element('world:etu/atouts', 'Brave'),
      element('world:etu/atouts', 'Alert'),
      element('world:after/atouts', 'Scout'),
    ];
    const resolved = resolveCatalogue(all, { companions: [], packs: ['world:etu/atouts'], banned: [], versions: [] });

    expect(resolved.map(({ name, source }) => `${name} ${source}`)).toEqual(['Alert universe', 'Brave world:etu/atouts']);
    expect(resolved[1]!.versions).toEqual(['core', 'world:etu/atouts']);
  });
});
