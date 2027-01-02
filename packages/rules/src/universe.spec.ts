import { describe, expect, it } from 'vitest';
import { creationBudget, parseUniverse, type UniverseInput } from './index.js';

const valid: UniverseInput = {
  name: 'Ferremont',
  description: 'Dark fantasy',
  theme: 'fantasy',
  companions: ['fantasy'],
  packs: [],
  rules: [{ name: 'Érudits', description: '', effects: [{ target: 'skillPoints', amount: 3 }] }],
  ancestryPoints: 2,
  backgroundEdgesLater: false,
};

const codes = (input: unknown) => parseUniverse(input).anomalies.map((a) => a.code);

describe('parseUniverse', () => {
  it('accepts a complete universe', () => {
    expect(parseUniverse(valid)).toEqual({ universe: valid, anomalies: [] });
  });

  it('fills the optional fields of a universe reduced to its name', () => {
    expect(parseUniverse({ name: '  Orth  ' }).universe).toEqual({
      name: 'Orth',
      description: '',
      theme: 'neutral',
      companions: [],
      packs: [],
      rules: [],
      ancestryPoints: 2,
      backgroundEdgesLater: false,
    });
  });

  it('allows Background Edges after creation only when asked to', () => {
    expect(parseUniverse({ ...valid, backgroundEdgesLater: true }).universe!.backgroundEdgesLater).toBe(true);
    expect(parseUniverse({ ...valid, backgroundEdgesLater: 'yes' }).universe!.backgroundEdgesLater).toBe(false);
  });

  it('drops unknown properties and duplicate companions', () => {
    const { universe } = parseUniverse({ ...valid, _id: 'x', companions: ['scifi', 'scifi'] });

    expect(universe).not.toHaveProperty('_id');
    expect(universe?.companions).toEqual(['scifi']);
  });

  it.each([
    ['a non object', null, 'universe.invalid'],
    ['a blank name', { ...valid, name: '   ' }, 'universe.name.required'],
    ['a name too long', { ...valid, name: 'a'.repeat(81) }, 'universe.name.too-long'],
    ['an unknown theme', { ...valid, theme: 'steampunk' }, 'universe.theme.unknown'],
    ['an unavailable companion', { ...valid, companions: ['horror'] }, 'universe.companion.unknown'],
    ['a rule without name', { ...valid, rules: [{ name: '', effects: [] }] }, 'universe.rule.name.required'],
    ['an unknown effect', { ...valid, rules: [{ name: 'x', effects: [{ target: 'luck', amount: 1 }] }] }, 'universe.rule.effect.invalid'],
    ['a null effect amount', { ...valid, rules: [{ name: 'x', effects: [{ target: 'skillPoints', amount: 0 }] }] }, 'universe.rule.effect.invalid'],
    ['a fractional amount', { ...valid, rules: [{ name: 'x', effects: [{ target: 'skillPoints', amount: 1.5 }] }] }, 'universe.rule.effect.invalid'],
    ['rules that are not a list', { ...valid, rules: 'x' }, 'universe.invalid'],
  ])('rejects %s', (_label, input, code) => {
    expect(codes(input)).toContain(code);
    expect(parseUniverse(input).universe).toBeUndefined();
  });
});

describe('creationBudget', () => {
  it('is the core rulebook budget without universe rules', () => {
    expect(creationBudget([])).toEqual({ attributePoints: 5, skillPoints: 12, freeEdges: 0, maxHindrancePoints: 4 });
  });

  it('adds up the effects of every rule, never going below zero', () => {
    const budget = creationBudget([
      { name: 'a', description: '', effects: [{ target: 'skillPoints', amount: 3 }, { target: 'freeEdges', amount: 1 }] },
      { name: 'b', description: '', effects: [{ target: 'skillPoints', amount: -1 }, { target: 'attributePoints', amount: -9 }] },
    ]);

    expect(budget).toEqual({ attributePoints: 0, skillPoints: 14, freeEdges: 1, maxHindrancePoints: 4 });
  });
});
