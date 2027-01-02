import type { Anomaly } from './conformity.js';
import { isPackSource, type PackSource } from './content.js';

export const THEMES = ['neutral', 'fantasy', 'western', 'scifi', 'horror', 'superpowers'] as const;
export type Theme = (typeof THEMES)[number];

/** Compagnons pris en charge ; Horreur puis Super-pouvoirs viendront ensuite. */
export const COMPANIONS = ['fantasy', 'scifi'] as const;
export type Companion = (typeof COMPANIONS)[number];

export const EFFECT_TARGETS = ['attributePoints', 'skillPoints', 'freeEdges', 'maxHindrancePoints'] as const;
export type EffectTarget = (typeof EFFECT_TARGETS)[number];

export const NAME_MAX_LENGTH = 80;
export const EFFECT_MAX_AMOUNT = 100;

export interface Effect {
  target: EffectTarget;
  amount: number;
}

/** Sans effet, une règle est un simple texte rappelé au MJ. */
export interface UniverseRule {
  name: string;
  description: string;
  effects: Effect[];
}

export interface UniverseInput {
  name: string;
  description: string;
  theme: Theme;
  companions: Companion[];
  /** Compendiums personnels utilisés. */
  packs?: PackSource[];
  rules: UniverseRule[];
  /** Total de points d'une ascendance composée ; 2 dans la règle de base. */
  ancestryPoints?: number;
  /** Autorise les Atouts de Background en progression ; par défaut, la création seulement. */
  backgroundEdgesLater?: boolean;
}

export const ANCESTRY_POINTS = 2;

export interface Universe extends UniverseInput {
  id: string;
  /** Hors de `UniverseInput` : modifier l'univers ne l'efface pas. */
  logo?: string;
  /** Adresse de l'image de fond, servie à part pour ne pas alourdir les listes. */
  background?: string;
}

export type CreationBudget = Record<EffectTarget, number>;

const CORE_BUDGET: CreationBudget = { attributePoints: 5, skillPoints: 12, freeEdges: 0, maxHindrancePoints: 4 };

export function creationBudget(rules: readonly UniverseRule[]): CreationBudget {
  const budget = { ...CORE_BUDGET };
  for (const { target, amount } of rules.flatMap((rule) => rule.effects)) {
    budget[target] += amount;
  }
  for (const target of EFFECT_TARGETS) {
    budget[target] = Math.max(0, budget[target]);
  }
  return budget;
}

/** Normalise une saisie non fiable ; `universe` n'est défini que sans anomalie. */
export function parseUniverse(input: unknown): { universe?: UniverseInput; anomalies: Anomaly[] } {
  const codes = new Set<string>();

  if (!isRecord(input)) {
    return { anomalies: [error('universe.invalid')] };
  }

  const name = text(input['name']);
  if (!name) codes.add('universe.name.required');
  if (name.length > NAME_MAX_LENGTH) codes.add('universe.name.too-long');

  const theme = input['theme'] ?? 'neutral';
  if (!isOneOf(THEMES, theme)) codes.add('universe.theme.unknown');

  const companions = list(input['companions'], codes);
  if (!companions.every((companion) => isOneOf(COMPANIONS, companion))) codes.add('universe.companion.unknown');

  const packs = list(input['packs'], codes);
  if (!packs.every(isPackSource)) codes.add('universe.pack.unknown');

  const rules = list(input['rules'], codes).map((rule) => parseRule(rule, codes));

  const ancestryPoints = (input['ancestryPoints'] ?? ANCESTRY_POINTS) as number;
  if (!Number.isInteger(ancestryPoints) || ancestryPoints < -10 || ancestryPoints > 20) codes.add('universe.ancestry-points');

  if (codes.size > 0) {
    return { anomalies: [...codes].map(error) };
  }

  return {
    universe: {
      name,
      description: text(input['description']),
      theme: theme as Theme,
      companions: [...new Set(companions as Companion[])],
      packs: [...new Set(packs as PackSource[])],
      rules,
      ancestryPoints,
      backgroundEdgesLater: input['backgroundEdgesLater'] === true,
    },
    anomalies: [],
  };
}

function parseRule(input: unknown, codes: Set<string>): UniverseRule {
  const rule = isRecord(input) ? input : {};
  const name = text(rule['name']);
  if (!name) codes.add('universe.rule.name.required');

  const effects = list(rule['effects'], codes).map((effect) => {
    const { target, amount } = isRecord(effect) ? effect : ({} as Record<string, unknown>);
    const validAmount =
      Number.isInteger(amount) && amount !== 0 && Math.abs(amount as number) <= EFFECT_MAX_AMOUNT;
    if (!isOneOf(EFFECT_TARGETS, target) || !validAmount) codes.add('universe.rule.effect.invalid');
    return { target: target as EffectTarget, amount: amount as number };
  });

  return { name, description: text(rule['description']), effects };
}

function list(value: unknown, codes: Set<string>): unknown[] {
  if (value === undefined) return [];
  if (Array.isArray(value)) return value;
  codes.add('universe.invalid');
  return [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value);
}

function error(code: string): Anomaly {
  return { code, severity: 'error' };
}

/** Logo propre à un univers : image matricielle en `data:`, le SVG pouvant porter du script. */
const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_LOGO_LENGTH = 90_000;

export const isLogo = (logo: unknown): logo is string =>
  typeof logo === 'string' && logo.length <= MAX_LOGO_LENGTH && LOGO.test(logo);

export const MAX_BACKGROUND_LENGTH = 1_500_000;

/** Image de fond, mêmes formats que le logo. */
export const isBackground = (image: unknown): image is string =>
  typeof image === 'string' && image.length <= MAX_BACKGROUND_LENGTH && LOGO.test(image);

export const MAX_PORTRAIT_LENGTH = 400_000;

/** Portrait d'un personnage, mêmes formats que le logo. */
export const isPortrait = (image: unknown): image is string =>
  typeof image === 'string' && image.length <= MAX_PORTRAIT_LENGTH && LOGO.test(image);
