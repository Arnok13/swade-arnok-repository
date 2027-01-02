import { describe, expect, it } from 'vitest';
import {
  type CatalogueElement,
  type Character,
  creationBudget,
  elementRef,
  newCharacter,
  parseCharacter,
  type StatBlocLexicon,
  toStatBloc,
  validateCharacter,
} from './index.js';

const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}, description = ''): CatalogueElement => {
  const key = name.toLowerCase().replace(/ /g, '-');
  return { kind, key, name, data, description, source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'] };
};
const skill = (name: string, attribute: string) => element('skill', name, { attribute });
const edge = (name: string, data: Record<string, unknown> = {}, description = '') => element('edge', name, { category: 'Social', ...data }, description);
const roll = (key: string, value: number, extra: object = {}) => ({ trait: 'skill', key, value, ...extra });

const catalogue = [
  element('ancestry', 'Human'),
  skill('Athletics', 'agility'),
  skill('Fighting', 'agility'),
  skill('Persuasion', 'spirit'),
  skill('Spellcasting', 'smarts'),
  element('hindrance', 'Clumsy', { severity: 'major', rollModifiers: [roll('athletics', -2)] }),
  element('hindrance', 'Quirk', { severity: 'minor' }),
  element('hindrance', 'Loyal (Friends)', { severity: 'either' }),
  edge('Attractive', { rollModifiers: [roll('persuasion', 1, { conditional: true, note: 'séduction' })] }),
  edge('Very Attractive'),
  edge('Frenzy'),
  edge('Counterattack'),
  edge('Brave', { rollModifiers: [{ trait: 'attribute', key: 'spirit', value: 2, conditional: true }] }),
  edge('Nerves of Steel'),
  edge('Tough As Nails'),
  edge('Unknown Talent'),
  edge('Arcane Background (Magic)', { isArcaneBackground: true }, '<p>Power Points: 15</p>'),
  edge('Reroll', {}, '<p>The hero gets a free reroll on Fighting.</p>'),
  element('power', 'Bolt', { rank: 'novice', pp: 1, range: 'Smarts ×2', duration: 'Instant' }),
  element('power', 'Barrier', { rank: 'novice', pp: 2, range: 'Smarts', duration: '5' }),
];
const context = { budget: creationBudget([]), catalogue, abilities: [] };

const lexicon: StatBlocLexicon = {
  ancestries: { human: 'Humains' },
  skills: { athletics: 'Athlétisme', fighting: 'Combat', persuasion: 'Persuasion', spellcasting: 'Magie' },
  hindrances: { clumsy: 'Lourdaud', quirk: 'Bizarrerie', loyal: 'Loyal' },
  edges: { attractive: 'Séduisant', 'very attractive': 'Très séduisant', frenzy: 'Frénésie', counterattack: 'Contre-attaque', brave: 'Brave' },
  actions: { Frénésie: 'peut ajouter un 2e dé de Combat' },
  summaries: { Brave: '+2 contre la Terreur.', 'Contre-attaque': 'Si ni Secoué ni Sonné, Attaque gratuite.', 'Très séduisant': 'Performance et Persuasion +2.' },
};

const hero: Partial<Character> = {
  ancestry: 'ancestry:human',
  attributes: { agility: 8, smarts: 6, spirit: 6, strength: 4, vigor: 6 },
  skills: [
    { ref: elementRef('skill', 'athletics'), die: 6 },
    { ref: elementRef('skill', 'fighting'), die: 8 },
    { ref: elementRef('skill', 'persuasion'), die: 4 },
    { ref: elementRef('skill', 'spellcasting'), die: 10 },
  ],
};

function bloc(changes: Partial<Character> = {}, kind: Character['kind'] = 'pc', words = lexicon) {
  const character: Character = { ...newCharacter(kind, 'Riko'), ...hero, ...changes };
  return toStatBloc(character, validateCharacter(character, context), context, words);
}
const lines = (...args: Parameters<typeof bloc>) => bloc(...args).text.replace(/\u00a0/g, ' ').split('\n').filter(Boolean);

describe('Torgan Stat Bloc', () => {
  it('opens with the name, the wounds, the ancestry, the pace and the attributes', () => {
    expect(lines().slice(0, 5)).toEqual(['(J) Riko\tOOO', 'Ascendance : Humains.\tRang : Novice.', 'Allure : 6.', '\tAgi\tÂme\tFor\tInt\tVig', '\td8\td6\td4\td6\td6']);
  });

  it('marks Jokers and Extras, which have no wound circles', () => {
    expect(lines({}, 'npc')[0]).toBe('(X) Riko');
    expect(lines({ wildcard: true }, 'npc')[0]).toBe('(J) Riko\tOOO');
  });

  it('shows ignored wound penalties first and unpenalized wounds last', () => {
    expect(lines({ edges: [elementRef('edge', 'nerves-of-steel')] })[0]).toBe('(J) Riko\t(O) OO');
    expect(lines({ edges: [elementRef('edge', 'tough-as-nails')] })[0]).toBe('(J) Riko\tOOO(O)');
  });

  it('keeps permanent modifiers in the die, and names the situational ones', () => {
    const text = lines({ hindrances: [{ ref: elementRef('hindrance', 'clumsy'), severity: 'major' }], edges: [elementRef('edge', 'attractive'), elementRef('edge', 'brave')] });

    expect(text).toContain('Compétences : Athlétisme d6-2, Combat d8, Magie d10, Persuasion d4 (+1 séduction).');
    expect(text).toContain('\td8\td6 (+2 Brave)\td4\td6\td6');
  });

  it('applies a modifier to a skill of several words', () => {
    const clumsy = element('hindrance', 'Ignorant', { severity: 'major', rollModifiers: [roll('common-knowledge', -1)] });
    const all = { ...context, catalogue: [...catalogue, skill('Common Knowledge', 'smarts'), clumsy] };
    const character: Character = { ...newCharacter('pc', 'Riko'), ...hero, hindrances: [{ ref: clumsy.ref, severity: 'major' }] };

    expect(toStatBloc(character, validateCharacter(character, all), all).text).toContain('Common Knowledge d4-1');
  });

  it('marks free rerolls', () => {
    expect(bloc({ edges: [elementRef('edge', 'reroll')] }).html).toContain('Combat d8<sup>R</sup>');
  });

  it('gives the severity only where it was a choice, with the detail of the name', () => {
    const text = lines({
      hindrances: [
        { ref: elementRef('hindrance', 'quirk'), severity: 'minor' },
        { ref: elementRef('hindrance', 'loyal-(friends)'), severity: 'minor' },
        { ref: elementRef('hindrance', 'clumsy'), severity: 'major' },
      ],
    });

    expect(text).toContain('Handicaps : Bizarrerie, Lourdaud, Loyal (Friends, Mineur).');
  });

  it('lists only the improved edge, and hides from an extra line what an NPC has elsewhere', () => {
    const edges = [elementRef('edge', 'attractive'), elementRef('edge', 'very-attractive'), elementRef('edge', 'frenzy'), elementRef('edge', 'counterattack'), elementRef('edge', 'brave')];

    expect(lines({ edges })).toContain('Atouts : Brave, Contre-attaque, Frénésie, Très séduisant.');
    expect(lines({ edges }, 'npc').some((line) => line.startsWith('Atouts'))).toBe(false);
  });

  it('puts the parry and toughness under their titles', () => {
    const text = lines();
    const at = text.indexOf('\tParade\tRésistance');

    expect(text[at + 1]).toBe('\t6\t5');
  });

  it('orders the sections: abilities, actions, reactions', () => {
    const text = lines({
      edges: [elementRef('edge', 'arcane-background-(magic)'), elementRef('edge', 'frenzy'), elementRef('edge', 'counterattack'), elementRef('edge', 'brave'), elementRef('edge', 'unknown-talent')],
      powers: [elementRef('power', 'bolt'), elementRef('power', 'barrier')],
    });

    expect(text.slice(text.indexOf('Capacités spéciales'))).toEqual([
      'Capacités spéciales',
      '(A) Arcanes (Magie) : Magie d10, 15 PP, recharge 5 PP/h de repos.',
      '(*) Brave : +2 contre la Terreur.',
      '(*) Unknown Talent : [résumé non répertorié — à compléter manuellement]',
      'Actions',
      '(+C) Frénésie : peut ajouter un 2e dé de Combat.',
      '(A) Barrier : Magie d10, 2 PP, 6 cases, 5 rounds.',
      '(A) Bolt : Magie d10, 1 PP, 12 cases, Inst.',
      'Réactions',
      '(C) Contre-attaque : si ni Secoué ni Sonné, Attaque gratuite.',
    ]);
    expect(text).toContain('Atouts : Arcanes (Magie), Brave, Contre-attaque, Frénésie, Unknown Talent.');
  });

  it('ends a player character with the progressions, in order', () => {
    const text = lines({
      advances: 2,
      progressions: [
        { type: 'edge', targets: [elementRef('edge', 'brave')] },
        { type: 'attribute', targets: ['vigor'] },
      ],
    });

    expect(text.slice(-2)).toEqual(['Progressions', 'Brave, Vigueur d8.']);
  });

  it('gives no rank to a non-player character', () => {
    expect(lines({}, 'npc')[1]).toBe('Ascendance : Humains.');
  });

  it('keeps the English names and escapes markup without a lexicon', () => {
    const { html, text } = bloc({ name: 'Riko <b>' }, 'pc', {});

    expect(html).toContain('Riko &lt;b&gt;');
    expect(text).toContain('Fighting d8');
  });

  it('reads the Joker box of a non-player character only', () => {
    const parsed = (kind: string) => parseCharacter({ ...newCharacter('npc', 'Reg'), kind, wildcard: true }).character!.wildcard;

    expect([parsed('npc'), parsed('pc')]).toEqual([true, false]);
  });
});
