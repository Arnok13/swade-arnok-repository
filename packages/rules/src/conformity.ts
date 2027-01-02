export type CharacterKind = 'pc' | 'npc';
export type Severity = 'error' | 'warning';

/** Écart aux règles. `code` est une clé i18n : le moteur ne produit aucun texte affiché. */
export interface Anomaly {
  code: string;
  severity: Severity;
  params?: Record<string, string | number>;
  /** Erreur acceptée par dérogation du MJ. */
  waived?: boolean;
}

export interface Assessment {
  status: 'compliant' | 'waived' | 'non-compliant';
  exportable: boolean;
  anomalies: Anomaly[];
}

/** Écarts qu’une dérogation unique, notée par le seul code, peut couvrir en bloc. */
export const BLANKET: readonly string[] = ['ability.not-allowed'];

/** Ce qu'il reste à remplir : permis par les règles, mais la fiche n'est pas terminée. */
const UNFINISHED = ['attributes.unspent', 'skills.unspent', 'edges.unused', 'hindrances.unused', 'heritage.missing', 'power.count-unused', 'advance.pending'];

/** Désigne un écart précis, chiffres compris : s'il change, la dérogation ne vaut plus. */
export function anomalyId({ code, params = {} }: Anomaly): string {
  const details = Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .sort();
  return [code, ...details].join('|');
}

/**
 * Un PNJ n'est jamais bloqué. Un PJ avec une erreur n'est exportable
 * que si toutes ses erreurs font l'objet d'une dérogation.
 */
export function assess(
  kind: CharacterKind,
  anomalies: readonly Anomaly[],
  waivers: readonly string[] = [],
): Assessment {
  const effective = anomalies.map((anomaly): Anomaly => {
    if (kind === 'npc') return { ...anomaly, severity: 'warning' };
    const covered = waivers.includes(anomalyId(anomaly)) || (BLANKET.includes(anomaly.code) && waivers.includes(anomaly.code));
    const waived = anomaly.severity === 'error' && covered;
    return waived ? { ...anomaly, waived } : anomaly;
  });
  const errors = effective.filter((anomaly) => anomaly.severity === 'error');
  const status = !errors.length ? 'compliant' : errors.every((error) => error.waived) ? 'waived' : 'non-compliant';

  // Une fiche de PJ inachevée s'enregistre, mais ne s'exporte pas.
  const unfinished = kind === 'pc' && effective.some(({ code }) => UNFINISHED.includes(code));
  return { status, exportable: status !== 'non-compliant' && !unfinished, anomalies: effective };
}

export type Status = Assessment['status'] | 'incomplete';

/** Statut affiché. */
export function displayStatus(
  { status, anomalies }: Pick<Assessment, 'status' | 'anomalies'>,
  unnamed = false,
): Status {
  if (status === 'non-compliant') return status;
  return unnamed || anomalies.some(({ code }) => UNFINISHED.includes(code)) ? 'incomplete' : status;
}
