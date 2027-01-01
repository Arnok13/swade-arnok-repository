import { type CatalogueElement, elementRef, RANKS, type Requirement } from '@swade-repo/rules';

/** Partie d'un résumé : clé de traduction, texte déjà lisible, ou les deux. */
type Part = { key?: string; text?: string };

/** Résumé d'un élément sur une ligne : gravité, attribut, rang ou prérequis. La catégorie est affichée à part. */
export function summaryText(
  element: CatalogueElement,
  names: ReadonlyMap<string, string>,
  t: (key: string) => string,
): string {
  return parts(element, names)
    .map(({ key, text }) => [key && t(key), text].filter(Boolean).join(' '))
    .join(', ');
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

/** Icônes des catégories d'Atouts ; le nom reste toujours écrit à côté. */
const CATEGORY_ICONS: Record<string, string> = {
  Background: 'person',
  Combat: 'sports_martial_arts',
  Leadership: 'flag',
  Power: 'bolt',
  Professional: 'work',
  Social: 'forum',
  Weird: 'visibility',
  Legendary: 'military_tech',
  'Arcane Background': 'auto_awesome',
  Cyberware: 'memory',
  '': 'help_outline',
};

/** Les autres catégories (domaines des compagnons : Wizard, Druid, Warper…) partagent une icône. */
export const categoryIcon = (category: unknown): string => CATEGORY_ICONS[String(category ?? '')] ?? 'auto_fix_high';
