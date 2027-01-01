import type { Anomaly } from './conformity.js';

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
  rules: UniverseRule[];
}

export interface Universe extends UniverseInput {
  id: string;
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

  const rules = list(input['rules'], codes).map((rule) => parseRule(rule, codes));

  if (codes.size > 0) {
    return { anomalies: [...codes].map(error) };
  }

  return {
    universe: {
      name,
      description: text(input['description']),
      theme: theme as Theme,
      companions: [...new Set(companions as Companion[])],
      rules,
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
