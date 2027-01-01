import type { GameElement } from './content.js';

/** Ligne d'un tableau « Ancestral Abilities » : ce que coûte une capacité. */
export interface AbilityValue {
  /** Identifiant Foundry de la capacité, quand le tableau y renvoie. */
  id?: string;
  name: string;
  /** Une valeur par palier : « -1/-2 » donne deux paliers. */
  values: number[];
  /** Nombre de prises permises ; 0 : sans limite. */
  max: number;
  /** « 2+X » : le coût augmente selon le choix. */
  variable?: boolean;
}

const VALUE = /^[+-]?\d+(\s*\/\s*[+-]?\d+)*(\s*\+\s*X)?$/;
const TIMES = /\s*\((U|\d+|Once[^)]*)\)\s*:?\s*$/i;

/** Lit les coûts dans le tableau HTML d'une page de journal, sans rien en recopier ailleurs. */
export function parseAbilityValues(html: string): AbilityValue[] {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, row]) => {
    const cells = [...row!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => cell!);
    const value = text(cells[0] ?? '').replace(/−/g, '-');
    const detail = cells[1];
    if (!detail || !VALUE.test(value)) return [];

    // Le titre de la ligne avant tout autre gras : le texte peut en mettre sur un lien.
    const label =
      /<span[^>]*lead-bold[^>]*>([\s\S]*?)<\/span>/i.exec(detail)?.[1] ??
      /<strong\b[^>]*>([\s\S]*?)<\/strong>/i.exec(detail)?.[1];
    if (!label) return [];
    const full = text(label).replace(/:\s*$/, '');
    const times = TIMES.exec(full)?.[1];
    const id = /\.(?:Item\.)?([A-Za-z0-9]+)\]\{[^}]*\([^)]*\)\}/.exec(label)?.[1] ?? /Item\.([A-Za-z0-9]+)\]/.exec(label)?.[1];

    return [
      {
        ...(id && { id }),
        name: full.replace(TIMES, '').replace(/([+-]\d+)\s+\1$/, '$1').trim(),
        values: value.replace(/\+\s*X$/, '').split('/').map(Number),
        max: times && /^\d+$/.test(times) ? Number(times) : times && /once/i.test(times) ? 1 : 0,
        ...(/X$/.test(value) && { variable: true }),
      },
    ];
  });
}

const text = (html: string) =>
  html
    .replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Reporte les coûts sur les capacités, par identifiant, sinon par nom. */
export function applyAbilityValues(elements: readonly GameElement[], rows: readonly AbilityValue[]): GameElement[] {
  // Les signes comptent : « Size +1 » et « Size -1 » sont deux capacités.
  const exact = (name: string) => name.toLowerCase().replace(/−/g, '-').replace(/[^a-z0-9+-]/g, '');
  const bare = (name: string) => exact(name.replace(/\([^)]*\)/g, ''));
  const matches = (row: AbilityValue, name: string) =>
    [row.name, ...row.name.split('/')].some((part) => bare(part) === bare(name));
  return elements.map((element) => {
    if (element.kind !== 'ability') return element;
    const row =
      rows.find((candidate) => candidate.id === element.foundryId) ??
      rows.find((candidate) => exact(candidate.name) === exact(element.name)) ??
      rows.find((candidate) => matches(candidate, element.name));
    if (!row) return element;
    const { values, max, variable } = row;
    return { ...element, data: { ...element.data, values, max, ...(variable && { variable }) } };
  });
}
