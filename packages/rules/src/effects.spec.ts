import { describe, expect, it } from 'vitest';
import {
  type CatalogueElement,
  type Character,
  creationBudget,
  elementRef,
  newCharacter,
  parseCharacter,
  parseElement,
  type StoredElement,
  toElement,
  validateCharacter,
} from './index.js';

type Change = [string, unknown];
const effect = (name: string, changes: Change[], more: { disabled?: boolean; conditional?: boolean } = {}) => ({
  name,
  disabled: more.disabled ?? false,
  system: { conditionalEffect: more.conditional ?? false },
  changes: changes.map(([key, value]) => ({ key, value })),
});
const imported = (type: string, name: string, effects: Record<string, unknown>[]) =>
  toElement('core', { _id: 'a', type, name, system: {} }, effects)!.data;

describe('imported effects of a hindrance or an edge', () => {
  it('tags the severity variants, even disabled, without calling them conditional', () => {
    const data = imported('hindrance', 'Sluggish', [
      effect('Sluggish (Minor)', [['system.pace', '-1']]),
      effect('Sluggish (Major)', [['system.pace', '-2'], ['system.attributes.agility.die.modifier', '-2']], { disabled: true }),
    ]);

    expect(data['modifiers']).toEqual([
      { stat: 'pace', value: -1, severity: 'minor' },
      { stat: 'pace', value: -2, severity: 'major' },
    ]);
    expect(data['rollModifiers']).toEqual([{ trait: 'attribute', key: 'agility', value: -2, severity: 'major' }]);
  });

  it('reads « Very X » as the major version of X', () => {
    const data = imported('hindrance', 'Young', [
      effect('Young', [['system.bennies.max', '1']], { disabled: true }),
      effect('Very Young', [['system.bennies.max', '2']], { disabled: true }),
    ]);

    expect(data['rollModifiers']).toEqual([
      { trait: 'bennies', value: 1, severity: 'minor' },
      { trait: 'bennies', value: 2, severity: 'major' },
    ]);
  });

  it('marks as conditional what the data say so, and the other disabled effects', () => {
    const data = imported('edge', 'Odd', [
      effect('Odd', [['@Skill{Common Knowledge}[system.die.modifier]', '+2']], { conditional: true }),
      effect('Rage', [['system.stats.toughness.value', 2], ['system.stats.globalMods.attack', '1']], { disabled: true }),
    ]);

    expect(data['rollModifiers']).toEqual([
      { trait: 'skill', key: 'common-knowledge', value: 2, conditional: true },
      { trait: 'attack', value: 1, conditional: true },
    ]);
    expect(data['modifiers']).toEqual([{ stat: 'toughness', value: 2, conditional: true }]);
  });

  it('reads the other known modifiers and skips the rest', () => {
    const data = imported('hindrance', 'Frail', [
      effect('Frail', [
        ['system.stats.globalMods.trait', -1],
        ['system.stats.globalMods.vigor', -1],
        ['system.stats.globalMods.damage', -1],
        ['system.pace.running.mod', -1],
        ['system.attributes.vigor.soakBonus', -2],
        ['system.pace.running.die', -2],
        ['system.initiative.hasHesitant', 'true'],
        ['@Weapon{Fists}[system.damage]', '+1'],
      ]),
    ]);

    expect(data['rollModifiers']).toEqual([
      { trait: 'all', value: -1 },
      { trait: 'attribute', key: 'vigor', value: -1 },
      { trait: 'damage', value: -1 },
      { trait: 'running', value: -1 },
      { trait: 'soak', value: -2 },
    ]);
  });

  it('keeps ignoring the disabled effects of an ability', () => {
    const data = imported('ability', 'Keen', [
      effect('Keen', [['@Skill{Notice}[system.die.modifier]', 2]]),
      effect('Keen', [['system.stats.parry.value', 1]], { disabled: true }),
    ]);

    expect(data['rollModifiers']).toEqual([{ trait: 'skill', key: 'notice', value: 2 }]);
    expect(data).not.toHaveProperty('modifiers');
  });
});

describe('effects typed for an element of a universe', () => {
  const parse = (kind: string, data: object) => parseElement({ kind, name: 'Own', data: { severity: 'either', ...data } });

  it('are kept for a hindrance and an edge', () => {
    const data = {
      modifiers: [{ stat: 'pace', value: -2, severity: 'major' }],
      rollModifiers: [{ trait: 'skill', key: 'persuasion', value: -2, conditional: true, note: ' with strangers ' }],
    };

    expect(parse('hindrance', data).element?.data).toEqual({
      severity: 'either',
      modifiers: data.modifiers,
      rollModifiers: [{ ...data.rollModifiers[0], note: 'with strangers' }],
    });
    // Un Atout n'a pas de gravité.
    expect(parse('edge', data).element?.data['modifiers']).toEqual([{ stat: 'pace', value: -2 }]);
  });

  it.each([
    { modifiers: [{ stat: 'luck', value: 1 }] },
    { modifiers: [{ stat: 'pace', value: 0 }] },
    { rollModifiers: [{ trait: 'skill', value: 1 }] },
    { rollModifiers: [{ trait: 'attribute', key: 'luck', value: 1 }] },
    { rollModifiers: [{ trait: 'all', value: 11 }] },
    { rollModifiers: [{ trait: 'all', value: 1, note: 'x'.repeat(121) }] },
  ])('are refused when invalid: %o', (data) => {
    expect(parse('hindrance', data).anomalies.map(({ code }) => code)).toEqual(['element.effect.invalid']);
  });
});

