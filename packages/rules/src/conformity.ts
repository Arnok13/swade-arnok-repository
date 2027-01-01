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
    const waived = anomaly.severity === 'error' && waivers.includes(anomalyId(anomaly));
    return waived ? { ...anomaly, waived } : anomaly;
  });
  const errors = effective.filter((anomaly) => anomaly.severity === 'error');
  const status = !errors.length ? 'compliant' : errors.every((error) => error.waived) ? 'waived' : 'non-compliant';

  return { status, exportable: status !== 'non-compliant', anomalies: effective };
}
