import type { ProgressionWords } from '@swade-repo/rules';
/** « d12+1 » au-delà de d12. */
export const dieName = (die: number) => (die > 12 ? `d12+${die - 12}` : `d${die}`);

/** Avec le signe moins typographique. */
export const signed = (value: number) => (value > 0 ? `+${value}` : `−${-value}`);

/** « d6 », « d4−1 ». */
export const runningName = ({ sides, modifier }: { sides: number; modifier: number }) =>
  `d${sides}${modifier ? signed(modifier) : ''}`;

/** Le jet non qualifié figure sur toute fiche, sans qu'on ait à le choisir. */
export const UNSKILLED = { name: 'Unskilled Attempt', die: 'd4−2' };

/** Les mots du langage courant pour raconter une progression. */
export function progressionWords(
  translate: (key: string, params?: Record<string, unknown>) => string,
  name: (ref: string) => string,
): ProgressionWords {
  const phrase = (key: string) => (target: string) => translate(`progressions.${key}`, { name: target });
  return {
    name,
    attribute: (key) => translate(`attributes.${key}`),
    removed: phrase('removed'),
    reduced: phrase('reduced'),
    half: phrase('half'),
    and: translate('progressions.and'),
  };
}
