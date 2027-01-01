import { ATTRIBUTES, type CatalogueElement, type CatalogueKind, RANKS, type Requirement, SEVERITIES } from '@swade-repo/rules';

/** Caractéristiques sur lesquelles on filtre et trie, selon la nature. */
export type Facet = 'severity' | 'attribute' | 'category' | 'rank';

export const FACETS: Record<CatalogueKind, readonly Facet[]> = {
  ancestry: [],
  hindrance: ['severity'],
  skill: ['attribute'],
  edge: ['category', 'rank'],
  power: ['rank'],
};

const ORDER: Record<Facet, readonly string[] | undefined> = {
  severity: SEVERITIES,
  attribute: ATTRIBUTES,
  rank: RANKS,
  category: undefined, // texte libre : ordre alphabétique
};

export function facetValue({ kind, data }: CatalogueElement, facet: Facet): string {
  // Le rang d'un Atout est l'un de ses prérequis ; sans lui, il est Novice.
  if (facet === 'rank' && kind === 'edge') {
    const rank = ((data['requirements'] ?? []) as Requirement[]).find((requirement) => requirement.type === 'rank');
    return RANKS[rank?.value ?? 0] ?? RANKS[0];
  }
  return String(data[facet] ?? '');
}

export function compareFacet(facet: Facet, a: string, b: string): number {
  const order = ORDER[facet];
  return order ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b, 'fr');
}

/** Clé de traduction d'une valeur, ou la valeur elle-même pour une catégorie. */
export function facetLabel(facet: Facet, value: string): { key?: string; text?: string } {
  if (facet === 'category') return value ? { text: value } : { key: 'catalogue.noCategory' };
  const group = { severity: 'severities', attribute: 'attributes', rank: 'ranks' }[facet];
  return { key: `${group}.${value}` };
}
