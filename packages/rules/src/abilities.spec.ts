import { describe, expect, it } from 'vitest';
import {
  applyAbilityValues,
  type CatalogueElement,
  type Character,
  creationBudget,
  elementRef,
  type GameElement,
  newCharacter,
  parseAbilityValues,
  parseCharacter,
  parseElement,
  type StoredElement,
  toElement,
  validateCharacter,
} from './index.js';

// Contenu entièrement inventé.
const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}, more: Partial<CatalogueElement> = {}): CatalogueElement => {
  const key = name.toLowerCase().replace(/[^a-z]+/g, '-');
  return { kind, key, name, data, description: '', source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'], foundryId: key, ...more };
};
const ability = (name: string, data: Record<string, unknown>): StoredElement => ({ source: 'core', kind: 'ability', key: name.toLowerCase(), name, description: '', foundryId: `id-${name.toLowerCase()}`, data });

const catalogue = [
  element('skill', 'Fighting', { attribute: 'agility' }),
  element('edge', 'Wall Stance', { modifiers: [{ stat: 'parry', value: 1 }] }),
  element('hindrance', 'Lame', { severity: 'either', modifiers: [{ stat: 'pace', value: -1 }] }),
  element('ancestry', 'Stout', { grants: [{ name: 'Short Legs', uuid: 'x.id-shortlegs' }], modifiers: [{ stat: 'pace', value: -1 }] }),
];
const abilities = [
  ability('ShortLegs', { modifiers: [{ stat: 'pace', value: -1 }] }),
  ability('Hide', { modifiers: [{ stat: 'armor', value: 2 }] }),
  ability('Huge', { modifiers: [{ stat: 'size', value: 3 }], bonuses: [{ trait: 'attribute', key: 'vigor', steps: 1 }] }),
];
const context = { budget: creationBudget([]), catalogue, abilities };
const character = (changes: Partial<Character> = {}, kind: Character['kind'] = 'npc'): Character => ({ ...newCharacter(kind, 'A'), ...changes });
const stats = (changes: Partial<Character> = {}) => validateCharacter(character(changes), context).stats;

describe('derived statistics', () => {
  it('start from the core values', () => {
    expect(stats()).toEqual({ pace: 6, runningDie: 6, parry: 2, toughness: 4, armor: 0, size: 0 });
  });

  it('follows Fighting and Vigor, d12+1 included', () => {
    const result = stats({ attributes: { ...newCharacter('npc', '').attributes, vigor: 13 }, skills: [{ ref: 'skill:fighting', die: 8 }] });

    expect(result).toMatchObject({ parry: 6, toughness: 8 });
  });

  it('adds what edges and hindrances change', () => {
    expect(stats({ edges: ['edge:wallstance'], hindrances: [{ ref: 'hindrance:lame', severity: 'minor' }] })).toMatchObject({ parry: 3, pace: 5 });
  });

  it('counts an ancestry effect once, whether the ancestry or its ability carries it', () => {
    expect(stats({ ancestry: 'ancestry:stout' }).pace).toBe(5);
  });
});

describe('abilities given to a character', () => {
  it('apply size, armour and die bonuses', () => {
    const vigorous = { ...newCharacter('npc', '').attributes, vigor: 6 };
    const result = validateCharacter(character({ abilities: ['id-hide', 'id-huge'], attributes: vigorous }), context);

    expect(result.stats).toMatchObject({ size: 3, armor: 2, toughness: 2 + 3 + 3 + 2 });
    expect(result.starts.attributes.vigor).toBe(6);
    expect(result.anomalies).toEqual([]);
  });

  it('need a waiver for a player character', () => {
    const result = validateCharacter(character({ abilities: ['id-hide'] }, 'pc'), context);

    expect(result.anomalies).toContainEqual({ code: 'ability.not-allowed', severity: 'error', params: { name: 'Hide' } });
  });

  it('are reported when they no longer exist', () => {
    expect(validateCharacter(character({ abilities: ['gone'] }), context).anomalies.map((a) => a.code)).toContain('element.unknown');
  });

  it('are kept by the parser, and default to none', () => {
    const { abilities: _none, ...old } = newCharacter('pc', 'A');

    expect(parseCharacter(old).character?.abilities).toEqual([]);
    expect(parseCharacter({ ...old, abilities: ['id-hide'] }).character?.abilities).toEqual(['id-hide']);
  });
});

describe('import', () => {
  it('keeps the effects which change derived statistics', () => {
    const effects = [
      { changes: [{ key: 'system.stats.toughness.value', value: '1' }, { key: 'system.pace', value: '-2' }, { key: 'system.stats.size', value: 'big' }] },
      { disabled: true, changes: [{ key: 'system.stats.parry.value', value: '1' }] },
    ];

    expect(toElement('core', { _id: 'a', type: 'ability', name: 'Odd', system: {} }, effects)?.data['modifiers']).toEqual([
      { stat: 'toughness', value: 1 },
      { stat: 'pace', value: -2 },
    ]);
  });

  const table = `<table><tbody><tr><th>Value</th><th>Ability</th></tr>
    <tr><td>2</td><td><span class="lead-bold">@UUID[Compendium.m.p.Item.abc123]{Thick Hide (3)}: </span> Text.</td></tr>
    <tr><td class="centered">-1/-2</td><td><p><strong>Slow @UUID[Compendium.m.p.Item.zz]{Legs} (1):</strong> Text.</p></td></tr>
    <tr><td>2+X</td><td><strong>Knack (U)</strong> Text.</td></tr></tbody></table>`;

  it('reads the values of a table of ancestral abilities', () => {
    expect(parseAbilityValues(table)).toEqual([
      { id: 'abc123', name: 'Thick Hide', values: [2], max: 3 },
      { id: 'zz', name: 'Slow Legs', values: [-1, -2], max: 1 },
      { name: 'Knack', values: [2], max: 0, variable: true },
    ]);
  });

  it('gives them to the matching abilities, by identifier or by name', () => {
    const imported = (name: string, foundryId: string): GameElement => ({ source: 'core', kind: 'ability', key: name, name, foundryId, description: '', data: {} });
    const [hide, legs, other] = applyAbilityValues(
      [imported('Hide', 'abc123'), imported('Slow Legs (Minor)', 'q'), imported('Other', 'r')],
      parseAbilityValues(table),
    );

    expect(hide!.data).toEqual({ values: [2], max: 3 });
    expect(legs!.data).toEqual({ values: [-1, -2], max: 1 });
    expect(other!.data).toEqual({});
  });
});

describe('a composed ancestry', () => {
  it('keeps the cost and the choice of each trait', () => {
    const grants = [
      { name: 'Attribute Increase (Vigor)', cost: 2, uuid: 'Ability.id-x', bonuses: [{ trait: 'attribute', key: 'vigor', steps: 1 }] },
      { name: 'Lame', cost: -1 },
    ];

    expect(parseElement({ kind: 'ancestry', name: 'Own', data: { grants } }).element?.data).toEqual({ grants });
  });

  it.each([[{ name: 'x', cost: 1.5 }], [{ name: 'x', bonuses: [{ trait: 'luck', key: 'x', steps: 1 }] }]])('rejects %j', (grant) => {
    expect(parseElement({ kind: 'ancestry', name: 'Own', data: { grants: [grant] } }).element).toBeUndefined();
  });

  it('applies the chosen increase', () => {
    const own = element('ancestry', 'Own', { grants: [{ name: 'Tough', cost: 2, bonuses: [{ trait: 'attribute', key: 'vigor', steps: 1 }] }] });
    const result = validateCharacter(character({ ancestry: own.ref }), { ...context, catalogue: [...catalogue, own] });

    expect(result.starts.attributes.vigor).toBe(6);
  });
});

describe('ancestral ability tables with links in their text', () => {
  const rows = parseAbilityValues(`<table>
    <tr><td>1</td><td><span class="x"><span class="lead-bold">@Compendium[m.p.Fangs]{Fangs} (1): </span> See <strong>@UUID[a.b]{Natural Weapons}</strong>.</span></td></tr>
    <tr><td>3</td><td><span class="lead-bold">@Compendium[m.p.Size +1]{Size +1} +1 (3): </span> Big.</td></tr>
    <tr><td>-1</td><td><span class="lead-bold">Size -1 (1): </span> Small.</td></tr>
    <tr><td>1/2</td><td><span class="lead-bold">Swim/Semi-Swim (1): </span> Wet.</td></tr></table>`);

  it('names each row after its ability, not after the first bold words', () => {
    expect(rows.map((row) => row.name)).toEqual(['Fangs', 'Size +1', 'Size -1', 'Swim/Semi-Swim']);
  });

  it('does not confuse a bonus with a penalty of the same name', () => {
    const imported = (name: string): GameElement => ({ source: 'core', kind: 'ability', key: name, name, foundryId: name, description: '', data: {} });
    const values = applyAbilityValues([imported('Size -1'), imported('Size +1'), imported('Swim')], rows).map((e) => e.data['values']);

    expect(values).toEqual([[-1], [3], [1, 2]]);
  });
});
