import { addEffects, ancestryTraits, bonusesOf, modifiersOf, rollsOf, type Sourced, type Traits } from './ancestry.js';
import { type ArcaneRules, arcaneRules } from './arcane.js';
import { ATTRIBUTES, type CatalogueElement, elementRef, RANKS, type StoredElement } from './catalogue.js';
import type { Attribute, Character } from './character.js';
import { type Anomaly, assess, type Assessment } from './conformity.js';
import { type Modifier, type RollModifier, type RollTrait, type Stat, STATS } from './content.js';
import { type AppliedProgression, applyProgressions, type Effective, isDetailed, progressionsOf, rankOfAdvances } from './progression.js';
import { checkRequirements, type Holdings } from './requirements.js';
import type { CreationBudget } from './universe.js';

export interface CreationContext {
  budget: CreationBudget;
  /** Catalogue résolu de l'univers. */
  catalogue: readonly CatalogueElement[];
  /** Capacités, absentes du catalogue, qui portent les bonus des ascendances. */
  abilities: readonly StoredElement[];
  /** Règle d'univers : Atouts de Background permis en progression. */
  backgroundEdgesLater?: boolean;
}

export interface CreationResult extends Assessment {
  traits: Traits;
  /** `granted` : imposés par les Atouts Arcanes, non modifiables. `all` : ceux-ci et les pouvoirs choisis. */
  /** `available` : `undefined` quand les Atouts Arcanes ne limitent pas le choix. */
  powers: { granted: string[]; all: string[]; available?: string[] };
  /** Dés obtenus sans dépense. */
  starts: { attributes: Character['attributes']; skills: Record<string, number> };
  /** Ce que possède le personnage, progressions comprises. */
  holdings: Holdings;
  /** Ce qu'il possédait à la création, pour juger les prérequis d'un Atout qu'on y prend. */
  creationHoldings: Holdings;
  /** La fiche après les progressions. */
  effective: Effective;
  progressions: AppliedProgression[];
  rank: number;
  /** Effets qui pèsent sur le personnage, avec leur cause. */
  effects: InPlayEffect[];
  /** Statistiques dérivées, sans équipement. `toughness` comprend l'armure naturelle. */
  stats: Record<Stat, number>;
  /** Dé de course : un d4 ne baisse plus, il prend un malus. */
  running: { sides: number; modifier: number };
  points: {
    attributes: { spent: number; budget: number };
    skills: { spent: number; budget: number };
    /** Points gagnés (plafonnés), nécessaires pour couvrir les dépassements, et leur emploi. */
    hindrances: { gained: number; spent: number; uses: Record<'attributes' | 'edges' | 'skills' | 'funds', number> };
    edges: { chosen: number; free: number };
  };
}

const CORE_SKILLS = ['athletics', 'common-knowledge', 'notice', 'persuasion', 'stealth'];
const DICE = [4, 6, 8, 10, 12, 13, 14];
const D12 = DICE.indexOf(12);

