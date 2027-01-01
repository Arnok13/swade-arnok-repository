export type CharacterKind = 'pc' | 'npc';
export type Severity = 'error' | 'warning';

/** Écart aux règles. `code` est une clé i18n : le moteur ne produit aucun texte affiché. */
export interface Anomaly {
  code: string;
  severity: Severity;
  params?: Record<string, string | number>;
}

export interface Assessment {
  status: 'compliant' | 'non-compliant';
  exportable: boolean;
  anomalies: Anomaly[];
}

/** Un PNJ n'est jamais bloqué ; un PJ avec au moins une erreur n'est pas exportable. */
export function assess(kind: CharacterKind, anomalies: readonly Anomaly[]): Assessment {
  const effective = anomalies.map((anomaly): Anomaly =>
    kind === 'npc' ? { ...anomaly, severity: 'warning' } : anomaly,
  );
  const compliant = effective.every((anomaly) => anomaly.severity !== 'error');

  return {
    status: compliant ? 'compliant' : 'non-compliant',
    exportable: compliant,
    anomalies: effective,
  };
}
