import { ATTRIBUTES, type CatalogueElement, elementRef, type StoredElement } from './catalogue.js';
import type { Attribute } from './character.js';
import { type Bonus, slug } from './content.js';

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
}

interface Grant {
  name: string;
  uuid?: string;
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
  };
  if (!ancestry) return traits;

  const known = [...catalogue, ...abilities];
  const bonuses = [...bonusesOf(ancestry)];

  for (const { name, uuid } of (ancestry.data['grants'] ?? []) as Grant[]) {
    const id = uuid?.split('.').at(-1);
    // Sans identifiant (ascendance propre à un univers), on retrouve la capacité par son nom.
    const granted = id
      ? known.find((element) => element.foundryId === id)
      : known.find((element) => element.kind !== 'ancestry' && element.key === slug(name));

    if (granted?.kind === 'edge') traits.edges.push(elementRef('edge', granted.key));
    if (granted?.kind === 'hindrance') traits.hindrances.push(elementRef('hindrance', granted.key));
    if (granted?.kind === 'ability') bonuses.push(...bonusesOf(granted));
    if (slug(name) === 'adaptable') traits.freeEdges += 1;
    if (slug(name) === 'heritage') traits.offersHeritage = true;
  }

  if (traits.offersHeritage && heritage === 'edge') traits.freeEdges += 1;
  if (traits.offersHeritage && heritage === 'agility') traits.attributes.agility += 1;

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

const bonusesOf = (element: StoredElement) => (element.data['bonuses'] ?? []) as Bonus[];
