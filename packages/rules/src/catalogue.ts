import type { Anomaly } from './conformity.js';
import { type ElementKind, type GameElement, isAutomatic, isPackSource, type PackInfo, ROLL_TRAITS, SOURCES, slug, STATS } from './content.js';
import type { Companion } from './universe.js';

/** Natures que le MJ consulte, ajoute et interdit ; les capacités suivent leur ascendance. */
export const CATALOGUE_KINDS = ['ancestry', 'hindrance', 'skill', 'edge', 'power'] as const;
export type CatalogueKind = (typeof CATALOGUE_KINDS)[number];

export const ATTRIBUTES = ['agility', 'smarts', 'spirit', 'strength', 'vigor'] as const;
export const DICE = [4, 6, 8, 10, 12] as const;
export const RANKS = ['Novice', 'Seasoned', 'Veteran', 'Heroic', 'Legendary'] as const;
export const SEVERITIES = ['minor', 'major', 'either'] as const;
export const REQUIREMENT_TYPES = ['rank', 'attribute', 'skill', 'edge', 'other'] as const;

export interface Requirement {
  type: (typeof REQUIREMENT_TYPES)[number];
  /** Attribut, ou clé de la compétence ou de l'Atout exigé. */
  selector?: string;
  /** Indice du rang, ou type de dé. */
  value?: number;
  label?: string;
}

export interface StoredElement {
  id?: string;
  /** Identifiant Foundry, cible des capacités accordées par une ascendance. */
  foundryId?: string;
  source: GameElement['source'] | 'universe';
  kind: ElementKind;
  key: string;
  name: string;
  description: string;
  data: Record<string, unknown>;
}

export interface CatalogueElement extends StoredElement {
  /** Référence stable, utilisée pour les interdits. */
  ref: string;
  banned: boolean;
  /** Origines proposant cet élément, par priorité croissante ; une seule est affichée. */
  versions: StoredElement['source'][];
}

export interface VersionChoice {
  ref: string;
  source: StoredElement['source'];
}

export interface Catalogue {
  elements: CatalogueElement[];
  /** Capacités accordées par les ascendances, non proposées au choix. */
  abilities: StoredElement[];
  /** Sources attendues par l'univers mais pas encore importées. */
  missingSources: GameElement['source'][];
  /** Compendiums personnels importés que l'univers utilise, pour les nommer. */
  packs?: PackInfo[];
}

export type ElementInput = Pick<StoredElement, 'kind' | 'key' | 'name' | 'description' | 'data'>;

const REF = new RegExp(`^(${CATALOGUE_KINDS.join('|')}):[a-z0-9-_]+$`, 'i');

export const isElementRef = (ref: unknown): ref is string => typeof ref === 'string' && REF.test(ref);

/**
 * Référence commune aux versions d'un élément : la ponctuation ne compte pas, ni,
 * pour les ascendances, le singulier ou le pluriel (« Avion » et « Avions »).
 */
export function elementRef(kind: string, key: string): string {
  const words = key.toLowerCase().split(/[-_]/);
  return `${kind}:${(kind === 'ancestry' ? words.map(singular) : words).join('')}`;
}

/** Réécrit une référence enregistrée sous une forme antérieure. */
export function normalizeRef(ref: string): string {
  const [kind = '', key = ''] = ref.split(':');
  return elementRef(kind, key);
}

function singular(word: string): string {
  return word
    .replace(/ves$/, 'f')
    .replace(/ies$/, 'y')
    .replace(/([^s])s$/, '$1');
}

/**
 * Une seule version par élément : celle choisie pour l'univers, sinon la dernière
 * dans l'ordre base, compagnons, compendiums personnels, éléments propres.
 */