/** Compétence de base : le choix de l'univers s'il en a fait un, sinon celles du livre. */
export const isCoreSkill = (skill: { key: string; data: Record<string, unknown> }): boolean =>
  typeof skill.data['universeCore'] === 'boolean'
    ? skill.data['universeCore']
    : skill.data['isCoreSkill'] === true || CORE_SKILLS.includes(skill.key);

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

  // Capacités attribuées en plus de l'ascendance : libres pour un PNJ, sur dérogation pour un PJ.
  for (const id of character.abilities ?? []) {
    const ability = context.abilities.find((candidate) => (candidate.foundryId ?? candidate.id) === id);
    if (!ability) {
      prerequisites.push(error('element.unknown', { ref: id }));
      continue;
    }
    if (isPlayer) prerequisites.push(error('ability.not-allowed', { name: ability.name }));
    addEffects(traits, ability);
    for (const { trait, key, steps } of bonusesOf(ability)) {
      if (trait === 'attribute') traits.attributes[key as Attribute] += steps;
      else traits.skills[elementRef('skill', key)] = (traits.skills[elementRef('skill', key)] ?? 0) + steps;
    }
  }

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
    return (isCoreSkill(element) ? 0 : -1) + (traits.skills[element.ref] ?? 0);
  };
  const dice = new Map<string, number>();
  for (const element of context.catalogue) {
    const start = element.kind === 'skill' ? startOf(element) : -1;
    if (start >= 0) dice.set(element.ref, DICE[start]!);
  }
  const startSkills = Object.fromEntries(dice);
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

  // Progressions, appliquées à la fiche de création
  const steps = progressionsOf(character);
  const rank = rankOfAdvances(steps.length);
  const created: Effective = {
    attributes: character.attributes,
    skills: Object.fromEntries(dice),
    edges: [...character.edges],
    hindrances: character.hindrances,
  };
  const advanced = applyProgressions(created, steps, {
    catalogue,
    bonuses: traits,
    granted: traits,
    powers: character.powers,
    backgroundEdgesLater: context.backgroundEdgesLater,
  });
  const { effective } = advanced;
  prerequisites.push(...advanced.anomalies);
  const pending = steps.filter((progression) => !isDetailed(progression)).length;
  if (pending) creation.push(warning('advance.pending', { points: pending }));

  // Pouvoirs imposés par les Atouts Arcanes
  const arcane = [...effective.edges, ...traits.edges].filter((ref) => catalogue.get(ref)?.data['isArcaneBackground']);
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
  const holdingsOf = (sheet: Effective, at: number): Holdings => ({
    rank: at,
    attributes: sheet.attributes,
    skills: new Map(Object.entries(sheet.skills)),
    edges: [...sheet.edges, ...traits.edges],
    hindrances: [...sheet.hindrances.map((hindrance) => hindrance.ref), ...traits.hindrances],
    powers: allPowers,
  });
  // Un Atout pris à la création se juge sur la fiche de création, au rang Novice.
  const creationHoldings = holdingsOf(created, 0);
  for (const edge of chosenEdges) {
    prerequisites.push(...checkRequirements(edge, creationHoldings, catalogue, isPlayer));
  }
  const holdings = holdingsOf(effective, rank);

  // Pouvoirs
  const chosenPowers = allPowers.flatMap((ref) => find(ref) ?? []);
  if (chosenPowers.length && !arcane.length) prerequisites.push(error('power.no-arcane-background'));

  const packages = backgrounds.flatMap(({ rules }) => rules.packages ?? []);
  // Les pouvoirs imposés ou fournis par un lot s'obtiennent quel que soit leur rang.
  const exempt = new Set([...granted, ...packages.flat()]);
  for (const power of chosenPowers) {
    if (!exempt.has(power.ref) && RANKS.indexOf(power.data['rank'] as (typeof RANKS)[number]) > rank) {
      creation.push(error('power.rank', { ref: power.ref, name: power.name }));
    }
  }
  prerequisites.push(...unavailablePowers(backgrounds, chosenPowers));
  creation.push(...incompletePackages(backgrounds, allPowers, catalogue));
  creation.push(...powerCount(backgrounds, effective.edges, allPowers.length));

  // Dépenses
  const free = context.budget.freeEdges + traits.freeEdges;
  // Un attribut ou un Atout coûte 2 points de Handicaps, un point de compétence ou des fonds 1 point.
  const uses = {
    attributes: 2 * Math.max(0, attributeSpent - context.budget.attributePoints),
    edges: 2 * Math.max(0, character.edges.length - free),
    skills: Math.max(0, skillSpent - context.budget.skillPoints),
    funds: character.extraFunds,
  };
  const needed = uses.attributes + uses.edges + uses.skills + uses.funds;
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

  const effects = effectsInPlay(effective.hindrances, traits, holdings, catalogue);

  const stats = derivedStats(effective, holdings.skills, effects);

  return {
    ...assess(character.kind, isPlayer ? [...prerequisites, ...creation] : prerequisites, character.waivers),
    traits: { ...traits, skills: startingDice(traits, catalogue, startOf) },
    powers: { granted, all: allPowers, ...availablePowers(backgrounds) },
    starts: {
      attributes: Object.fromEntries(
        ATTRIBUTES.map((attribute) => [attribute, DICE[traits.attributes[attribute]]!]),
      ) as Character['attributes'],
      skills: startSkills,
    },
    holdings,
    creationHoldings,
    effective,
    progressions: advanced.progressions,
    rank,
    effects,
    stats,
    running: runningDie(stats.runningDie, effects),
    points: {
      attributes: { spent: attributeSpent, budget: context.budget.attributePoints },
      skills: { spent: skillSpent, budget: context.budget.skillPoints },
      hindrances: { gained, spent: needed, uses },
      edges: { chosen: character.edges.length, free },
    },
  };
}

/** Effet qui pèse sur ce personnage, à la gravité qu'il a choisie. */
export interface InPlayEffect {
  trait: Stat | RollTrait;
  key?: string;
  value: number;
  conditional: boolean;
  note?: string;
  source: string;
}

function effectsInPlay(
  hindrances: Character['hindrances'],
  traits: Traits,
  holdings: Holdings,
  catalogue: ReadonlyMap<string, CatalogueElement>,
): InPlayEffect[] {
  const inPlay = ({ value, conditional = false, note, source, ...effect }: Sourced<Modifier | RollModifier>): InPlayEffect => ({
    ...('stat' in effect ? { trait: effect.stat } : { trait: effect.trait, ...(effect.key && { key: effect.key }) }),
    value,
    conditional,
    ...(note && { note }),
    source,
  });

  const held = [...new Set([...holdings.edges, ...holdings.hindrances])].flatMap((ref) => {
    const element = catalogue.get(ref);
    if (!element) return [];
    const severity =
      hindrances.find((hindrance) => hindrance.ref === ref)?.severity ??
      traits.severities[ref] ??
      (element.data['severity'] === 'major' ? 'major' : 'minor');
    return [...modifiersOf(element), ...rollsOf(element)]
      .filter((effect) => !effect.severity || effect.severity === severity)
      .map((effect) => inPlay({ ...effect, source: element.name }));
  });

  return [...held, ...[...traits.modifiers, ...traits.rollModifiers].map(inPlay)];
}

