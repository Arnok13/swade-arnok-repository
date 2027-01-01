import { type CatalogueElement, elementRef, RANKS, type Requirement } from '@swade-repo/rules';

/** Partie d'un résumé : clé de traduction, texte déjà lisible, ou les deux. */
type Part = { key?: string; text?: string };

/** Résumé d'un élément sur une ligne : gravité, attribut, rang ou prérequis. */
export function summaryText(
  element: CatalogueElement,
  names: ReadonlyMap<string, string>,
  t: (key: string) => string,
): string {
  const summary = parts(element, names)
    .map(({ key, text }) => [key && t(key), text].filter(Boolean).join(' '))
    .join(', ');
  return element.kind === 'edge' ? [element.data['category'], summary].filter(Boolean).join(' · ') : summary;
}

function parts({ kind, data }: CatalogueElement, names: ReadonlyMap<string, string>): Part[] {
  if (kind === 'hindrance') return [{ key: `severities.${data['severity']}` }];
  if (kind === 'skill') return [{ key: `attributes.${data['attribute']}` }];
  if (kind === 'power') return [{ key: `ranks.${data['rank']}` }, { text: `${data['pp']} PP` }];
  if (kind === 'ancestry') return ((data['grants'] ?? []) as { name: string }[]).map(({ name }) => ({ text: name }));
  return ((data['requirements'] ?? []) as Requirement[]).map((item) => requirement(item, names));
}

function requirement({ type, selector = '', value = 0, label }: Requirement, names: ReadonlyMap<string, string>): Part {
  const name = (kind: string) => names.get(elementRef(kind, selector)) ?? selector;
  if (type === 'rank') return { key: `ranks.${RANKS[value]}` };
  if (type === 'attribute') return { key: `attributes.${selector}`, text: `d${value}+` };
  if (type === 'skill') return { text: `${name('skill')} d${value}+` };
  if (type === 'edge') return { text: name('edge') };
  return { text: label ?? '' };
}
