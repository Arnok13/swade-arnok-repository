import { type Anomaly, ATTRIBUTES, RANKS } from '@swade-repo/rules';

type Translate = (key: string, params?: Record<string, unknown>) => string;

/** Phrase d'un écart : le moteur ne donne qu'un code et ses données. */
export function anomalyText(
  { code, params = {} }: Anomaly,
  names: ReadonlyMap<string, string>,
  t: Translate,
): string {
  const attribute = (value: string) =>
    ATTRIBUTES.reduce((text, key) => text.replaceAll(new RegExp(`\\b${key}\\b`, 'g'), t(`attributes.${key}`)), value);
  const name = params['name'] ?? names.get(String(params['ref'])) ?? params['ref'];

  if (code === 'advance.die-max') return t(`anomalies.${code}`, { ...params, name: attribute(String(params['name'])) });
  if (code === 'attribute.die-invalid') return t(`anomalies.${code}`, { name: t(`attributes.${params['attribute']}`) });
  if (!code.startsWith('requirement.')) return t(`anomalies.${code}`, { ...params, name });

  const { type, target, value } = params;
  const requirement =
    type === 'rank'
      ? t(`ranks.${RANKS[target as number]}`)
      : [attribute(String(target)), value ? `d${value}+` : ''].filter(Boolean).join(' ');
  return t(`anomalies.${code}`, { name, requirement });
}
