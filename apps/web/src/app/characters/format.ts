/** « d12+1 » au-delà de d12. */
export const dieName = (die: number) => (die > 12 ? `d12+${die - 12}` : `d${die}`);

/** Avec le signe moins typographique. */
export const signed = (value: number) => (value > 0 ? `+${value}` : `−${-value}`);

/** « d6 », « d4−1 ». */
export const runningName = ({ sides, modifier }: { sides: number; modifier: number }) =>
  `d${sides}${modifier ? signed(modifier) : ''}`;

/** Le jet non qualifié figure sur toute fiche, sans qu'on ait à le choisir. */
export const UNSKILLED = { name: 'Unskilled Attempt', die: 'd4−2' };