describe('effects in play on a character', () => {
  const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}): CatalogueElement => ({
    kind,
    key: name.toLowerCase(),
    name,
    data,
    description: '',
    source: 'core',
    ref: elementRef(kind, name.toLowerCase()),
    banned: false,
    versions: ['core'],
    foundryId: name.toLowerCase(),
  });
  const sluggish = {
    severity: 'either',
    modifiers: [
      { stat: 'pace', value: -1, severity: 'minor' },
      { stat: 'pace', value: -2, severity: 'major' },
      { stat: 'parry', value: -1, conditional: true, note: 'in the dark' },
    ],
    rollModifiers: [{ trait: 'skill', key: 'athletics', value: -2, severity: 'major' }],
  };
  const catalogue = [
    element('hindrance', 'Sluggish', sluggish),
    element('ancestry', 'Slowfolk', { grants: [{ name: 'Sluggish (Major)' }] }),
    element('ancestry', 'Keenfolk', { grants: [{ name: 'Keen', uuid: 'x.id-keen' }], rollModifiers: [{ trait: 'skill', key: 'notice', value: 2 }] }),
  ];
  const abilities: StoredElement[] = [
    { source: 'core', kind: 'ability', key: 'keen', name: 'Keen', description: '', foundryId: 'id-keen', data: { rollModifiers: [{ trait: 'skill', key: 'notice', value: 2 }] } },
  ];
  const context = { budget: creationBudget([]), catalogue, abilities };
  const check = (changes: Partial<Character>) => validateCharacter({ ...newCharacter('npc', 'A'), ...changes }, context);
  const held = (severity: 'minor' | 'major') => check({ hindrances: [{ ref: 'hindrance:sluggish', severity }] });

  it('follow the chosen severity', () => {
    expect(held('minor').stats.pace).toBe(5);
    expect(held('major').stats.pace).toBe(4);
    expect(held('minor').effects.map(({ trait }) => trait)).toEqual(['pace', 'parry']);
  });

  it('name their source, and leave the conditional ones out of the statistics', () => {
    const result = held('major');

    expect(result.stats.parry).toBe(2);
    expect(result.effects).toEqual([
      { trait: 'pace', value: -2, conditional: false, source: 'Sluggish' },
      { trait: 'parry', value: -1, conditional: true, note: 'in the dark', source: 'Sluggish' },
      { trait: 'skill', key: 'athletics', value: -2, conditional: false, source: 'Sluggish' },
    ]);
  });

  it('take the severity named by the ancestry which grants the hindrance', () => {
    expect(check({ ancestry: 'ancestry:slowfolk' }).stats.pace).toBe(4);
  });

  it('count once what an ancestry repeats from its ability', () => {
    expect(check({ ancestry: 'ancestry:keenfolk' }).effects).toEqual([
      { trait: 'skill', key: 'notice', value: 2, conditional: false, source: 'Keen' },
    ]);
  });
});

describe('running die', () => {
  const slow = (steps: number, mod = 0) => {
    const data = imported('hindrance', 'Heavy', [effect('Heavy', [['system.pace.running.die', steps * 2], ['system.pace.running.mod', mod]])]);
    const element: CatalogueElement = { kind: 'hindrance', key: 'heavy', name: 'Heavy', data: { ...data, severity: 'either' }, description: '', source: 'core', ref: 'hindrance:heavy', banned: false, versions: ['core'] };
    const context = { budget: creationBudget([]), catalogue: [element], abilities: [] };
    return validateCharacter({ ...newCharacter('npc', 'A'), hindrances: [{ ref: 'hindrance:heavy', severity: 'minor' }] }, context).running;
  };

  it('is a d6, changed by whole die types', () => {
    expect(validateCharacter(newCharacter('npc', 'A'), { budget: creationBudget([]), catalogue: [], abilities: [] }).running).toEqual({ sides: 6, modifier: 0 });
    expect(slow(1)).toEqual({ sides: 8, modifier: 0 });
    expect(slow(-1)).toEqual({ sides: 4, modifier: 0 });
  });

  it('goes below d4 with a penalty, running modifiers included', () => {
    expect(slow(-2)).toEqual({ sides: 4, modifier: -1 });
    expect(slow(-1, -1)).toEqual({ sides: 4, modifier: -1 });
  });
});

describe('player of a character', () => {
  it('is optional, and absent from older sheets', () => {
    const { player: _player, ...old } = newCharacter('pc', 'A');

    expect(parseCharacter(old).character?.player).toBe('');
    expect(parseCharacter({ ...old, player: ' Léa ' }).character?.player).toBe('Léa');
  });
});
