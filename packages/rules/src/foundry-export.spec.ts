import { describe, expect, it } from 'vitest';
import {
  type CatalogueElement,
  type Character,
  creationBudget,
  elementRef,
  type FoundryDocument,
  newCharacter,
  type StoredElement,
  toFoundryActor,
  validateCharacter,
} from './index.js';

const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}, source: CatalogueElement['source'] = 'core'): CatalogueElement => {
  const key = name.toLowerCase().replace(/ /g, '-');
  return { kind, key, name, data, description: '', source, foundryId: key, ref: elementRef(kind, key), banned: false, versions: [source] };
};
const catalogue = [
  element('ancestry', 'Stout Folk', { grants: [{ name: 'Hardy', uuid: 'x.hardy' }] }),
  element('skill', 'Stealth', { attribute: 'agility' }),
  element('hindrance', 'Sluggish', { severity: 'either' }),
  element('edge', 'Own Edge', { category: 'Social', modifiers: [{ stat: 'parry', value: 1 }], rollModifiers: [{ trait: 'skill', key: 'stealth', value: 2, conditional: true }] }, 'universe'),
];
const abilities: StoredElement[] = [
  { source: 'core', kind: 'ability', key: 'hardy', name: 'Hardy', description: '', foundryId: 'hardy', data: { bonuses: [{ trait: 'attribute', key: 'vigor', steps: 1 }] } },
];
const change = (key: string, value: number) => ({ key, value, type: 'add' });
const effect = (name: string, key: string, value: number, disabled = false) => ({ _id: 'e', name, disabled, transfer: true, system: { changes: [change(key, value)] } });
const documents: Record<string, FoundryDocument> = {
  'stout-folk': { document: { _id: 'a', name: 'Stout Folk', type: 'ancestry', system: { grants: [{ uuid: 'x.hardy' }] } }, effects: [] },
  hardy: { document: { _id: 'h', name: 'Hardy', type: 'ability', system: {} }, effects: [effect('Hardy', 'system.attributes.vigor.die.sides', 2)] },
  stealth: { document: { _id: 's', name: 'Stealth', type: 'skill', system: { attribute: 'agility', die: { sides: 4, modifier: 0 } } }, effects: [] },
  sluggish: {
    document: { _id: 'l', name: 'Sluggish', type: 'hindrance', system: { severity: 'either', major: false } },
    effects: [effect('Sluggish (Minor)', 'system.pace', -1), effect('Sluggish (Major)', 'system.pace', -2, true)],
  },
};
const context = { budget: creationBudget([]), catalogue, abilities };

function exported(changes: Partial<Character> = {}, kind: Character['kind'] = 'pc') {
  const character: Character = {
    ...newCharacter(kind, 'Riko'),
    ancestry: 'ancestry:stoutfolk',
    skills: [{ ref: 'skill:stealth', die: 8 }],
    hindrances: [{ ref: 'hindrance:sluggish', severity: 'major' }],
    edges: ['edge:ownedge'],
    occupation: 'Guide',
    appearance: 'Tall <b>\nThin',
    ...changes,
  };
  return toFoundryActor(character, validateCharacter(character, context), context, ({ foundryId }) => documents[foundryId!]);
}
const item = (actor: ReturnType<typeof exported>['actor'], name: string) => actor.items.find((candidate) => candidate.name === name)!;

describe('export to Foundry VTT', () => {
  it('builds a player character or a non-player one', () => {
    const { actor, missing } = exported();

    expect(missing).toEqual([]);
    expect(actor).toMatchObject({ name: 'Riko', type: 'character' });
    expect(actor.system).toMatchObject({
      details: { archetype: 'Guide', appearance: '<p>Tall &lt;b&gt;</p><p>Thin</p>', species: { name: 'Stout Folk' }, currency: 500 },
    });
    expect(exported({}, 'npc').actor).toMatchObject({ type: 'npc', system: { wildcard: false } });
  });

  it('gives the items, what the ancestry grants included, with ids of their own', () => {
    const { actor } = exported();

    expect(actor.items.map(({ name }) => name)).toEqual(['Stout Folk', 'Hardy', 'Sluggish', 'Own Edge', 'Stealth', 'Unskilled Attempt']);
    expect(new Set(actor.items.map(({ _id }) => _id)).size).toBe(actor.items.length);
    expect(actor.items.every(({ _id }) => /^[a-zA-Z0-9]{16}$/.test(_id))).toBe(true);
    // Foundry ne doit pas accorder une seconde fois.
    expect(item(actor, 'Stout Folk').system['grants']).toEqual([]);
  });

  it('writes the dice without the bonuses which the effects add again', () => {
    const { actor } = exported({ attributes: { ...newCharacter('pc', '').attributes, vigor: 8 } });

    expect(actor.system['attributes']).toMatchObject({ vigor: { die: { sides: 6, modifier: 0 } }, agility: { die: { sides: 4 } } });
    expect(item(actor, 'Stealth').system['die']).toEqual({ sides: 8, modifier: 0 });
  });

  it('turns on the effects of the chosen severity', () => {
    const sluggish = item(exported().actor, 'Sluggish');

    expect(sluggish.system['major']).toBe(true);
    expect(sluggish.effects.map((e) => e['disabled'])).toEqual([true, false]);
  });

  it('makes the items of the universe and their effects', () => {
    const edge = item(exported().actor, 'Own Edge');

    expect(edge).toMatchObject({ type: 'edge', system: { swid: 'own-edge', category: 'Social' } });
    expect(edge.effects.map((e) => [e['disabled'], (e['system'] as { changes: object[] }).changes])).toEqual([
      [false, [{ key: 'system.stats.parry.value', value: 1, type: 'add', phase: 'initial' }]],
      [true, [{ key: '@Skill{Stealth}[system.die.modifier]', value: 2, type: 'add', phase: 'initial' }]],
    ]);
  });

  it('reports the imported elements whose original is not kept', () => {
    const character = { ...newCharacter('npc', 'A'), hindrances: [{ ref: 'hindrance:sluggish', severity: 'minor' as const }] };

    expect(toFoundryActor(character, validateCharacter(character, context), context, () => undefined).missing).toEqual(['Sluggish', 'Stealth']);
  });

  it('lists the progressions, and writes the sheet they lead to', () => {
    const { actor } = exported({ advances: 1, progressions: [{ type: 'attribute', targets: ['spirit'] }] });

    expect(actor.system['advances']).toEqual({
      mode: 'expanded',
      list: [{ id: 'adv00001', type: 3, notes: '<p>Âme d6</p>', sort: 1, planned: false, rank: 0 }],
    });
    expect(actor.system['attributes']).toMatchObject({ spirit: { die: { sides: 6 } } });
  });
});
