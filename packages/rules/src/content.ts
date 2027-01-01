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

/** Convertit un document d'un compendium Foundry ; `undefined` s'il ne concerne pas la création. */
export function toElement(source: Source, document: Raw): GameElement | undefined {
  const kind = ELEMENT_KINDS.find((candidate) => candidate === document['type']);
  if (!kind) return undefined;

  const system = (document['system'] ?? {}) as Raw;
  const name = String(document['name'] ?? '');
  const swid = String(system['swid'] ?? '');

  const key = swid && swid !== 'none' ? swid : slug(name);
  if (isAutomatic(kind, key)) return undefined;

  return {
    source,
    kind,
    key,
    foundryId: String(document['_id'] ?? ''),
    name,
    description: String(system['description'] ?? ''),
    data: DATA[kind](system),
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
