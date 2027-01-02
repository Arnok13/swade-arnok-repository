/** « d12+1 » au-delà de d12. */
export const dieName = (die: number) => (die > 12 ? `d12+${die - 12}` : `d${die}`);

/** Avec le signe moins typographique. */
export const signed = (value: number) => (value > 0 ? `+${value}` : `−${-value}`);
