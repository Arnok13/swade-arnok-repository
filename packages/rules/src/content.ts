export const SOURCES = ['core', 'fantasy', 'scifi'] as const;
export type Source = (typeof SOURCES)[number];

/** Modules Foundry VTT reconnus pour chaque source. */
export const FOUNDRY_MODULES: Record<Source, string> = {
  core: 'swade-core-rules',
  fantasy: 'swade-fantasy-companion',
  scifi: 'swade-scifi-companion',
};

export const ELEMENT_KINDS = ['ancestry', 'ability', 'hindrance', 'skill', 'edge', 'power'] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];

export interface GameElement {
  source: Source;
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

export interface FoundryScan {
  dataPath: string;
  modules: FoundryModule[];
}

export interface ImportedSource extends FoundryModule {
  importedAt: string;
  counts: Partial<Record<ElementKind, number>>;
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

export const STATS = ['pace', 'parry', 'toughness', 'armor', 'size'] as const;
export type Stat = (typeof STATS)[number];
export interface Modifier {
  stat: Stat;
  value: number;
}

const STAT_KEYS: Record<string, Stat> = {
  'system.stats.parry.value': 'parry',
  'system.stats.toughness.value': 'toughness',
  'system.stats.toughness.armor': 'armor',
  'system.stats.size': 'size',
  'system.pace': 'pace',
  'system.pace.ground': 'pace',
};

const changes = (effects: readonly Raw[]) =>
  effects
    .filter((effect) => !effect['disabled'])
    .flatMap((effect) => (effect['changes'] ?? (effect['system'] as Raw | undefined)?.['changes'] ?? []) as Raw[]);

/** Les effets qui changent une statistique dérivée d'un nombre entier. */
function modifiers(effects: readonly Raw[]): Modifier[] {
  return changes(effects).flatMap(({ key, value }): Modifier[] => {
    const stat = STAT_KEYS[String(key)];
    const amount = Number(value);
    return stat && Number.isInteger(amount) && amount !== 0 ? [{ stat, value: amount }] : [];
  });
}

/** Convertit un document d'un compendium Foundry ; `undefined` s'il ne concerne pas la création. */
export function toElement(source: Source, document: Raw, effects: readonly Raw[] = []): GameElement | undefined {
  const kind = ELEMENT_KINDS.find((candidate) => candidate === document['type']);
  if (!kind) return undefined;

  const system = (document['system'] ?? {}) as Raw;
  const name = String(document['name'] ?? '');
  const swid = String(system['swid'] ?? '');

  const key = swid && swid !== 'none' ? swid : slug(name);
  if (isAutomatic(kind, key)) return undefined;
  const changed = modifiers(effects);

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
      ...(changed.length && { modifiers: changed }),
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
