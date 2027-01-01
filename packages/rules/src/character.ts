import type { ATTRIBUTES } from './catalogue.js';
import type { CharacterKind } from './conformity.js';

export type Attribute = (typeof ATTRIBUTES)[number];

/** Un dé est noté par ses faces ; 13 et 14 désignent d12+1 et d12+2. */
export type Die = number;

export interface Character {
  kind: CharacterKind;
  name: string;
  /** Indice dans `RANKS`. La création se fait au rang Novice. */
  rank: number;
  ancestry?: string;
  /** Choix de l'Héritage (Demi-elfes) : Atout gratuit ou Agilité. */
  heritage?: 'edge' | 'agility';
  attributes: Record<Attribute, Die>;
  skills: { ref: string; die: Die }[];
  hindrances: { ref: string; severity: 'minor' | 'major' }[];
  edges: string[];
  powers: string[];
  /** Nombre de points de Handicaps convertis en argent de départ. */
  extraFunds: number;
  /** Écarts acceptés par le MJ (`anomalyId`). */
  waivers: string[];
}

export function newCharacter(kind: CharacterKind, name: string): Character {
  return {
    kind,
    name,
    rank: 0,
    attributes: { agility: 4, smarts: 4, spirit: 4, strength: 4, vigor: 4 },
    skills: [],
    hindrances: [],
    edges: [],
    powers: [],
    extraFunds: 0,
    waivers: [],
  };
}
