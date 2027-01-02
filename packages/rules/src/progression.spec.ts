import { describe, expect, it } from 'vitest';
import {
  type CatalogueElement,
  type Character,
  creationBudget,
  displayStatus,
  elementRef,
  newCharacter,
  parseCharacter,
  type Progression,
  validateCharacter,
} from './index.js';

const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}): CatalogueElement => {
  const key = name.toLowerCase().replace(/ /g, '-');
  return { kind, key, name, data, description: '', source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'] };
};
const skill = (name: string, attribute: string) => element('skill', name, { attribute });
const edge = (name: string, requirements: unknown[] = []) => element('edge', name, { category: 'Social', requirements });

const catalogue = [
  element('ancestry', 'Folk'),
  skill('Fighting', 'agility'),
  skill('Shooting', 'agility'),
  skill('Thievery', 'agility'),
  edge('Brave'),
  edge('Seasoned Only', [{ type: 'rank', value: 1 }]),
  edge('Sharpshooter', [{ type: 'skill', selector: 'shooting', value: 6 }]),
  element('edge', 'Quick', { category: 'Background', requirements: [] }),
  element('edge', 'Wizard', { category: 'Arcane Background', requirements: [] }),
  element('hindrance', 'Greedy', { severity: 'either' }),
  element('hindrance', 'Blind', { severity: 'major' }),
];
const context = { budget: creationBudget([]), catalogue, abilities: [] };
const ref = (kind: CatalogueElement['kind'], key: string) => elementRef(kind, key);
const FIGHTING = ref('skill', 'fighting');
const SHOOTING = ref('skill', 'shooting');
const THIEVERY = ref('skill', 'thievery');

const step = (type: Progression['type'], ...targets: string[]): Progression => ({ type, targets });

function check(progressions: Progression[], changes: Partial<Character> = {}, kind: Character['kind'] = 'pc') {
  const base: Character = { ...newCharacter(kind, 'Riko'), ancestry: elementRef('ancestry', 'folk'), skills: [{ ref: FIGHTING, die: 6 }], ...changes };
  const { character } = parseCharacter({ ...base, progressions, advances: progressions.length });
  return validateCharacter(character!, context);
}
const codes = (...args: Parameters<typeof check>) => check(...args).anomalies.map(({ code }) => code);
const advanceCodes = (...args: Parameters<typeof check>) => codes(...args).filter((code) => /^(advance|requirement)\./.test(code));

describe('progressions', () => {
  it('adds what each one brings, on top of the character as created', () => {
    const result = check([step('edge', ref('edge', 'brave')), step('skill', FIGHTING), step('skills', SHOOTING, THIEVERY), step('attribute', 'vigor')]);

    expect(result.effective.edges).toContain(ref('edge', 'brave'));
    expect(result.effective.skills).toMatchObject({ [FIGHTING]: 8, [SHOOTING]: 4, [THIEVERY]: 4 });
    expect(result.effective.attributes.vigor).toBe(6);
    expect(result.rank).toBe(1);
    expect(result.stats.toughness).toBe(5);
    // La fiche de création ne bouge pas : ses points restent ceux dépensés à la création.
    expect(result.points.skills.spent).toBe(check([]).points.skills.spent);
    expect(result.points.attributes.spent).toBe(0);
  });

  it('tells what each one brought, in order', () => {
    const { progressions } = check([step('skills', SHOOTING, THIEVERY), step('attribute', 'vigor')]);

    expect(progressions).toEqual([
      { number: 1, rank: 0, type: 'skills', changes: [{ ref: SHOOTING, die: 4 }, { ref: THIEVERY, die: 4 }] },
      { number: 2, rank: 0, type: 'attribute', changes: [{ ref: 'vigor', die: 6 }] },
    ]);
  });

  it('raises one skill at or above its attribute, or two below it', () => {
    expect(advanceCodes([step('skill', FIGHTING)])).toEqual([]);
    expect(advanceCodes([step('skill', SHOOTING)])).toEqual(['advance.skill-below']);
    expect(advanceCodes([step('skills', SHOOTING, FIGHTING)])).toEqual(['advance.skill-not-below']);
    expect(advanceCodes([step('skills', SHOOTING, SHOOTING)])).toEqual(['advance.same-skill']);
  });

  it('allows one attribute a rank, then every other progression once Legendary', () => {
    const attribute = (name: string) => step('attribute', name);
    const other = step('edge', ref('edge', 'brave'));

    expect(advanceCodes([attribute('vigor'), attribute('spirit')])).toEqual(['advance.attribute-limit']);
    expect(advanceCodes([attribute('vigor'), other, other, attribute('spirit')])).toEqual([]);
    const legend = Array.from({ length: 15 }, () => other);
    expect(advanceCodes([...legend, attribute('vigor'), other, attribute('vigor')])).toEqual([]);
    expect(advanceCodes([...legend, attribute('vigor'), attribute('vigor')])).toEqual(['advance.attribute-limit']);
  });

  it('stops a die at d12', () => {
    const maxed = { ...newCharacter('pc', '').attributes, vigor: 12 };

    expect(advanceCodes([step('attribute', 'vigor')], { attributes: maxed })).toEqual(['advance.die-max']);
  });

  it('lowers a Major Hindrance, then removes it', () => {
    const greedy = ref('hindrance', 'greedy');
    const held = { hindrances: [{ ref: greedy, severity: 'major' as const }] };

    expect(check([step('hindrance', greedy)], held).effective.hindrances).toEqual([{ ref: greedy, severity: 'minor' }]);
    const twice = check([step('hindrance', greedy), step('hindrance', greedy)], held);
    expect(twice.effective.hindrances).toEqual([]);
    expect(twice.progressions.map(({ changes }) => changes[0]!.hindrance)).toEqual(['reduced', 'removed']);
    expect(advanceCodes([step('hindrance', greedy)])).toEqual(['advance.hindrance-missing']);
  });

  it('needs two progressions for a Hindrance which is only Major', () => {
    const blind = ref('hindrance', 'blind');
    const held = { hindrances: [{ ref: blind, severity: 'major' as const }] };

    expect(check([step('hindrance', blind)], held).progressions[0]!.changes).toEqual([{ ref: blind, hindrance: 'half' }]);
    expect(check([step('hindrance', blind)], held).effective.hindrances).toHaveLength(1);
    expect(check([step('hindrance', blind), step('hindrance', blind)], held).effective.hindrances).toEqual([]);
  });

  it('judges an Edge with the rank and dice of that moment', () => {
    const seasoned = step('edge', ref('edge', 'seasoned-only'));
    const sharp = step('edge', ref('edge', 'sharpshooter'));
    const brave = step('edge', ref('edge', 'brave'));

    expect(advanceCodes([seasoned])).toEqual(['requirement.rank']);
    expect(advanceCodes([brave, brave, brave, seasoned])).toEqual([]);
    expect(advanceCodes([sharp, step('skills', SHOOTING, THIEVERY)])).toEqual(['requirement.skill']);
    // Acheté à la création, il reste jugé au rang Novice.
    expect(advanceCodes([brave, brave, brave, brave], { edges: [ref('edge', 'seasoned-only')] })).toEqual(['requirement.rank']);
  });

  it('keeps Background Edges for character creation, unless the universe allows them later', () => {
    const quick = ref('edge', 'quick');
    const taken = [step('edge', quick), step('edge', ref('edge', 'wizard'))];

    expect(advanceCodes(taken)).toEqual(['advance.background-edge', 'advance.background-edge']);
    expect(advanceCodes([], { edges: [quick] })).toEqual([]);
    const { character } = parseCharacter({ ...newCharacter('pc', 'Riko'), progressions: taken, advances: 2 });
    const allowed = validateCharacter(character!, { ...context, backgroundEdgesLater: true });
    expect(allowed.anomalies.map(({ code }) => code)).not.toContain('advance.background-edge');
  });

  it('is unfinished while a progression is not detailed', () => {
    const result = check([step('pending'), step('skills', SHOOTING)]);

    expect(result.anomalies).toContainEqual({ code: 'advance.pending', severity: 'warning', params: { points: 2 } });
    expect(displayStatus(result)).toBe('incomplete');
    expect(result.exportable).toBe(false);
    expect(result.effective.skills[SHOOTING]).toBeUndefined();
  });

  it('keeps the number of an older sheet, to be detailed', () => {
    const { progressions: _none, ...old } = { ...newCharacter('pc', 'A'), advances: 2 };

    expect(parseCharacter(old).character!.progressions).toEqual([step('pending'), step('pending')]);
  });

  it('gives a non-player character neither rank nor progressions', () => {
    const { character } = parseCharacter({ ...newCharacter('npc', 'Reg'), advances: 9, progressions: [step('attribute', 'vigor')] });

    expect(character).toMatchObject({ advances: 0, rank: 0, progressions: [] });
    expect(check([step('attribute', 'vigor')], {}, 'npc').effective.attributes.vigor).toBe(4);
  });

  it('refuses a malformed progression', () => {
    const { anomalies } = parseCharacter({ ...newCharacter('pc', 'A'), progressions: [{ type: 'dance', targets: [] }] });

    expect(anomalies.map(({ code }) => code)).toContain('character.invalid');
  });
});
