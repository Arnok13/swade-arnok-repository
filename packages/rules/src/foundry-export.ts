import { bonusesOf, modifiersOf, rollsOf } from './ancestry.js';
import { arcaneRules } from './arcane.js';
import { ATTRIBUTES, type CatalogueElement, elementRef, type StoredElement } from './catalogue.js';
import type { Attribute, Character } from './character.js';
import { describeProgression, type ProgressionWords } from './progression.js';
import { changesOf, type EffectTerms, type Modifier, ROLL_KEYS, type RollModifier, STAT_KEYS, variant } from './content.js';
import type { CreationContext, CreationResult } from './creation.js';

type Raw = Record<string, unknown>;

/** Un élément tel que Foundry le décrit, conservé à l'import. */
export interface FoundryDocument {
  document: Raw;
  effects: Raw[];
}

export interface FoundryItem {
  _id: string;
  name: string;
  type: string;
  img?: string;
  system: Raw;
  effects: Raw[];
}

export interface FoundryActor {
  name: string;
  type: 'character' | 'npc';
  system: Raw;
  items: FoundryItem[];
}

type Severity = NonNullable<EffectTerms['severity']>;

const ATTRIBUTE_NAMES: Record<Attribute, string> = { agility: 'Agilité', smarts: 'Intellect', spirit: 'Âme', strength: 'Force', vigor: 'Vigueur' };
const STARTING_FUNDS = 500;
/** Types de progression du système SWADE (`ADVANCE_TYPE`). */
const ADVANCE_TYPES = { edge: 0, skill: 1, skills: 2, attribute: 3, hindrance: 4 } as const;

/**
 * Acteur à importer dans Foundry VTT. Les statistiques sont laissées au système, qui les
 * calcule avec les effets des éléments ; `missing` nomme les éléments à réimporter.
 */
