import { ATTRIBUTES, type CatalogueElement, elementRef, type StoredElement } from './catalogue.js';
import type { Attribute } from './character.js';
import { type Bonus, type Modifier, type RollModifier, slug } from './content.js';

/** Ce qu'une ascendance change à la création. */
export interface Traits {
  /** Types de dé gagnés au départ par attribut. */
  attributes: Record<Attribute, number>;
  /** Types de dé gagnés au départ, par référence de compétence. */
  skills: Record<string, number>;
  freeEdges: number;
  /** Atouts et Handicaps accordés : ils ne coûtent ni ne rapportent de point. */
  edges: string[];
  hindrances: string[];
  offersHeritage: boolean;
  /** Capacités accordées qui ne sont ni un Atout ni un Handicap. */
  abilities: StoredElement[];
  /** Gravité des Handicaps accordés, quand la capacité la précise. */
  severities: Record<string, 'minor' | 'major'>;
  /** Effets sur les statistiques et les jets, hors Atouts et Handicaps, comptés à part. */
  modifiers: Sourced<Modifier>[];
  rollModifiers: Sourced<RollModifier>[];
}

/** Un effet et le nom de ce qui le cause. */
export type Sourced<T> = T & { source: string };

interface Grant {
  name: string;
  uuid?: string;
  /** Choix fait en composant une ascendance : attribut augmenté, compétence de départ… */
  bonuses?: Bonus[];
}

export function ancestryTraits(
  ancestry: CatalogueElement | undefined,
  catalogue: readonly CatalogueElement[],
  abilities: readonly StoredElement[],
  heritage?: 'edge' | 'agility',
): Traits {
  const traits: Traits = {
    attributes: Object.fromEntries(ATTRIBUTES.map((attribute) => [attribute, 0])) as Traits['attributes'],
    skills: {},
    freeEdges: 0,
    edges: [],
    hindrances: [],
    offersHeritage: false,
    abilities: [],
    severities: {},
    modifiers: [],
    rollModifiers: [],
  };
  if (!ancestry) return traits;

  const known = [...catalogue, ...abilities];
  const bonuses = [...bonusesOf(ancestry)];

  /** Statistiques et jets déjà portés par une capacité, un Atout ou un Handicap accordé. */
  const covered = new Set<string>();

  for (const { name, uuid, bonuses: chosen = [] } of (ancestry.data['grants'] ?? []) as Grant[]) {
    const id = uuid?.split('.').at(-1);
    // Sans identifiant (ascendance propre à un univers), on retrouve la capacité par son nom.
    const found = id
      ? known.find((element) => element.foundryId === id)
      : known.find((element) => element.kind !== 'ancestry' && element.key === slug(name));
    // Certaines capacités ne font que reprendre un Handicap ou un Atout (« Ogres-Clumsy »),
    // et une version remplacée par un compagnon n'est plus au catalogue : on le retrouve par son nom.
    const key = slug(name.replace(/\([^)]*\)/g, ''));
    const named = catalogue.find(
      (element) => (element.kind === 'edge' || element.kind === 'hindrance') && element.key === key,
    );
    const granted = found?.kind === 'edge' || found?.kind === 'hindrance' ? found : (named ?? found);
    bonuses.push(...chosen);
    if (found?.kind === 'ability') bonuses.push(...bonusesOf(found));
    const resolved = granted?.kind === 'edge' || granted?.kind === 'hindrance';
    // Ceux d'un Atout ou d'un Handicap s'appliquent déjà parce que le personnage le possède.
    if (found?.kind === 'ability' && !resolved) {
      traits.abilities.push(found);
      addEffects(traits, found);
    }
    for (const element of [granted, found]) {
      if (element) for (const effect of [...modifiersOf(element), ...rollsOf(element)]) covered.add(targetOf(effect));
    }

    if (granted?.kind === 'edge') traits.edges.push(elementRef('edge', granted.key));
    if (granted?.kind === 'hindrance') {
      const ref = elementRef('hindrance', granted.key);
      traits.hindrances.push(ref);
      if (/\((major|majeur)\)/i.test(name)) traits.severities[ref] = 'major';
    }
    if (slug(name) === 'adaptable') traits.freeEdges += 1;
    if (slug(name) === 'heritage') traits.offersHeritage = true;
  }

  if (traits.offersHeritage && heritage === 'edge') traits.freeEdges += 1;
  if (traits.offersHeritage && heritage === 'agility') traits.attributes.agility += 1;

  // L'ascendance répète souvent les effets de ses capacités : on ne les compte qu'une fois.
  addEffects(traits, ancestry, covered);

  for (const { trait, key, steps } of bonuses) {
    if (trait === 'attribute') {
      traits.attributes[key as Attribute] += steps;
    } else {
      const ref = elementRef('skill', key);
      traits.skills[ref] = (traits.skills[ref] ?? 0) + steps;
    }
  }
  return traits;
}

export const bonusesOf = (element: StoredElement) => (element.data['bonuses'] ?? []) as Bonus[];
export const modifiersOf = (element: StoredElement) => (element.data['modifiers'] ?? []) as Modifier[];
export const rollsOf = (element: StoredElement) => (element.data['rollModifiers'] ?? []) as RollModifier[];

const targetOf = (effect: Modifier | RollModifier): string =>
  'stat' in effect ? effect.stat : `${effect.trait}:${effect.key ?? ''}`;

export function addEffects(traits: Traits, element: StoredElement, except: ReadonlySet<string> = new Set()): void {
  const sourced = <T extends Modifier | RollModifier>(effects: T[]) =>
    effects.filter((effect) => !except.has(targetOf(effect))).map((effect) => ({ ...effect, source: element.name }));
  traits.modifiers.push(...sourced(modifiersOf(element)));
  traits.rollModifiers.push(...sourced(rollsOf(element)));
}
