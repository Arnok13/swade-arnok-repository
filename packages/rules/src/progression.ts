import { ATTRIBUTES, type CatalogueElement } from './catalogue.js';
import type { Attribute, Character } from './character.js';
import type { Anomaly } from './conformity.js';
import { checkRequirements, type Holdings } from './requirements.js';

export const PROGRESSION_TYPES = ['pending', 'edge', 'skill', 'skills', 'attribute', 'hindrance'] as const;
export type ProgressionType = (typeof PROGRESSION_TYPES)[number];

/** `targets` : références d'éléments, ou clé de l'attribut. */
export interface Progression {
  type: ProgressionType;
  targets: string[];
}

/** Ce qu'une progression a changé ; `half` : première moitié du rachat d'un Handicap Majeur. */
export interface ProgressionChange {
  ref: string;
  die?: number;
  hindrance?: 'reduced' | 'removed' | 'half';
}

export interface AppliedProgression {
  number: number;
  /** Rang au moment de la progression. */
  rank: number;
  type: ProgressionType;
  /** Vide tant que la progression n'est pas précisée. */
  changes: ProgressionChange[];
}

/** La fiche telle qu'elle est après les progressions. */
export interface Effective {
  attributes: Character['attributes'];
  /** Dés de toutes les compétences possédées. */
  skills: Record<string, number>;
  /** Atouts choisis, sans ceux de l'ascendance. */
  edges: string[];
  hindrances: Character['hindrances'];
}

const DICE = [4, 6, 8, 10, 12, 13, 14];
const D12 = DICE.indexOf(12);
const LEGENDARY = 4;

export const rankOfAdvances = (advances: number): number => Math.min(LEGENDARY, Math.floor(advances / 4));

/** Les progressions d'un PJ ; les fiches antérieures n'en ont que le nombre. */
export function progressionsOf({ kind, advances, progressions = [] }: Character): Progression[] {
  if (kind === 'npc') return [];
  const pending = Math.max(0, advances - progressions.length);
  return [...progressions, ...Array.from({ length: pending }, (): Progression => ({ type: 'pending', targets: [] }))];
}

/** « Background », et les Atouts Arcanes que Foundry classe à part. */
export const isBackgroundEdge = ({ data }: CatalogueElement): boolean => /background/i.test(String(data['category'] ?? ''));

const TARGETS: Record<ProgressionType, number> = { pending: 0, edge: 1, skill: 1, skills: 2, attribute: 1, hindrance: 1 };

/** Une progression dont on a choisi la nature et toutes les cibles. */
export const isDetailed = ({ type, targets }: Progression): boolean => type !== 'pending' && targets.length >= TARGETS[type];

export interface ProgressionContext {
  catalogue: ReadonlyMap<string, CatalogueElement>;
  /** Types de dé gagnés par l'ascendance, qui repoussent le maximum. */
  bonuses: { attributes: Record<Attribute, number>; skills: Record<string, number> };
  /** Atouts et Handicaps d'ascendance. */
  granted: { edges: readonly string[]; hindrances: readonly string[] };
  powers: readonly string[];
  backgroundEdgesLater?: boolean;
}