export function toFoundryActor(
  character: Character,
  result: CreationResult,
  context: CreationContext,
  documentOf: (element: StoredElement) => FoundryDocument | undefined,
): { actor: FoundryActor; missing: string[] } {
  const catalogue = new Map(context.catalogue.map((element) => [element.ref, element]));
  const missing: string[] = [];
  const items: FoundryItem[] = [];
  let count = 0;
  /** Foundry attend des identifiants de 16 caractères, uniques dans l'acteur. */
  const id = () => `swadeRepo${String(++count).padStart(7, '0')}`;

  const add = (element: StoredElement, severity?: Severity): FoundryItem | undefined => {
    let item: FoundryItem;
    if (element.source === 'universe') {
      item = ownItem(id(), element, severity, catalogue);
    } else {
      const original = documentOf(element);
      if (!original) {
        missing.push(element.name);
        return undefined;
      }
      item = importedItem(id(), original, severity);
    }
    items.push(item);
    return item;
  };
  const words: ProgressionWords = {
    name: (ref) => catalogue.get(ref)?.name ?? ref,
    attribute: (key) => ATTRIBUTE_NAMES[key as Attribute],
    removed: (name) => `Suppression de ${name}`,
    reduced: (name) => `${name} réduit en Mineur`,
    half: (name) => `Rachat de ${name} (1/2)`,
    and: 'et',
  };
  const advanceList = result.progressions
    .filter((progression) => progression.changes.length)
    .map((progression) => ({
      id: `adv${String(progression.number).padStart(5, '0')}`,
      type: ADVANCE_TYPES[progression.type as keyof typeof ADVANCE_TYPES],
      notes: html(describeProgression(progression, words)),
      sort: progression.number,
      planned: false,
      rank: progression.rank,
    }));
  const held = (ref: string) => {
    const element = catalogue.get(ref);
    return element && add(element);
  };

  const ancestry = character.ancestry ? catalogue.get(character.ancestry) : undefined;
  if (ancestry) add(ancestry);
  for (const ability of result.traits.abilities) add(ability);
  for (const chosen of character.abilities) {
    const ability = context.abilities.find((candidate) => (candidate.foundryId ?? candidate.id) === chosen);
    if (ability) add(ability);
  }

  for (const ref of new Set(result.holdings.hindrances)) {
    const element = catalogue.get(ref);
    if (!element) continue;
    const severity =
      result.effective.hindrances.find((hindrance) => hindrance.ref === ref)?.severity ??
      result.traits.severities[ref] ??
      (element.data['severity'] === 'major' ? 'major' : 'minor');
    const item = add(element, severity);
    if (item) item.system['major'] = severity === 'major';
  }
  for (const ref of new Set(result.holdings.edges)) held(ref);

  const dice = result.effective.skills;
  const skills: [FoundryItem, number][] = [];
  for (const [ref, die] of Object.entries(dice)) {
    const item = held(ref);
    if (item) skills.push([item, die]);
  }
  for (const ref of result.powers.all) held(ref);

  // Les effets des éléments ajoutent eux-mêmes certains types de dé : on les retire.
  const added = dieBonuses(items);
  for (const [item, die] of skills) item.system['die'] = dieFor(die, added.skills.get(item.name.toLowerCase()) ?? 0);

  items.push(unskilled(id()));

  return {
    actor: {
      name: character.name,
      type: character.kind === 'pc' ? 'character' : 'npc',
      system: {
        attributes: Object.fromEntries(
          ATTRIBUTES.map((attribute) => [
            attribute,
            { die: dieFor(result.effective.attributes[attribute], added.attributes.get(attribute) ?? 0), 'wild-die': { sides: 6 } },
          ]),
        ),
        details: {
          archetype: character.occupation,
          appearance: html(character.appearance),
          biography: { value: html(character.backstory) },
          species: { name: ancestry?.name ?? '' },
          currency: STARTING_FUNDS * (1 + character.extraFunds),
          autoCalcToughness: true,
          autoCalcParry: true,
        },
        // Foundry déduit le nombre et le rang de la liste.
        advances: { mode: 'expanded', list: advanceList },
        ...powerPoints(result, catalogue, items),
        ...(character.kind === 'npc' && { wildcard: character.wildcard }),
      },
      items,
    },
    missing,
  };
}

/** Un type de dé acheté, « d12+1 » compris, une fois retiré ce qu'ajoutent les effets. */
function dieFor(die: number, added: number) {
  const sides = Math.max(4, Math.min(die, 12) - added);
  return { sides, modifier: Math.max(0, die - 12) };
}

function importedItem(id: string, { document, effects }: FoundryDocument, severity?: Severity): FoundryItem {
  const name = String(document['name']);
  const img = document['img'];
  return {
    _id: id,
    name,
    type: String(document['type']),
    ...(typeof img === 'string' && { img }),
    // Les éléments accordés figurent déjà dans l'acteur : Foundry ne doit pas les ajouter.
    system: { ...structuredClone((document['system'] ?? {}) as Raw), grants: [] },
    effects: effects.map((effect, index) => {
      const graded = severity && variant(effect, name, effects);
      return {
        ...structuredClone(effect),
        _id: `${id.slice(0, 13)}${String(index).padStart(3, '0')}`,
        ...(graded && { disabled: graded !== severity }),
      };
    }),
  };
}

