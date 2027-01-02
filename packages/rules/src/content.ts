export const SOURCES = ['core', 'fantasy', 'scifi'] as const;
export type Source = (typeof SOURCES)[number];

/** Compendium personnel d'un monde Foundry : `world:<monde>/<compendium>`. */
export type PackSource = `world:${string}`;
export type ElementSource = Source | PackSource;

// Deux identifiants sans séparateur de chemin, qui ne peuvent pas être « .. ».
const PACK = /^world:[\w-][\w.-]*\/[\w-][\w.-]*$/;
export const isPackSource = (source: unknown): source is PackSource => typeof source === 'string' && PACK.test(source);

/** Modules Foundry VTT reconnus pour chaque source. */
export const FOUNDRY_MODULES: Record<Source, string> = {
  core: 'swade-core-rules',
  fantasy: 'swade-fantasy-companion',
  scifi: 'swade-scifi-companion',
};

export const ELEMENT_KINDS = ['ancestry', 'ability', 'hindrance', 'skill', 'edge', 'power'] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];

export interface GameElement {
  source: ElementSource;
  kind: ElementKind;
  /** Identifiant stable (`swid` de Foundry), commun à toutes les versions d'un même élément. */
  key: string;
  foundryId: string;
  name: string;
  description: string;
  data: Record<string, unknown>;
}

export interface FoundryModule {
  source: Source;
  title: string;
  version: string;
}

export type ElementCounts = Partial<Record<ElementKind, number>>;

export interface PackInfo {
  source: PackSource;
  /** Titre du monde. */
  world: string;
  /** Nom du compendium. */
  title: string;
}

export interface FoundryScan {
  dataPath: string;
  modules: FoundryModule[];
  /** Compendiums des mondes qui contiennent des éléments utiles à la création. */
  packs: (PackInfo & { counts: ElementCounts })[];
}

export interface ImportedSource {
  source: ElementSource;
  title: string;
  version: string;
  /** Pour un compendium personnel. */
  world?: string;
  importedAt: string;
  counts: ElementCounts;
}

/** Le jet non formé figure sur toute fiche : ce n'est pas une compétence que l'on choisit. */
export const isAutomatic = (kind: string, key: string): boolean => kind === 'skill' && key === 'unskilled-attempt';

type Raw = Record<string, unknown>;

const DATA: Record<ElementKind, (system: Raw) => Raw> = {
  edge: (s) => ({
    category: s['category'] ?? '',
    requirements: s['requirements'] ?? [],
    isArcaneBackground: s['isArcaneBackground'] === true,
  }),
  hindrance: (s) => ({ severity: s['severity'] ?? 'either' }),
  skill: (s) => ({ attribute: s['attribute'] ?? '', isCoreSkill: s['isCoreSkill'] === true }),
  power: (s) => ({ rank: s['rank'], pp: s['pp'], range: s['range'], duration: s['duration'] }),
  ancestry: (s) => ({
    grants: ((s['grants'] ?? []) as Raw[]).map(({ name, uuid }) => ({ name, uuid })),
  }),
  ability: (s) => ({ category: s['category'] ?? '' }),
};

/** Types de dé gagnés au départ sur un attribut ou une compétence. */
export interface Bonus {
  trait: 'attribute' | 'skill';
  key: string;
  steps: number;
}

const ATTRIBUTE_DIE = /^system\.attributes\.(\w+)\.die\.sides$/;
const SKILL_DIE = /^@Skill\{([^}]+)\}\[system\.die\.sides\]$/;

/** Les effets Foundry qui changent un type de dé ; les modificateurs de jet ne comptent pas. */
function bonuses(effects: readonly Raw[]): Bonus[] {
  return changes(effects).flatMap(({ key, value }): Bonus[] => {
      const attribute = ATTRIBUTE_DIE.exec(String(key))?.[1];
      const skill = SKILL_DIE.exec(String(key))?.[1];
      // Un type de dé vaut 2 faces. Les valeurs imposées (Taille minuscule) sont ignorées.
      const steps = Number(value) / 2;
      if (!Number.isInteger(steps) || steps <= 0) return [];
      if (attribute) return [{ trait: 'attribute', key: attribute, steps }];
      return skill ? [{ trait: 'skill', key: slug(skill), steps }] : [];
    });
}

/** `runningDie` : le dé de course, dont les effets comptent en types de dé. */
export const STATS = ['pace', 'runningDie', 'parry', 'toughness', 'armor', 'size'] as const;
export type Stat = (typeof STATS)[number];

/** Ce qu'un effet peut modifier en dehors des statistiques : des jets, les Jetons, la course, l'Encaissement. */
export const ROLL_TRAITS = ['skill', 'attribute', 'all', 'attack', 'damage', 'bennies', 'running', 'soak'] as const;
export type RollTrait = (typeof ROLL_TRAITS)[number];

export interface EffectTerms {
  value: number;
  /** Ne vaut que pour cette gravité d'un Handicap. */
  severity?: 'minor' | 'major';
  /** Ne s'applique que selon les circonstances. */
  conditional?: boolean;
  note?: string;
}
export interface Modifier extends EffectTerms {
  stat: Stat;
}
export interface RollModifier extends EffectTerms {
  trait: RollTrait;
  /** Compétence ou attribut visé. */
  key?: string;
}

