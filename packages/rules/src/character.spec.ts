import { checkRequirements } from './requirements.js';
import { describe, expect, it } from 'vitest';
import {
  type CatalogueElement,
  changeAncestry,
  creationBudget,
  elementRef,
  newCharacter,
  parseCharacter,
  rankOfAdvances,
  type StoredElement,
  validateCharacter,
} from './index.js';

const element = (kind: CatalogueElement['kind'], key: string, data: Record<string, unknown> = {}, more: Partial<CatalogueElement> = {}): CatalogueElement => ({
  kind, key, name: key, data, description: '', source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'], ...more,
});
const catalogue = [
  element('skill', 'stealth', { attribute: 'agility' }),
  element('skill', 'faith', { attribute: 'spirit' }),
  element('ancestry', 'folk'),
  element('ancestry', 'sprite', { bonuses: [{ trait: 'attribute', key: 'agility', steps: 1 }, { trait: 'skill', key: 'faith', steps: 1 }] }),
  element('edge', 'wizard-fc', { isArcaneBackground: true }, { name: 'Wizard', description: '<li>Starting Powers: Spark and one other power.</li><li>Available Powers: gust.</li>' }),
  element('edge', 'study', { requirements: [{ type: 'edge', selector: 'arcane-background-wizard' }] }),
  element('power', 'spark', { rank: 'Novice' }, { name: 'Spark' }),
  element('power', 'gust', { rank: 'Novice' }, { name: 'Gust' }),
];
const context = { budget: creationBudget([]), catalogue, abilities: [] as StoredElement[] };

describe('what the wizard needs to know', () => {
  it('matches « Arcane Background (X) » with the class edge named X', () => {
    const character = { ...newCharacter('pc', 'A'), edges: ['edge:wizardfc', 'edge:study'] };

    expect(validateCharacter(character, context).anomalies.map((a) => a.code)).not.toContain('requirement.edge');
  });

  it('gives the free starting die of every skill, and what the character holds', () => {
    const result = validateCharacter({ ...newCharacter('pc', 'A'), ancestry: 'ancestry:sprite' }, context);

    expect(result.starts).toEqual({ attributes: { agility: 6, smarts: 4, spirit: 4, strength: 4, vigor: 4 }, skills: { 'skill:stealth': 4, 'skill:faith': 4 } });
    expect(result.holdings.attributes['agility']).toBe(4);
  });

  it('lists the powers which may be chosen', () => {
    const result = validateCharacter({ ...newCharacter('pc', 'A'), edges: ['edge:wizardfc'] }, context);

    expect(result.powers.available).toEqual(['power:gust', 'power:spark']);
    expect(validateCharacter(newCharacter('pc', 'A'), context).powers.available).toBeUndefined();
  });
});

describe('changeAncestry', () => {
  it('keeps the steps bought when the starting dice move', () => {
    const before = { ...newCharacter('pc', 'A'), ancestry: 'ancestry:folk', attributes: { ...newCharacter('pc', '').attributes, agility: 8 }, skills: [{ ref: 'skill:faith', die: 6 }] };

    const sprite = changeAncestry(before, 'ancestry:sprite', context);
    expect(sprite.attributes.agility).toBe(10);
    expect(sprite.skills).toEqual([{ ref: 'skill:faith', die: 8 }]);

    const back = changeAncestry(sprite, 'ancestry:folk', context);
    expect(back.attributes.agility).toBe(8);
    expect(back.skills).toEqual([{ ref: 'skill:faith', die: 6 }]);
  });

  it('drops the heritage choice with the ancestry', () => {
    expect(changeAncestry({ ...newCharacter('pc', 'A'), heritage: 'edge' }, 'ancestry:folk', context).heritage).toBeUndefined();
  });
});

describe('parseCharacter', () => {
  it('accepts a complete character and ignores unknown fields', () => {
    const character = { ...newCharacter('npc', 'Guard'), ancestry: 'ancestry:folk', skills: [{ ref: 'skill:faith', die: 6 }] };

    expect(parseCharacter({ ...character, hacked: true })).toEqual({ character, anomalies: [] });
  });

  it.each([
    [{ name: ' ' }, 'character.name.required'],
    [{ name: 'x'.repeat(81) }, 'character.name.too-long'],
    [{ kind: 'monster' }, 'character.invalid'],
    [{ advances: -1 }, 'character.invalid'],
    [{ attributes: { agility: 5 } }, 'character.invalid'],
    [{ skills: [{ ref: 'nope', die: 4 }] }, 'character.invalid'],
    [{ hindrances: [{ ref: 'hindrance:x', severity: 'huge' }] }, 'character.invalid'],
    [{ edges: 'all' }, 'character.invalid'],
  ])('rejects %j', (change, code) => {
    const { character, anomalies } = parseCharacter({ ...newCharacter('pc', 'A'), ...change });

    expect(character).toBeUndefined();
    expect(anomalies.map((a) => a.code)).toContain(code);
  });
});

describe('advances', () => {
  it.each([[0, 0], [3, 0], [4, 1], [11, 2], [12, 3], [16, 4], [40, 4]])('%i advances give rank %i', (advances, rank) => {
    expect(rankOfAdvances(advances)).toBe(rank);
  });

  it('decide the rank, whatever was sent', () => {
    expect(parseCharacter({ ...newCharacter('pc', 'A'), advances: 9, rank: 0 }).character).toMatchObject({ advances: 9, rank: 2 });
  });

  it('are deduced from the rank of an older sheet', () => {
    const { advances: _none, ...old } = newCharacter('pc', 'A');

    expect(parseCharacter({ ...old, rank: 2 }).character).toMatchObject({ advances: 8, rank: 2 });
  });
});

describe('requirements written as free text', () => {
  const edge = (key: string, label: string) => element('edge', key, { requirements: [{ type: 'other', label, combinator: 'and' }] });
  const all = [...catalogue, edge('any', 'Arcane Background (Any)'), edge('list', 'Arcane Background (Druid, Wizard)'), edge('other-list', 'Arcane Background (Bard)'), edge('story', 'A dark past')];
  const errors = (edges: string[]) =>
    validateCharacter({ ...newCharacter('pc', 'A'), edges }, { ...context, catalogue: all })
      .anomalies.filter((a) => a.code.startsWith('requirement.')).map((a) => `${a.params!['name']}:${a.severity}`);

  it('refuses an arcane requirement without any arcane background', () => {
    expect(errors(['edge:any', 'edge:list'])).toEqual(['any:error', 'list:error']);
  });

  it('accepts the arcane background named in the list', () => {
    expect(errors(['edge:wizardfc', 'edge:any', 'edge:list', 'edge:otherlist'])).toEqual(['other-list:error']);
  });

  it('leaves other texts to the game master', () => {
    expect(errors(['edge:story'])).toEqual(['story:warning']);
  });
});

describe('requirements with a skill filed as an edge', () => {
  const favoured = element('edge', 'foe', {
    requirements: [
      { type: 'edge', selector: 'stealth', value: 6, combinator: 'or' },
      { type: 'skill', selector: 'faith', value: 6, combinator: 'or' },
    ],
  });
  const codes = (skills: ReadonlyMap<string, number>) =>
    checkRequirements(
      favoured as never,
      { rank: 0, attributes: {}, skills, edges: [], hindrances: [], powers: [] },
      new Map([...catalogue, favoured].map((e) => [e.ref, e])) as never,
      true,
    ).map((a) => a.code);

  it('reads it as the skill', () => {
    expect(codes(new Map())).toEqual(['requirement.any']);
    expect(codes(new Map([['skill:stealth', 6]]))).toEqual([]);
  });
});