function ownItem(
  id: string,
  element: StoredElement,
  severity: Severity | undefined,
  catalogue: ReadonlyMap<string, CatalogueElement>,
): FoundryItem {
  const { grants: _grants, modifiers: _modifiers, rollModifiers: _rolls, bonuses: _bonuses, ...data } = element.data;
  const skillName = (key: string) => catalogue.get(elementRef('skill', key))?.name ?? key;
  const effects = [...modifiersOf(element), ...rollsOf(element)]
    .filter((effect) => !effect.severity || effect.severity === severity)
    .map((effect, index) => ({
      _id: `${id.slice(0, 13)}${String(index).padStart(3, '0')}`,
      name: effect.note ? `${element.name} (${effect.note})` : element.name,
      transfer: true,
      // Ce qui dépend des circonstances s'active à la main dans Foundry.
      disabled: effect.conditional === true,
      system: {
        changes: [{ key: changeKey(effect, skillName), value: 'stat' in effect && effect.stat === 'runningDie' ? effect.value * 2 : effect.value, type: 'add', phase: 'initial' }],
        conditionalEffect: effect.conditional === true,
      },
    }));

  return {
    _id: id,
    name: element.name,
    type: element.kind,
    system: {
      ...structuredClone(data),
      description: html(element.description),
      swid: element.key,
      grants: [],
      ...(element.kind === 'skill' && { die: { sides: 4, modifier: 0 } }),
    },
    effects,
  };
}

function changeKey(effect: Modifier | RollModifier, skillName: (key: string) => string): string {
  if ('stat' in effect) return Object.keys(STAT_KEYS).findLast((key) => STAT_KEYS[key] === effect.stat)!;
  if (effect.trait === 'skill') return `@Skill{${skillName(effect.key!)}}[system.die.modifier]`;
  if (effect.trait === 'attribute') return `system.attributes.${effect.key}.die.modifier`;
  return Object.keys(ROLL_KEYS).find((key) => ROLL_KEYS[key]!.trait === effect.trait)!;
}

const ATTRIBUTE_DIE = /^system\.attributes\.(\w+)\.die\.sides$/;
const SKILL_DIE = /^@Skill\{([^}]+)\}\[system\.die\.sides\]$/;

/** Faces que les effets actifs des éléments ajoutent aux attributs et aux compétences. */
function dieBonuses(items: readonly FoundryItem[]) {
  const attributes = new Map<string, number>();
  const skills = new Map<string, number>();
  const changes = items.flatMap((item) => item.effects.filter((effect) => !effect['disabled']).flatMap(changesOf));

  for (const { key, value, type, mode } of changes) {
    // Une valeur imposée n'est pas un bonus.
    if ((type !== undefined && type !== 'add') || (mode !== undefined && mode !== 2)) continue;
    const amount = Number(value) || 0;
    const attribute = ATTRIBUTE_DIE.exec(String(key))?.[1];
    const skill = SKILL_DIE.exec(String(key))?.[1]?.toLowerCase();
    if (attribute) attributes.set(attribute, (attributes.get(attribute) ?? 0) + amount);
    if (skill) skills.set(skill, (skills.get(skill) ?? 0) + amount);
  }
  return { attributes, skills };
}

/** Points de pouvoir de l'Atout Arcanes, sauf si un effet les donne déjà. */
function powerPoints(result: CreationResult, catalogue: ReadonlyMap<string, CatalogueElement>, items: readonly FoundryItem[]) {
  const given = items.some((item) =>
    item.effects.flatMap(changesOf).some(({ key }) => String(key).startsWith('system.powerPoints')),
  );
  const points = result.holdings.edges.map((ref) => {
    const edge = catalogue.get(ref);
    return edge?.data['isArcaneBackground'] ? (arcaneRules(edge.description).powerPoints ?? 0) : 0;
  });
  const total = Math.max(0, ...points);
  return !given && total ? { powerPoints: { general: { value: total, max: total } } } : {};
}

/** Le jet non qualifié, que toute fiche Foundry comporte. */
const unskilled = (id: string): FoundryItem => ({
  _id: id,
  name: 'Unskilled Attempt',
  type: 'skill',
  img: 'systems/swade/assets/icons/skills/uncertainty.svg',
  system: { attribute: 'agility', die: { sides: 4, modifier: -2 }, isCoreSkill: false, swid: 'unskilled-attempt' },
  effects: [],
});

/** Un paragraphe par ligne, sans laisser passer de balise. */
const html = (text: string): string =>
  text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => `<p>${line.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
    .join('');