export const STAT_KEYS: Record<string, Stat> = {
  'system.stats.parry.value': 'parry',
  'system.stats.toughness.value': 'toughness',
  'system.stats.toughness.armor': 'armor',
  'system.stats.size': 'size',
  'system.pace': 'pace',
  'system.pace.ground': 'pace',
  'system.pace.running.die': 'runningDie',
};

export const ROLL_KEYS: Record<string, { trait: RollTrait; key?: string }> = {
  'system.stats.globalMods.trait': { trait: 'all' },
  'system.stats.globalMods.attack': { trait: 'attack' },
  'system.stats.globalMods.damage': { trait: 'damage' },
  'system.stats.globalMods.vigor': { trait: 'attribute', key: 'vigor' },
  'system.bennies.max': { trait: 'bennies' },
  'system.pace.running.mod': { trait: 'running' },
  'system.attributes.vigor.soakBonus': { trait: 'soak' },
};
const ATTRIBUTE_ROLL = /^system\.attributes\.(\w+)\.die\.modifier$/;
const SKILL_ROLL = /^@Skill\{([^}]+)\}\[system\.die\.modifier\]$/;

function rollTarget(key: string): { trait: RollTrait; key?: string } | undefined {
  const attribute = ATTRIBUTE_ROLL.exec(key)?.[1];
  if (attribute) return { trait: 'attribute', key: attribute };
  const skill = SKILL_ROLL.exec(key)?.[1];
  return skill ? { trait: 'skill', key: slug(skill) } : ROLL_KEYS[key];
}

export const changesOf = (effect: Raw): Raw[] =>
  (effect['changes'] ?? (effect['system'] as Raw | undefined)?.['changes'] ?? []) as Raw[];
const changes = (effects: readonly Raw[]) => effects.filter((effect) => !effect['disabled']).flatMap(changesOf);

/** La gravité qu'un effet désigne : « Lent (Minor) », ou « Very Young » face à « Young ». */
export function variant(effect: Raw, element: string, effects: readonly Raw[]): EffectTerms['severity'] {
  const name = String(effect['name'] ?? '');
  const tagged = /\((minor|major)\)\s*$/i.exec(name)?.[1];
  if (tagged) return tagged.toLowerCase() as EffectTerms['severity'];
  const very = `Very ${element}`;
  if (name === very) return 'major';
  return name === element && effects.some((other) => other['name'] === very) ? 'minor' : undefined;
}

/**
 * Les effets qui changent d'un nombre entier une statistique ou un jet. Ceux d'un Atout ou d'un
 * Handicap sont lus même désactivés : variante d'une gravité, sinon effet de circonstance.
 */
function effectsOf(effects: readonly Raw[], element: string, optional: boolean) {
  const modifiers: Modifier[] = [];
  const rollModifiers: RollModifier[] = [];

  for (const effect of effects) {
    const disabled = !!effect['disabled'];
    if (disabled && !optional) continue;
    const severity = optional ? variant(effect, element, effects) : undefined;
    const conditional =
      (effect['system'] as Raw | undefined)?.['conditionalEffect'] === true || (disabled && !severity);

    for (const { key, value } of changesOf(effect)) {
      const stat = STAT_KEYS[String(key)];
      // Foundry compte le dé de course en faces : un type de dé en vaut deux.
      const amount = Number(value) / (stat === 'runningDie' ? 2 : 1);
      if (!Number.isInteger(amount) || amount === 0) continue;
      const terms = { value: amount, ...(severity && { severity }), ...(conditional && { conditional }) };
      const target = rollTarget(String(key));
      if (stat) modifiers.push({ stat, ...terms });
      else if (target) rollModifiers.push({ ...target, ...terms });
    }
  }
  return { modifiers, rollModifiers };
}

/** Convertit un document d'un compendium Foundry ; `undefined` s'il ne concerne pas la création. */
export function toElement(source: ElementSource, document: Raw, effects: readonly Raw[] = []): GameElement | undefined {
  const kind = ELEMENT_KINDS.find((candidate) => candidate === document['type']);
  if (!kind) return undefined;

  const system = (document['system'] ?? {}) as Raw;
  const name = String(document['name'] ?? '');
  const swid = String(system['swid'] ?? '');

  const key = swid && swid !== 'none' ? swid : slug(name);
  if (isAutomatic(kind, key)) return undefined;
  const { modifiers, rollModifiers } = effectsOf(effects, name, kind === 'edge' || kind === 'hindrance');

  return {
    source,
    kind,
    key,
    foundryId: String(document['_id'] ?? ''),
    name,
    description: String(system['description'] ?? ''),
    data: {
      ...DATA[kind](system),
      ...((kind === 'ancestry' || kind === 'ability') && { bonuses: bonuses(effects) }),
      ...(modifiers.length && { modifiers }),
      ...(rollModifiers.length && { rollModifiers }),
    },
  };
}

export function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