export function resolveCatalogue(
  elements: readonly StoredElement[],
  universe: {
    companions: readonly Companion[];
    packs?: readonly string[];
    banned: readonly string[];
    /** Compétences de base choisies pour l'univers ; absentes, celles du livre s'appliquent. */
    coreSkills?: readonly string[];
    versions: readonly VersionChoice[];
  },
): CatalogueElement[] {
  const order: StoredElement['source'][] = [
    ...SOURCES.filter((source) => source === 'core' || universe.companions.includes(source as Companion)),
    ...(universe.packs ?? []).filter(isPackSource),
    'universe',
  ];
  const banned = new Set(universe.banned.map(normalizeRef));
  const core = universe.coreSkills && new Set(universe.coreSkills.map(normalizeRef));
  const chosen = new Map(universe.versions.map(({ ref, source }) => [ref, source]));
  const byRef = new Map<string, Map<StoredElement['source'], StoredElement[]>>();

  for (const source of order) {
    for (const element of elements) {
      if (element.source !== source || element.kind === 'ability' || isAutomatic(element.kind, element.key)) continue;
      const ref = elementRef(element.kind, element.key);
      const sources = byRef.get(ref) ?? new Map<StoredElement['source'], StoredElement[]>();
      byRef.set(ref, sources.set(source, [...(sources.get(source) ?? []), element]));
    }
  }

  return [...byRef]
    .flatMap(([ref, sources]) => {
      const versions = [...sources.keys()];
      const choice = chosen.get(ref);
      const used = choice && sources.has(choice) ? choice : versions[versions.length - 1]!;
      return sources.get(used)!.map((element) => ({
        ...element,
        ...(core && element.kind === 'skill' && { data: { ...element.data, universeCore: core.has(ref) } }),
        ref,
        banned: banned.has(ref),
        versions,
      }));
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Valide un élément propre à un univers ; `element` n'est défini que sans anomalie. */
export function parseElement(input: unknown): { element?: ElementInput; anomalies: Anomaly[] } {
  const raw = record(input);
  const kind = CATALOGUE_KINDS.find((candidate) => candidate === raw['kind']);
  if (!kind) return { anomalies: [error('element.invalid')] };

  const codes = new Set<string>();
  const name = text(raw['name']);
  const key = slug(name);
  if (!key) codes.add('element.name.required');
  if (name.length > 80) codes.add('element.name.too-long');

  const data = DATA[kind](record(raw['data']), codes);

  if (codes.size) return { anomalies: [...codes].map(error) };
  return { element: { kind, key, name, description: text(raw['description']), data }, anomalies: [] };
}

type Raw = Record<string, unknown>;

const DATA: Record<CatalogueKind, (data: Raw, codes: Set<string>) => Raw> = {
  edge: (data, codes) => ({
    category: text(data['category']),
    isArcaneBackground: data['isArcaneBackground'] === true,
    requirements: list(data['requirements']).map((item) => requirement(record(item), codes)),
    ...typedEffects(data, codes, false),
  }),
  hindrance: (data, codes) => {
    const { severity } = data;
    check(oneOf(SEVERITIES, severity), codes);
    return { severity, ...typedEffects(data, codes, true) };
  },
  skill: ({ attribute, isCoreSkill }, codes) => {
    check(oneOf(ATTRIBUTES, attribute), codes);
    return { attribute, isCoreSkill: isCoreSkill === true };
  },
  power: ({ rank, pp }, codes) => {
    check(oneOf(RANKS, rank) && Number.isInteger(pp) && (pp as number) >= 0, codes);
    return { rank, pp };
  },
  ancestry: (data, codes) => {
    const grants = list(data['grants']).map((grant) => ancestryGrant(record(grant), codes));
    return { grants };
  },
};

/** Effets saisis pour un Atout ou un Handicap ; la gravité n'a de sens que pour ce dernier. */
function typedEffects(data: Raw, codes: Set<string>, graded: boolean): Raw {
  const parse = (items: unknown, target: (item: Raw) => [boolean, Raw]) =>
    list(items).map((item) => {
      const raw = record(item);
      const { value, severity, conditional } = raw;
      const note = text(raw['note']);
      const [valid, result] = target(raw);
      const amount = Number.isInteger(value) && value !== 0 && Math.abs(value as number) <= 10;
      if (!valid || !amount || note.length > 120) codes.add('element.effect.invalid');
      return {
        ...result,
        value,
        ...(graded && (severity === 'minor' || severity === 'major') && { severity }),
        ...(conditional === true && { conditional: true }),
        ...(note && { note }),
      };
    });

  const modifiers = parse(data['modifiers'], ({ stat }) => [oneOf(STATS, stat), { stat }]);
  const rollModifiers = parse(data['rollModifiers'], ({ trait, key }) => {
    const keyed = trait === 'skill' || trait === 'attribute';
    const valid = trait === 'attribute' ? oneOf(ATTRIBUTES, key) : !keyed || !!text(key);
    return [oneOf(ROLL_TRAITS, trait) && valid, { trait, ...(keyed && { key: text(key) }) }];
  });
  return { ...(modifiers.length && { modifiers }), ...(rollModifiers.length && { rollModifiers }) };
}

/** Capacité d'une ascendance composée : son coût, et le choix qu'elle porte. */
function ancestryGrant({ name, cost, uuid, bonuses }: Raw, codes: Set<string>): Raw {
  const chosen = list(bonuses).map(record);
  check(
    !!text(name) &&
      (cost === undefined || (Number.isInteger(cost) && Math.abs(cost as number) <= 20)) &&
      chosen.every(
        ({ trait, key, steps }) =>
          (trait === 'attribute' ? oneOf(ATTRIBUTES, key) : trait === 'skill' && !!text(key)) &&
          (steps === 1 || steps === 2),
      ),
    codes,
  );
  return {
    name: text(name),
    ...(cost !== undefined && { cost }),
    ...(text(uuid) && { uuid: text(uuid) }),
    ...(chosen.length && { bonuses: chosen.map(({ trait, key, steps }) => ({ trait, key, steps })) }),
  };
}

function requirement({ type, selector, value, label }: Raw, codes: Set<string>): Requirement {
  const target = text(selector);
  const die = oneOf(DICE, value);
  const parsed: Record<string, [boolean, Requirement]> = {
    rank: [Number.isInteger(value) && RANKS[value as number] !== undefined, { type: 'rank', value: value as number }],
    attribute: [die && oneOf(ATTRIBUTES, target), { type: 'attribute', selector: target, value: value as number }],
    skill: [die && !!target, { type: 'skill', selector: target, value: value as number }],
    edge: [!!target, { type: 'edge', selector: target }],
    other: [!!text(label), { type: 'other', label: text(label) }],
  };
  const [valid, result] = parsed[String(type)] ?? [false, { type: 'other' }];
  if (!valid) codes.add('element.requirement.invalid');
  return result;
}

/** Les liens et images Foundry n'ont pas de sens hors de Foundry. */
export function cleanDescription(html: string): string {
  return html
    .replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, '$1')
    .replace(/<img\b[^>]*>/gi, '')
    .trim();
}

function check(valid: boolean, codes: Set<string>): void {
  if (!valid) codes.add('element.data.invalid');
}

const oneOf = (values: readonly unknown[], value: unknown) => values.includes(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const record = (value: unknown) =>
  (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
const error = (code: string): Anomaly => ({ code, severity: 'error' });
