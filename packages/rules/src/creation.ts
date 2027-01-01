import { ancestryTraits, type Traits } from './ancestry.js';
import { type ArcaneRules, arcaneRules } from './arcane.js';
import { ATTRIBUTES, type CatalogueElement, elementRef, RANKS, type StoredElement } from './catalogue.js';
import type { Character } from './character.js';
import { type Anomaly, assess, type Assessment } from './conformity.js';
import { checkRequirements, type Holdings } from './requirements.js';
import type { CreationBudget } from './universe.js';

export interface CreationContext {
  budget: CreationBudget;
  /** Catalogue résolu de l'univers. */
  catalogue: readonly CatalogueElement[];
  /** Capacités, absentes du catalogue, qui portent les bonus des ascendances. */
  abilities: readonly StoredElement[];
}

export interface CreationResult extends Assessment {
  traits: Traits;
  /** `granted` : imposés par les Atouts Arcanes, non modifiables. `all` : ceux-ci et les pouvoirs choisis. */
  powers: { granted: string[]; all: string[] };
  points: {
    attributes: { spent: number; budget: number };
    skills: { spent: number; budget: number };
    /** Points gagnés (plafonnés) et points nécessaires pour couvrir les dépassements. */
    hindrances: { gained: number; spent: number };
    edges: { chosen: number; free: number };
  };
}

const CORE_SKILLS = ['athletics', 'common-knowledge', 'notice', 'persuasion', 'stealth'];
const DICE = [4, 6, 8, 10, 12, 13, 14];
const D12 = DICE.indexOf(12);

export function validateCharacter(character: Character, context: CreationContext): CreationResult {
  const isPlayer = character.kind === 'pc';
  const catalogue = new Map(context.catalogue.map((element) => [element.ref, element]));
  const prerequisites: Anomaly[] = [];
  /** Contrôles de points et de valeurs, réservés aux PJ. */
  const creation: Anomaly[] = [];

  const find = (ref: string): CatalogueElement | undefined => {
    const element = catalogue.get(ref);
    if (!element) prerequisites.push(error('element.unknown', { ref }));
    else if (element.banned) prerequisites.push(error('element.banned', { ref, name: element.name }));
    return element;
  };

  const ancestry = character.ancestry ? find(character.ancestry) : undefined;
  if (!character.ancestry) creation.push(error('ancestry.missing'));
  const traits = ancestryTraits(ancestry, context.catalogue, context.abilities, character.heritage);
  if (traits.offersHeritage && !character.heritage) creation.push(warning('heritage.missing'));
  if (!traits.offersHeritage && character.heritage) creation.push(error('heritage.not-offered'));

  // Attributs
  let attributeSpent = 0;
  for (const attribute of ATTRIBUTES) {
    const start = traits.attributes[attribute];
    const step = DICE.indexOf(character.attributes[attribute]);
    if (step < start || step > D12 + start) creation.push(error('attribute.die-invalid', { attribute }));
    else attributeSpent += step - start;
  }

  // Compétences : celles de base et celles de l'ascendance s'acquièrent sans dépense.
  const startOf = (element: CatalogueElement) => {
    const core = element.data['isCoreSkill'] === true || CORE_SKILLS.includes(element.key);
    return (core ? 0 : -1) + (traits.skills[element.ref] ?? 0);
  };
  const dice = new Map<string, number>();
  for (const element of context.catalogue) {
    const start = element.kind === 'skill' ? startOf(element) : -1;
    if (start >= 0) dice.set(element.ref, DICE[start]!);
  }
  let skillSpent = 0;
  for (const { ref, die } of character.skills) {
    const element = find(ref);
    if (!element) continue;
    const start = startOf(element);
    const step = DICE.indexOf(die);
    if (step < 0 || step < start || step > D12 + Math.max(0, traits.skills[ref] ?? 0)) {
      creation.push(error('skill.die-invalid', { ref, name: element.name }));
      continue;
    }
    const linked = character.attributes[element.data['attribute'] as keyof Character['attributes']] ?? 4;
    for (let bought = start + 1; bought <= step; bought++) skillSpent += DICE[bought]! <= linked ? 1 : 2;
    dice.set(ref, die);
  }

  // Handicaps
  let gained = 0;
  for (const { ref, severity } of character.hindrances) {
    const element = find(ref);
    if (!element) continue;
    const allowed = element.data['severity'];
    if (allowed !== 'either' && allowed !== severity) {
      creation.push(error('hindrance.severity', { ref, name: element.name }));
    }
    gained += severity === 'major' ? 2 : 1;
  }
  gained = Math.min(gained, context.budget.maxHindrancePoints);

  // Doublons
  for (const refs of [character.skills.map((s) => s.ref), character.hindrances.map((h) => h.ref), character.edges, character.powers]) {
    for (const ref of new Set(refs.filter((ref, index) => refs.indexOf(ref) !== index))) {
      creation.push(warning('element.duplicate', { ref, name: catalogue.get(ref)?.name ?? ref }));
    }
  }

  // Pouvoirs imposés par les Atouts Arcanes
  const arcane = [...character.edges, ...traits.edges].filter((ref) => catalogue.get(ref)?.data['isArcaneBackground']);
  const powers = context.catalogue.filter((element) => element.kind === 'power');
  const backgrounds = arcane.map((ref) => {
    const edge = catalogue.get(ref)!;
    return { edge, rules: arcaneRules(edge.description, powers) };
  });
  const granted = [...new Set(backgrounds.flatMap(({ rules }) => rules.requiredPowers ?? []))].filter(
    (ref) => !catalogue.get(ref)!.banned,
  );
  const allPowers = [...new Set([...granted, ...character.powers])];

  // Atouts et prérequis
  const chosenEdges = character.edges.flatMap((ref) => find(ref) ?? []);
  const holdings: Holdings = {
    rank: character.rank,
    attributes: character.attributes,
    skills: dice,
    edges: [...character.edges, ...traits.edges],
    hindrances: [...character.hindrances.map((hindrance) => hindrance.ref), ...traits.hindrances],
    powers: allPowers,
  };
  for (const edge of chosenEdges) {
    prerequisites.push(...checkRequirements(edge, holdings, catalogue, isPlayer));
  }

  // Pouvoirs
  const chosenPowers = allPowers.flatMap((ref) => find(ref) ?? []);
  if (chosenPowers.length && !arcane.length) prerequisites.push(error('power.no-arcane-background'));

  const packages = backgrounds.flatMap(({ rules }) => rules.packages ?? []);
  // Les pouvoirs imposés ou fournis par un lot s'obtiennent quel que soit leur rang.
  const exempt = new Set([...granted, ...packages.flat()]);
  for (const power of chosenPowers) {
    if (!exempt.has(power.ref) && RANKS.indexOf(power.data['rank'] as (typeof RANKS)[number]) > character.rank) {
      creation.push(error('power.rank', { ref: power.ref, name: power.name }));
    }
  }
  prerequisites.push(...unavailablePowers(backgrounds, chosenPowers));
  creation.push(...incompletePackages(backgrounds, allPowers, catalogue));
  creation.push(...powerCount(backgrounds, character, allPowers.length));

  // Dépenses
  const free = context.budget.freeEdges + traits.freeEdges;
  const needed =
    2 * Math.max(0, attributeSpent - context.budget.attributePoints) +
    Math.max(0, skillSpent - context.budget.skillPoints) +
    2 * Math.max(0, character.edges.length - free) +
    character.extraFunds;
  if (needed > gained) creation.push(error('budget.overspent', { points: needed - gained }));
  else if (needed < gained) creation.push(warning('hindrances.unused', { points: gained - needed }));

  const unspent: [string, number][] = [
    ['attributes.unspent', context.budget.attributePoints - attributeSpent],
    ['skills.unspent', context.budget.skillPoints - skillSpent],
    ['edges.unused', free - character.edges.length],
  ];
  for (const [code, points] of unspent) {
    if (points > 0) creation.push(warning(code, { points }));
  }

  return {
    ...assess(character.kind, isPlayer ? [...prerequisites, ...creation] : prerequisites, character.waivers),
    traits: { ...traits, skills: startingDice(traits, catalogue, startOf) },
    powers: { granted, all: allPowers },
    points: {
      attributes: { spent: attributeSpent, budget: context.budget.attributePoints },
      skills: { spent: skillSpent, budget: context.budget.skillPoints },
      hindrances: { gained, spent: needed },
      edges: { chosen: character.edges.length, free },
    },
  };
}