/** Applique les progressions dans l'ordre, chacune jugée sur la fiche de ce moment. */
export function applyProgressions(
  created: Effective,
  progressions: readonly Progression[],
  { catalogue, bonuses, granted, powers, backgroundEdgesLater }: ProgressionContext,
): { effective: Effective; progressions: AppliedProgression[]; anomalies: Anomaly[] } {
  const effective = structuredClone(created);
  const anomalies: Anomaly[] = [];
  const halfPaid = new Set<string>();
  const raised: { rank: number; number: number }[] = [];

  const applied = progressions.map(({ type, targets }, index): AppliedProgression => {
    const number = index + 1;
    const rank = rankOfAdvances(number);
    const done: AppliedProgression = { number, rank, type, changes: [] };
    if (!isDetailed({ type, targets })) return done;

    const fail = (code: string, name: string) =>
      anomalies.push({ code: `advance.${code}`, severity: 'error', params: { number, name } });
    const named = (ref: string) => catalogue.get(ref)?.name ?? ref;

    if (type === 'edge') {
      const ref = targets[0]!;
      const edge = catalogue.get(ref);
      if (!edge) {
        anomalies.push({ code: 'element.unknown', severity: 'error', params: { ref } });
        return done;
      }
      if (edge.banned) anomalies.push({ code: 'element.banned', severity: 'error', params: { ref, name: edge.name } });
      if (!backgroundEdgesLater && isBackgroundEdge(edge)) fail('background-edge', edge.name);
      const holdings: Holdings = {
        rank,
        attributes: effective.attributes,
        skills: new Map(Object.entries(effective.skills)),
        edges: [...effective.edges, ...granted.edges],
        hindrances: [...effective.hindrances.map((hindrance) => hindrance.ref), ...granted.hindrances],
        powers,
      };
      anomalies.push(...checkRequirements(edge, holdings, catalogue, true));
      effective.edges.push(ref);
      done.changes.push({ ref });
    } else if (type === 'skill' || type === 'skills') {
      const chosen = targets.slice(0, TARGETS[type]);
      if (new Set(chosen).size < chosen.length) {
        fail('same-skill', named(chosen[0]!));
        return done;
      }
      for (const ref of chosen) {
        const linked = effective.attributes[catalogue.get(ref)?.data['attribute'] as Attribute] ?? 4;
        const current = effective.skills[ref];
        const below = current === undefined || current < linked;
        if (type === 'skill' && below) fail('skill-below', named(ref));
        if (type === 'skills' && !below) fail('skill-not-below', named(ref));
        let next = DICE.indexOf(current ?? 0) + 1;
        const max = D12 + Math.max(0, bonuses.skills[ref] ?? 0);
        if (next > max) {
          fail('die-max', named(ref));
          next = max;
        }
        effective.skills[ref] = DICE[next]!;
        done.changes.push({ ref, die: DICE[next]! });
      }
    } else if (type === 'attribute') {
      const key = targets[0] as Attribute;
      if (!ATTRIBUTES.includes(key)) return done;
      // Une fois par rang ; au rang Légendaire, une progression sur deux.
      const taken = raised.some((other) =>
        rank < LEGENDARY ? other.rank === rank : other.rank === LEGENDARY && other.number === number - 1,
      );
      if (taken) anomalies.push({ code: 'advance.attribute-limit', severity: 'error', params: { number } });
      raised.push({ rank, number });
      let next = DICE.indexOf(effective.attributes[key]) + 1;
      const max = D12 + bonuses.attributes[key];
      if (next > max) {
        anomalies.push({ code: 'advance.die-max', severity: 'error', params: { number, name: key } });
        next = max;
      }
      effective.attributes[key] = DICE[next]!;
      done.changes.push({ ref: key, die: DICE[next]! });
    } else {
      const ref = targets[0]!;
      const held = effective.hindrances.find((hindrance) => hindrance.ref === ref);
      if (!held) {
        fail('hindrance-missing', named(ref));
        return done;
      }
      const onlyMajor = catalogue.get(ref)?.data['severity'] === 'major';
      let outcome: ProgressionChange['hindrance'] = 'removed';
      if (held.severity === 'major' && !onlyMajor) {
        held.severity = 'minor';
        outcome = 'reduced';
      } else if (onlyMajor && !halfPaid.has(ref)) {
        halfPaid.add(ref);
        outcome = 'half';
      } else {
        effective.hindrances.splice(effective.hindrances.indexOf(held), 1);
      }
      done.changes.push({ ref, hindrance: outcome });
    }
    return done;
  });

  return { effective, progressions: applied, anomalies };
}

/** Les mots d'une langue pour raconter une progression. */
export interface ProgressionWords {
  name(ref: string): string;
  attribute(key: string): string;
  removed(name: string): string;
  reduced(name: string): string;
  half(name: string): string;
  and: string;
}

/** « Fiable », « Vigueur d8 », « Athlétisme d6 et Discrétion d6 » ; vide si elle reste à préciser. */
export function describeProgression({ type, changes }: AppliedProgression, words: ProgressionWords): string {
  const die = (value: number) => (value > 12 ? `d12+${value - 12}` : `d${value}`);
  return changes
    .map(({ ref, die: value, hindrance }) => {
      if (hindrance) return words[hindrance](words.name(ref));
      const name = type === 'attribute' ? words.attribute(ref) : words.name(ref);
      return value === undefined ? name : `${name} ${die(value)}`;
    })
    .sort((first, second) => first.localeCompare(second, 'fr'))
    .join(` ${words.and} `);
}
