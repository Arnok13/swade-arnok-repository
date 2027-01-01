import { describe, expect, it } from 'vitest';
import {
  anomalyId,
  type CatalogueElement,
  type Character,
  creationBudget,
  elementRef,
  newCharacter,
  type StoredElement,
  validateCharacter,
} from './index.js';

// Contenu entièrement inventé : aucun texte ni nom officiel n'est nécessaire aux règles.
function element(kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}, more: Partial<CatalogueElement> = {}): CatalogueElement {
  const key = name.toLowerCase().replace(/[^a-z]+/g, '-');
  return { kind, key, name, data, description: '', source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'], foundryId: key, ...more };
}
const skill = (name: string, attribute: string) => element('skill', name, { attribute });
const requirement = (type: string, selector: string, value: unknown = '', combinator = 'and') => ({ type, selector, value, combinator });

const catalogue: CatalogueElement[] = [
  skill('Athletics', 'agility'), skill('Common Knowledge', 'smarts'), skill('Notice', 'smarts'),
  skill('Persuasion', 'spirit'), skill('Stealth', 'agility'), skill('Fighting', 'agility'), skill('Faith', 'spirit'),
  element('hindrance', 'Greedy', { severity: 'either' }),
  element('hindrance', 'Loyal', { severity: 'minor' }),
  element('hindrance', 'Vow', { severity: 'either' }),
  element('edge', 'Brave', { requirements: [requirement('rank', '', 0), requirement('attribute', 'spirit', 6)] }),
  element('edge', 'Swordsman', { requirements: [requirement('skill', 'fighting', 8)] }),
  element('edge', 'Veteran Move', { requirements: [requirement('rank', '', 2)] }),
  element('edge', 'Riposte', { requirements: [requirement('edge', 'swordsman')] }),
  element('edge', 'Menacing', { requirements: [requirement('hindrance', 'greedy', '', 'or'), requirement('hindrance', 'loyal', '', 'or')] }),
  element('edge', 'Noble', { requirements: [{ type: 'other', label: 'A title', combinator: 'and' }] }),
  element('edge', 'Bard Song', { requirements: [requirement('edge', 'arcane-background-bard')] }),
  element('edge', 'Arcane Background (Magic)', { isArcaneBackground: true, requirements: [] }, { key: 'arcane-background-magic', ref: elementRef('edge', 'arcane-background-magic'), description: '<li>Starting Powers: 3</li><li>Power Points: 10</li>' }),
  element('edge', 'Odd Gift', { isArcaneBackground: true, requirements: [] }),
  element('edge', 'New Powers', { requirements: [] }),
  element('edge', 'Pact', { isArcaneBackground: true, requirements: [] }, { description: '<li>Starting Powers: Storm and one other power.</li><li>Available Powers: Spark, gust.</li>' }),
  element('edge', 'Paths', { isArcaneBackground: true, requirements: [] }, { description: '<li><strong>Adept (Agility d8+):</strong> Spark, gust.</li><li><strong>Seer (Smarts d8+):</strong> Wall, ward.</li>' }),
  element('power', 'Home Brew', { rank: 'Novice' }, { source: 'universe' }),
  element('edge', 'Forbidden', { requirements: [] }, { banned: true }),
  element('power', 'Spark', { rank: 'Novice' }), element('power', 'Gust', { rank: 'Novice' }),
  element('power', 'Wall', { rank: 'Novice' }), element('power', 'Ward', { rank: 'Novice' }),
  element('power', 'Storm', { rank: 'Veteran' }),
  element('ancestry', 'Plain Folk', { grants: [{ name: 'Adaptable' }] }),
  element('ancestry', 'Sprites', {
    grants: [{ name: 'Nimble', uuid: 'Compendium.x.y.Item.nimble1' }, { name: 'Vow', uuid: 'Compendium.x.y.Item.vow' }],
    bonuses: [{ trait: 'skill', key: 'notice', steps: 1 }, { trait: 'skill', key: 'faith', steps: 1 }],
  }),
  element('ancestry', 'Half Folk', { grants: [{ name: 'Heritage' }] }),
];
const abilities: StoredElement[] = [
  { source: 'core', kind: 'ability', key: 'nimble', name: 'Nimble', description: '', foundryId: 'nimble1', data: { bonuses: [{ trait: 'attribute', key: 'agility', steps: 1 }] } },
];

const context = { budget: creationBudget([]), catalogue, abilities };
const ref = (kind: string, name: string) => catalogue.find((e) => e.kind === kind && e.name === name)!.ref;

/** Personnage neuf, ascendance humaine, sans rien de dépensé. */
const character = (changes: Partial<Character> = {}): Character => ({ ...newCharacter('pc', 'Test'), ancestry: ref('ancestry', 'Plain Folk'), ...changes });
const attributes = (changes: Partial<Character['attributes']> = {}) => ({ ...newCharacter('pc', '').attributes, ...changes });
const skills = (...list: [string, number][]) => list.map(([name, die]) => ({ ref: ref('skill', name), die }));
const edges = (...names: string[]) => names.map((name) => ref('edge', name));
const hindrances = (...list: [string, 'minor' | 'major'][]) => list.map(([name, severity]) => ({ ref: ref('hindrance', name), severity }));
const powers = (...names: string[]) => names.map((name) => ref('power', name));

const check = (changes: Partial<Character> = {}) => validateCharacter(character(changes), context);
const codes = (changes: Partial<Character> = {}, severity = 'error') =>
  check(changes).anomalies.filter((a) => a.severity === severity).map((a) => a.code);

describe('attribute points', () => {
  it('spends one point per die step, five in all', () => {
    const result = check({ attributes: attributes({ agility: 8, smarts: 8, spirit: 6 }) });

    expect(result.points.attributes).toEqual({ spent: 5, budget: 5 });
    expect(result.anomalies.map((a) => a.code)).not.toContain('attributes.unspent');
  });

  it('warns about unspent points', () => {
    expect(codes({}, 'warning')).toContain('attributes.unspent');
  });

  it('needs two hindrance points for each extra step', () => {
    const six = attributes({ agility: 8, smarts: 8, spirit: 8 });

    expect(codes({ attributes: six })).toContain('budget.overspent');
    expect(codes({ attributes: six, hindrances: hindrances(['Greedy', 'major']) })).not.toContain('budget.overspent');
  });

  it.each([5, 2, 16])('rejects the die %i', (die) => {
    expect(codes({ attributes: attributes({ vigor: die }) })).toContain('attribute.die-invalid');
  });

  it('stops at d12 without an ancestry bonus', () => {
    expect(codes({ attributes: attributes({ vigor: 13 }) })).toContain('attribute.die-invalid');
  });
});

describe('skill points', () => {
  it('gives the five core skills a free d4', () => {
    expect(check().points.skills).toEqual({ spent: 0, budget: 12 });
  });

  it('costs one point per step up to the linked attribute, two above it', () => {
    // Fighting (Agilité d6) : d4 = 1, d6 = 1, d8 = 2. Notice (cœur) : d4 -> d6 = 2 car Intellect d4.
    const result = check({ attributes: attributes({ agility: 6 }), skills: skills(['Fighting', 8], ['Notice', 6]) });

    expect(result.points.skills.spent).toBe(6);
  });

  it('refuses a core skill below d4 and an unknown die', () => {
    expect(codes({ skills: skills(['Notice', 2]) })).toContain('skill.die-invalid');
    expect(codes({ skills: skills(['Fighting', 7]) })).toContain('skill.die-invalid');
  });

  it('follows the universe rules', () => {
    const budget = creationBudget([{ name: 'r', description: '', effects: [{ target: 'skillPoints', amount: 3 }] }]);

    expect(validateCharacter(character(), { ...context, budget }).points.skills.budget).toBe(15);
  });
});

describe('hindrances', () => {
  it('gives two points for a major one and one for a minor one, four at most', () => {
    const many = hindrances(['Greedy', 'major'], ['Vow', 'major'], ['Loyal', 'minor']);

    expect(check({ hindrances: many }).points.hindrances).toMatchObject({ gained: 4, spent: 0 });
  });

  it('refuses a severity the hindrance does not have', () => {
    expect(codes({ hindrances: hindrances(['Loyal', 'major']) })).toContain('hindrance.severity');
  });

  it('warns about unused points', () => {
    expect(codes({ hindrances: hindrances(['Loyal', 'minor']) }, 'warning')).toContain('hindrances.unused');
  });
});

describe('edges and money', () => {
  const spirited = attributes({ spirit: 6 });

  it('lets a human take one free edge, then two hindrance points each', () => {
    const two = { attributes: spirited, edges: edges('Brave', 'New Powers') };

    expect(check({ attributes: spirited, edges: edges('Brave') }).points.edges).toEqual({ chosen: 1, free: 1 });
    expect(codes(two)).toContain('budget.overspent');
    expect(codes({ ...two, hindrances: hindrances(['Greedy', 'major']) })).not.toContain('budget.overspent');
  });

  it('charges one hindrance point for extra funds', () => {
    const result = check({ extraFunds: 1, hindrances: hindrances(['Loyal', 'minor']) });

    expect(result.points.hindrances).toMatchObject({ gained: 1, spent: 1 });
    expect(result.anomalies.map((a) => a.code)).not.toContain('budget.overspent');
  });

  it('checks rank, attribute, skill, edge and alternative requirements', () => {
    expect(codes({ edges: edges('Brave') })).toContain('requirement.attribute');
    expect(codes({ edges: edges('Veteran Move') })).toContain('requirement.rank');
    expect(codes({ edges: edges('Swordsman') })).toContain('requirement.skill');
    expect(codes({ edges: edges('Riposte') })).toContain('requirement.edge');
    expect(codes({ edges: edges('Menacing') })).toContain('requirement.any');
    expect(codes({ edges: edges('Menacing'), hindrances: hindrances(['Loyal', 'minor']) })).not.toContain('requirement.any');
  });

  it('asks the GM to verify what it cannot', () => {
    expect(codes({ edges: edges('Noble') }, 'warning')).toContain('requirement.manual');
    const arcane = edges('Arcane Background (Magic)', 'Bard Song');
    expect(codes({ edges: arcane }, 'warning')).toContain('requirement.manual');
    expect(codes({ edges: edges('Bard Song') })).toContain('requirement.edge');
  });
});

describe('ancestry', () => {
  it('is required', () => {
    expect(codes({ ancestry: undefined })).toContain('ancestry.missing');
  });

  it('raises the starting dice, through its own bonuses and its abilities', () => {
    const sprite = { ancestry: ref('ancestry', 'Sprites') };
    const result = check({ ...sprite, attributes: attributes({ agility: 6 }) });

    expect(result.points.attributes.spent).toBe(0);
    expect(result.traits.attributes.agility).toBe(1);
    expect(result.traits.skills).toEqual({ [ref('skill', 'Notice')]: 6, [ref('skill', 'Faith')]: 4 });
    expect(codes(sprite)).toContain('attribute.die-invalid');
    expect(codes({ ...sprite, attributes: attributes({ agility: 13 }) })).not.toContain('attribute.die-invalid');
  });

  it('grants hindrances which give no point', () => {
    const result = check({ ancestry: ref('ancestry', 'Sprites'), attributes: attributes({ agility: 6 }) });

    expect(result.traits.hindrances).toEqual([ref('hindrance', 'Vow')]);
    expect(result.points.hindrances.gained).toBe(0);
  });

  it('offers the heritage choice', () => {
    const half = { ancestry: ref('ancestry', 'Half Folk') };

    expect(codes(half, 'warning')).toContain('heritage.missing');
    expect(check({ ...half, heritage: 'edge' }).points.edges.free).toBe(1);
    expect(check({ ...half, heritage: 'agility', attributes: attributes({ agility: 6 }) }).points.attributes.spent).toBe(0);
    expect(codes({ heritage: 'edge' })).toContain('heritage.not-offered');
  });
});

describe('powers', () => {
  const arcane = { edges: edges('Arcane Background (Magic)') };

  it('need an arcane background and the rank', () => {
    expect(codes({ powers: powers('Spark') })).toContain('power.no-arcane-background');
    expect(codes({ ...arcane, powers: powers('Storm') })).toContain('power.rank');
  });

  it('leaves the count to the GM when the arcane background does not tell it', () => {
    expect(codes({ edges: edges('Odd Gift'), powers: powers('Spark') }, 'warning')).toContain('power.count-unknown');
  });

  it('are counted according to the arcane background and New Powers', () => {
    const four = powers('Spark', 'Gust', 'Wall', 'Ward');

    expect(codes({ ...arcane, powers: four })).toContain('power.count-exceeded');
    expect(codes({ ...arcane, powers: powers('Spark') }, 'warning')).toContain('power.count-unused');
    expect(codes({ edges: edges('Arcane Background (Magic)', 'New Powers'), powers: four })).not.toContain('power.count-exceeded');
  });
});

describe('universe conformity', () => {
  it('refuses banned and unknown elements', () => {
    expect(codes({ edges: edges('Forbidden') })).toContain('element.banned');
    expect(codes({ edges: ['edge:gone'] })).toContain('element.unknown');
  });

  it('warns about an element taken twice', () => {
    expect(codes({ edges: edges('New Powers', 'New Powers') }, 'warning')).toContain('element.duplicate');
  });
});

describe('conformity', () => {
  it('lets a clean player character be exported', () => {
    const result = check({
      attributes: attributes({ agility: 8, smarts: 8, spirit: 6 }),
      skills: skills(['Fighting', 8], ['Notice', 8], ['Common Knowledge', 8], ['Stealth', 8], ['Athletics', 8], ['Faith', 4]),
      edges: edges('Brave'),
    });

    expect(result.anomalies).toEqual([]);
    expect(result).toMatchObject({ status: 'compliant', exportable: true });
  });

  it('accepts the waiver of the GM, which stays visible', () => {
    const [error] = check({ edges: edges('Forbidden') }).anomalies.filter((a) => a.severity === 'error');
    const result = check({ edges: edges('Forbidden'), waivers: [anomalyId(error!)] });

    // La dérogation vaut, mais la fiche, inachevée, reste non exportable.
    expect(result).toMatchObject({ status: 'waived', exportable: false });
    expect(result.anomalies).toContainEqual({ ...error, waived: true });
  });

  it('only checks the prerequisites of a non player character, never points nor rank', () => {
    const npc = character({
      kind: 'npc',
      ancestry: undefined,
      attributes: attributes({ agility: 12, smarts: 12, spirit: 4, strength: 12 }),
      edges: edges('Brave', 'Veteran Move', 'Swordsman'),
      powers: powers('Storm'),
    });
    const result = validateCharacter(npc, context);

    expect(result.anomalies.map((a) => a.code).sort()).toEqual(['power.no-arcane-background', 'requirement.attribute', 'requirement.skill']);
    expect(result.anomalies.every((a) => a.severity === 'warning')).toBe(true);
    expect(result).toMatchObject({ status: 'compliant', exportable: true });
  });
});

describe('powers allowed by an arcane background', () => {
  const pact = { edges: edges('Pact') };

  it('grants the imposed powers, which need not be chosen and cannot be removed', () => {
    const result = check({ ...pact, powers: powers('Spark') });

    expect(result.powers).toEqual({ granted: powers('Storm'), all: powers('Storm', 'Spark'), available: powers('Gust', 'Spark', 'Storm') });
    const found = result.anomalies.map((a) => a.code);
    expect(found).not.toContain('power.rank');
    expect(found).not.toContain('power.count-unused');
    expect(found).not.toContain('power.not-available');
  });

  it('counts an imposed power once, even if it is also stored on the character', () => {
    const result = check({ ...pact, powers: powers('Storm', 'Spark') });

    expect(result.powers.all).toEqual(powers('Storm', 'Spark'));
    expect(result.anomalies.map((a) => a.code)).not.toContain('power.count-exceeded');
    expect(result.anomalies.map((a) => a.code)).not.toContain('element.duplicate');
  });

  it('withdraws them with the arcane background', () => {
    expect(check().powers).toEqual({ granted: [], all: [] });
  });

  it('grants them to non-player characters too', () => {
    const npc = validateCharacter(character({ ...pact, kind: 'npc' }), context);

    expect(npc.powers.granted).toEqual(powers('Storm'));
  });

  it('rejects a power outside the list, but not one created for the universe', () => {
    expect(codes({ ...pact, powers: powers('Storm', 'Wall') })).toContain('power.not-available');
    expect(codes({ ...pact, powers: powers('Storm', 'Home Brew') })).not.toContain('power.not-available');
  });

  it('asks for one complete package', () => {
    const paths = { edges: edges('Paths') };

    expect(codes({ ...paths, powers: powers('Spark', 'Wall') })).toContain('power.package-incomplete');
    expect(codes({ ...paths, powers: powers('Wall', 'Ward') })).not.toContain('power.package-incomplete');
  });
});

describe('an ancestry which wraps a hindrance in an ability of its own', () => {
  const ogres = element('ancestry', 'Brutes', { grants: [{ name: 'Vow (Minor)', uuid: 'Compendium.x.y.Item.wrap1' }] });
  const wrapper: StoredElement = { source: 'core', kind: 'ability', key: 'brutes-vow-minor', name: 'Brutes-Vow (Minor)', description: '', foundryId: 'wrap1', data: {} };

  it('grants the hindrance itself', () => {
    const result = validateCharacter(character({ ancestry: ogres.ref }), { ...context, catalogue: [...catalogue, ogres], abilities: [wrapper] });

    expect(result.traits.hindrances).toEqual([ref('hindrance', 'Vow')]);
  });
});

describe('where the hindrance points go', () => {
  it('gives the points used by each purchase beyond the free budget', () => {
    const result = check({
      hindrances: hindrances(['Greedy', 'major'], ['Vow', 'major']),
      attributes: attributes({ agility: 8, smarts: 8, spirit: 8 }),
      extraFunds: 1,
    });

    expect(result.points.hindrances).toMatchObject({ gained: 4, uses: { attributes: 2, edges: 0, skills: 0, funds: 1 } });
  });
});