interface Background {
  edge: CatalogueElement;
  rules: ArcaneRules;
}

/** Ne restreint que si chaque Atout Arcanes donne sa liste ; les pouvoirs créés pour l'univers restent permis. */
function unavailablePowers(backgrounds: Background[], chosen: CatalogueElement[]): Anomaly[] {
  if (!backgrounds.length || backgrounds.some(({ rules }) => !rules.availablePowers)) return [];
  const available = new Set(backgrounds.flatMap(({ rules }) => rules.availablePowers!));
  return chosen
    .filter((power) => power.source !== 'universe' && !available.has(power.ref))
    .map((power) => error('power.not-available', { ref: power.ref, name: power.name }));
}

function incompletePackages(
  backgrounds: Background[],
  held: string[],
  catalogue: ReadonlyMap<string, CatalogueElement>,
): Anomaly[] {
  const chosen = new Set(held);
  return backgrounds
    .filter(({ rules }) => rules.packages && !rules.packages.some((pack) => pack.every((ref) => chosen.has(ref) || catalogue.get(ref)!.banned)))
    .map(({ edge }) => error('power.package-incomplete', { name: edge.name }));
}

function powerCount(backgrounds: Background[], character: Character, chosen: number): Anomaly[] {
  if (!backgrounds.length) return [];
  const unknown = backgrounds.filter(({ rules }) => rules.startingPowers === undefined);
  if (unknown.length) return unknown.map(({ edge }) => warning('power.count-unknown', { name: edge.name }));

  const newPowers = character.edges.filter((ref) => ref === elementRef('edge', 'new-powers')).length;
  const allowed = backgrounds.reduce((sum, { rules }) => sum + rules.startingPowers!, 2 * newPowers);
  if (chosen > allowed) return [error('power.count-exceeded', { points: chosen - allowed })];
  return chosen < allowed ? [warning('power.count-unused', { points: allowed - chosen })] : [];
}

/** Dé de départ des compétences que l'ascendance améliore, pour l'affichage. */
function startingDice(
  traits: Traits,
  catalogue: ReadonlyMap<string, CatalogueElement>,
  startOf: (element: CatalogueElement) => number,
): Record<string, number> {
  return Object.fromEntries(
    Object.keys(traits.skills).flatMap((ref) => {
      const element = catalogue.get(ref);
      return element ? [[ref, DICE[startOf(element)] ?? 4]] : [];
    }),
  );
}

const error = (code: string, params?: Anomaly['params']): Anomaly => ({ code, severity: 'error', ...(params && { params }) });
const warning = (code: string, params?: Anomaly['params']): Anomaly => ({ code, severity: 'warning', ...(params && { params }) });