/** Allure 6 ; Parade 2 + la moitié de Combat ; Résistance 2 + la moitié de Vigueur, Taille et armure. */
function derivedStats(
  sheet: Effective,
  skills: ReadonlyMap<string, number>,
  effects: InPlayEffect[],
): Record<Stat, number> {
  const total = Object.fromEntries(
    STATS.map((stat) => [
      stat,
      effects.filter((effect) => effect.trait === stat && !effect.conditional).reduce((sum, { value }) => sum + value, 0),
    ]),
  ) as Record<Stat, number>;
  const half = (die: number | undefined) => Math.floor((die ?? 0) / 2);

  return {
    pace: 6 + total.pace,
    runningDie: 6 + 2 * total.runningDie,
    parry: 2 + half(skills.get(elementRef('skill', 'fighting'))) + total.parry,
    toughness: 2 + half(sheet.attributes.vigor) + total.size + total.toughness + total.armor,
    armor: total.armor,
    size: total.size,
  };
}

function runningDie(faces: number, effects: readonly InPlayEffect[]) {
  const bonus = effects
    .filter((effect) => effect.trait === 'running' && !effect.conditional)
    .reduce((sum, { value }) => sum + value, 0);
  return { sides: Math.min(12, Math.max(4, faces)), modifier: bonus + Math.min(0, (faces - 4) / 2) };
}

interface Background {
  edge: CatalogueElement;
  rules: ArcaneRules;
}

function availablePowers(backgrounds: Background[]): { available?: string[] } {
  if (!backgrounds.length || backgrounds.some(({ rules }) => !rules.availablePowers)) return {};
  return { available: [...new Set(backgrounds.flatMap(({ rules }) => rules.availablePowers!))].sort() };
}

/** Ne restreint que si chaque Atout Arcanes donne sa liste ; les pouvoirs créés pour l'univers restent permis. */
function unavailablePowers(backgrounds: Background[], chosen: CatalogueElement[]): Anomaly[] {
  const { available } = availablePowers(backgrounds);
  if (!available) return [];
  return chosen
    .filter((power) => power.source !== 'universe' && !available.includes(power.ref))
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

function powerCount(backgrounds: Background[], edges: readonly string[], chosen: number): Anomaly[] {
  if (!backgrounds.length) return [];
  const unknown = backgrounds.filter(({ rules }) => rules.startingPowers === undefined);
  if (unknown.length) return unknown.map(({ edge }) => warning('power.count-unknown', { name: edge.name }));

  const newPowers = edges.filter((ref) => ref === elementRef('edge', 'new-powers')).length;
  const allowed = backgrounds.reduce((sum, { rules }) => sum + rules.startingPowers!, 2 * newPowers);
  if (chosen > allowed) return [error('power.count-exceeded', { points: chosen - allowed })];
  return chosen < allowed ? [warning('power.count-unused', { points: allowed - chosen })] : [];
}

/** Change d'ascendance en conservant les types de dé achetés. */
export function changeAncestry(character: Character, ancestry: string, context: CreationContext): Character {
  const { heritage: _heritage, ...kept } = character;
  const next: Character = { ...kept, ancestry };
  return rebase(character, next, context);
}

/** Décale les dés quand les dés de départ changent (ascendance, Héritage). */
export function rebase(previous: Character, next: Character, context: CreationContext): Character {
  const before = validateCharacter(previous, context).starts;
  const after = validateCharacter(next, context).starts;
  const shift = (die: number, from: number, to: number) =>
    DICE[Math.max(0, Math.min(DICE.length - 1, DICE.indexOf(die) + to - from))]!;
  const step = (die: number | undefined) => (die === undefined ? -1 : DICE.indexOf(die));

  return {
    ...next,
    attributes: Object.fromEntries(
      ATTRIBUTES.map((attribute) => [
        attribute,
        shift(next.attributes[attribute], step(before.attributes[attribute]), step(after.attributes[attribute])),
      ]),
    ) as Character['attributes'],
    skills: next.skills.flatMap(({ ref, die }) => {
      const start = step(after.skills[ref]);
      const moved = DICE.indexOf(die) + start - step(before.skills[ref]);
      return moved > start ? [{ ref, die: DICE[Math.min(DICE.length - 1, moved)]! }] : [];
    }),
  };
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
