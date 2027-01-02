import { isPortrait } from './universe.js';
import { ATTRIBUTES, DICE, isElementRef, RANKS, SEVERITIES } from './catalogue.js';
import type { Anomaly, CharacterKind, Status } from './conformity.js';

export type Attribute = (typeof ATTRIBUTES)[number];

/** Un dé est noté par ses faces ; 13 et 14 désignent d12+1 et d12+2. */
export type Die = number;

export interface Character {
  kind: CharacterKind;
  name: string;
  /** PNJ Joker ; un PJ l'est toujours et laisse la case vide. */
  wildcard: boolean;
  /** Nombre de progressions ; il donne le rang. */
  advances: number;
  /** Indice dans `RANKS`, déduit de `advances`. */
  rank: number;
  ancestry?: string;
  /** Choix de l'Héritage (Demi-elfes) : Atout gratuit ou Agilité. */
  heritage?: 'edge' | 'agility';
  attributes: Record<Attribute, Die>;
  skills: { ref: string; die: Die }[];
  hindrances: { ref: string; severity: 'minor' | 'major' }[];
  edges: string[];
  powers: string[];
  /** Capacités attribuées en plus de l'ascendance (identifiants). */
  abilities: string[];
  /** Nombre de points de Handicaps convertis en argent de départ. */
  extraFunds: number;
  /** Écarts acceptés par le MJ (`anomalyId`). */
  waivers: string[];
  /** Image facultative, en `data:`. */
  portrait?: string;
  /** Métier ou rôle, en texte libre. */
  occupation: string;
  /** Nom du joueur d'un PJ, facultatif. */
  player: string;
  /** Textes libres : description physique et histoire du personnage. */
  appearance: string;
  backstory: string;
}

export const STORY_MAX_LENGTH = 5000;

export function newCharacter(kind: CharacterKind, name: string): Character {
  return {
    kind,
    name,
    wildcard: false,
    advances: 0,
    rank: 0,
    attributes: { agility: 4, smarts: 4, spirit: 4, strength: 4, vigor: 4 },
    skills: [],
    hindrances: [],
    edges: [],
    powers: [],
    abilities: [],
    extraFunds: 0,
    waivers: [],
    occupation: '',
    player: '',
    appearance: '',
    backstory: '',
  };
}

/** Novice de 0 à 3 progressions, puis un rang toutes les 4, jusqu'à Légendaire à 16. */
export const rankOfAdvances = (advances: number): number => Math.min(RANKS.length - 1, Math.floor(advances / 4));

/** Valide la saisie d'un personnage ; `character` n'est défini que sans anomalie. */
export function parseCharacter(input: unknown): { character?: Character; anomalies: Anomaly[] } {
  const raw = record(input);
  const codes = new Set<string>();
  const require = (valid: boolean) => {
    if (!valid) codes.add('character.invalid');
  };

  const name = typeof raw['name'] === 'string' ? raw['name'].trim() : '';
  if (!name) codes.add('character.name.required');
  if (name.length > 80) codes.add('character.name.too-long');

  const kind = raw['kind'] === 'npc' ? 'npc' : 'pc';
  require(raw['kind'] === 'pc' || raw['kind'] === 'npc');
  // Les fiches antérieures n'avaient que le rang.
  const advances = (raw['advances'] ?? Number(raw['rank']) * 4) as number;
  require(Number.isInteger(advances) && advances >= 0 && advances <= 100);
  const rank = rankOfAdvances(advances);
  const extraFunds = raw['extraFunds'] as number;
  require(Number.isInteger(extraFunds) && extraFunds >= 0 && extraFunds <= 20);

  const { ancestry, heritage } = raw;
  require(ancestry === undefined || isElementRef(ancestry));
  require(heritage === undefined || heritage === 'edge' || heritage === 'agility');

  const list = (value: unknown): unknown[] => {
    require(Array.isArray(value));
    return Array.isArray(value) ? value : [];
  };
  const die = (value: unknown) => (DICE as readonly unknown[]).includes(value);
  const ref = (value: unknown) => {
    require(isElementRef(value));
    return value as string;
  };

  const attributes = Object.fromEntries(
    ATTRIBUTES.map((attribute) => {
      const value = record(raw['attributes'])[attribute];
      require(die(value));
      return [attribute, value as number];
    }),
  ) as Character['attributes'];
  const skills = list(raw['skills']).map((item) => {
    const skill = record(item);
    require(die(skill['die']));
    return { ref: ref(skill['ref']), die: skill['die'] as number };
  });
  const hindrances = list(raw['hindrances']).map((item) => {
    const hindrance = record(item);
    require((SEVERITIES as readonly unknown[]).includes(hindrance['severity']) && hindrance['severity'] !== 'either');
    return { ref: ref(hindrance['ref']), severity: hindrance['severity'] as 'minor' | 'major' };
  });
  const edges = list(raw['edges']).map(ref);
  const powers = list(raw['powers']).map(ref);
  const abilities = list(raw['abilities'] ?? []).map((id) => {
    require(typeof id === 'string' && /^[\w-]{1,64}$/.test(id));
    return id as string;
  });
  const waivers = list(raw['waivers']).map((waiver) => {
    require(typeof waiver === 'string' && waiver.length <= 500);
    return waiver as string;
  });
  const text = (value: unknown = '') => {
    require(typeof value === 'string' && value.length <= STORY_MAX_LENGTH);
    return value as string;
  };
  const occupation = typeof raw['occupation'] === 'string' ? raw['occupation'].trim() : '';
  require(occupation.length <= 80);
  const player = typeof raw['player'] === 'string' ? raw['player'].trim() : '';
  require(player.length <= 80);
  const portrait = raw['portrait'] || undefined;
  require(portrait === undefined || isPortrait(portrait));
  const appearance = text(raw['appearance']);
  const backstory = text(raw['backstory']);

  if (codes.size) return { anomalies: [...codes].map((code) => ({ code, severity: 'error' })) };
  return {
    character: {
      kind,
      name,
      wildcard: kind === 'npc' && raw['wildcard'] === true,
      advances,
      rank,
      ...(ancestry !== undefined && { ancestry: ancestry as string }),
      ...(heritage !== undefined && { heritage: heritage as Character['heritage'] }),
      attributes,
      skills,
      hindrances,
      edges,
      powers,
      abilities,
      extraFunds,
      waivers,
      ...(portrait !== undefined && { portrait: portrait as string }),
      occupation,
      player,
      appearance,
      backstory,
    },
    anomalies: [],
  };
}

const record = (value: unknown) =>
  (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;

/** Ligne de la liste des personnages d'un univers. */
export interface CharacterSummary {
  id: string;
  name: string;
  kind: CharacterKind;
  rank: number;
  /** Nom de l'ascendance, si elle est connue du catalogue. */
  ancestry?: string;
  status: Status;
}
