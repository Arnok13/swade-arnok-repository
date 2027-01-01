import { type CatalogueElement, elementRef, type Requirement } from './catalogue.js';
import type { Anomaly } from './conformity.js';

/** Ce que possède le personnage, ascendance comprise. */
export interface Holdings {
  rank: number;
  attributes: Record<string, number>;
  skills: ReadonlyMap<string, number>;
  edges: readonly string[];
  hindrances: readonly string[];
  powers: readonly string[];
}

/** Foundry connaît plus de sortes de prérequis que la saisie d'un élément propre. */
type Raw = Omit<Requirement, 'type'> & { type: string; combinator?: string };
/** `undefined` : le moteur ne sait pas trancher. */
type Verdict = boolean | undefined;

/** Les conditions « et » sont toutes exigées ; une seule des conditions « ou » suffit. */
export function checkRequirements(
  element: CatalogueElement,
  holdings: Holdings,
  catalogue: ReadonlyMap<string, CatalogueElement>,
  isPlayer: boolean,
): Anomaly[] {
  const requirements = ((element.data['requirements'] ?? []) as Raw[]).filter(
    ({ type }) => isPlayer || type !== 'rank',
  );
  const name = element.name;
  const anomalies: Anomaly[] = [];
  const manual = (params: Params): Anomaly => ({
    code: 'requirement.manual',
    severity: 'warning',
    params: { name, ...params },
  });

  for (const requirement of requirements.filter(({ combinator }) => combinator !== 'or')) {
    const met = verdict(requirement, holdings, catalogue);
    if (met === undefined) anomalies.push(manual(describe(requirement, catalogue)));
    if (met === false) {
      anomalies.push({
        code: `requirement.${requirement.type}`,
        severity: 'error',
        params: { name, ...describe(requirement, catalogue) },
      });
    }
  }

  const alternatives = requirements.filter(({ combinator }) => combinator === 'or');
  if (alternatives.length) {
    const verdicts = alternatives.map((requirement) => verdict(requirement, holdings, catalogue));
    const described = alternatives.map((alternative) => describe(alternative, catalogue));
    const params = { type: 'any', target: described.map(({ target, value }) => (value ? `${target} d${value}` : target)).join(' / ') };
    if (!verdicts.includes(true)) {
      anomalies.push(
        verdicts.includes(undefined)
          ? manual(params)
          : { code: 'requirement.any', severity: 'error', params: { name, ...params } },
      );
    }
  }
  return anomalies;
}

function verdict(
  { type, selector = '', value = 0 }: Raw,
  holdings: Holdings,
  catalogue: ReadonlyMap<string, CatalogueElement>,
): Verdict {
  // Les Atouts réservés aux Jokers concernent les PJ et les PNJ importants : on ne les bloque pas.
  if (type === 'wildCard') return true;
  if (type === 'rank') return holdings.rank >= value;
  if (type === 'attribute') return (holdings.attributes[selector] ?? 0) >= value;
  if (type === 'skill') return (holdings.skills.get(elementRef('skill', selector)) ?? 0) >= value;
  if (type !== 'edge' && type !== 'hindrance' && type !== 'power') return undefined;

  const ref = elementRef(type, selector);
  const held = { edge: holdings.edges, hindrance: holdings.hindrances, power: holdings.powers }[type];
  const target = catalogue.get(ref);
  if (held.includes(ref)) return true;

  const arcane = held.some((edge) => catalogue.get(edge)?.data['isArcaneBackground']);
  // « Arcanes (au choix) » est satisfait par n'importe quel Atout Arcanes.
  if (arcane && target && /\(any\)/i.test(target.name)) return true;
  // Cible absente du catalogue (spécialité d'Arcanes, capacité…) : à vérifier par le MJ.
  if (!target && (arcane || !selector.startsWith('arcane-background'))) return undefined;
  return false;
}

type Params = { type: string; target: string | number; value?: number };

/** Données d'un prérequis, que l'interface traduit : nature, cible, et dé ou rang. */
function describe(
  { type, selector = '', value, label }: Raw,
  catalogue: ReadonlyMap<string, CatalogueElement>,
): Params {
  if (type === 'rank') return { type, target: value ?? 0 };
  const target = type === 'attribute' ? selector : (catalogue.get(elementRef(type, selector))?.name ?? label ?? selector);
  return type === 'attribute' || type === 'skill' ? { type, target, value } : { type, target };
}
