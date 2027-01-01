import { cleanDescription } from './catalogue.js';

export interface PowerName {
  ref: string;
  name: string;
}

export interface ArcaneRules {
  /** `undefined` : la description ne permet pas de le dire. */
  startingPowers?: number;
  powerPoints?: number;
  /** Pouvoirs de départ imposés. */
  requiredPowers?: string[];
  /** Seuls pouvoirs autorisés ; `undefined` : la description ne les limite pas. */
  availablePowers?: string[];
  /** Lots de pouvoirs au choix, lorsqu'il y en a plusieurs. */
  packages?: string[][];
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const NUMBER = `(\\d+|${Object.keys(WORDS).join('|')})`;
const toNumber = (word: string) => WORDS[word.toLowerCase()] ?? Number(word);
/** « Label (Trait d8+): pouvoirs. » */
const PACKAGE = /^[\p{L} -]+\([\p{L} ]+ d\d+\+\):\s*(.+)/u;

/** Lit les pouvoirs et points de pouvoir dans la description d'un Atout Arcanes. */
export function arcaneRules(description: string, powers: readonly PowerName[] = []): ArcaneRules {
  // Les phrases sont coupées par des retours à la ligne : seuls les blocs HTML les séparent.
  const lines = cleanDescription(description.replace(/\s+/g, ' '))
    .replace(/<\/(li|p)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/ {2,}/g, ' ')
    .split('\n')
    .map((line) => line.trim());
  const after = (label: RegExp) => lines.map((line) => label.exec(line)?.[1]?.trim()).find(Boolean);
  const find = powerFinder(powers);

  const packages = lines.flatMap((line) => {
    const list = PACKAGE.exec(line)?.[1];
    const found = list ? find(firstSentence(list)) : [];
    return found.length ? [found] : [];
  });
  const points =
    after(/Power Points:\s*(\d+)/i) ?? (packages.length ? after(/(?:has|and) (\d+) (?:dedicated )?Power Points/i) : undefined);
  const starting = after(/Starting Powers:\s*(.+)/i);
  const sentence = starting ? firstSentence(starting) : '';

  const count = starting ? countPowers(sentence) : packages.length ? Math.max(...packages.map((p) => p.length)) : undefined;
  const required = packages.length === 1 ? packages[0]! : find(sentence);
  const listed = packages.length ? packages.flat() : find(after(/Available Powers:\s*(.+)/i) ?? '');
  const available = listed.length ? [...new Set([...listed, ...required])].sort() : undefined;

  return {
    ...(count !== undefined && { startingPowers: count }),
    ...(points && { powerPoints: Number(points) }),
    ...(required.length && { requiredPowers: required }),
    ...(available && { availablePowers: available }),
    ...(packages.length > 1 && { packages }),
  };
}

const firstSentence = (text: string) => text.replace(/\([^)]*\)/g, '').split('.')[0]!.trim();

/** Retrouve les pouvoirs connus cités dans un texte, y compris « boost Trait » pour « Boost/Lower Trait ». */
function powerFinder(powers: readonly PowerName[]): (text: string) => string[] {
  const variants = powers
    .flatMap(({ ref, name }) => {
      const slash = /^([^\s/]+)\/([^\s/]+)(.*)$/.exec(name);
      const names = slash ? [name, slash[1] + slash[3]!, slash[2] + slash[3]!] : [name];
      return names.map((variant) => ({ ref, variant }));
    })
    // Les noms longs d'abord : « Stone Wall » ne doit pas compter aussi pour « Wall ».
    .sort((a, b) => b.variant.length - a.variant.length)
    .map(({ ref, variant }) => ({ ref, pattern: new RegExp(`(?<![\\p{L}])${escape(variant)}(?![\\p{L}])`, 'giu') }));

  return (text) => {
    let rest = text.replace(/\([^)]*\)/g, ' ').replace(/’/g, "'");
    const found = new Set<string>();
    for (const { ref, pattern } of variants) {
      rest = rest.replace(pattern, () => {
        found.add(ref);
        return '|';
      });
    }
    return [...found].sort();
  };
}

const escape = (text: string) => text.replace(/’/g, "'").replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** « 3 », « Any two… », ou des pouvoirs imposés suivis de « and two other powers ». */
function countPowers(sentence: string): number | undefined {
  const plain = new RegExp(`^(?:any )?${NUMBER}\\b`, 'i').exec(sentence)?.[1];
  if (plain) return toNumber(plain);

  const others = new RegExp(`\\band ${NUMBER} other\\b`, 'i').exec(sentence);
  const imposed = (others ? sentence.slice(0, others.index) : sentence)
    .split(/,|\band\b/)
    .map((name) => name.trim())
    .filter(Boolean);

  if (others) return imposed.length + toNumber(others[1]!);
  // Sans autre indication, une liste de noms courts : « Telekinesis and wall walker ».
  return imposed.length > 1 && imposed.every((name) => name.split(/\s+/).length <= 3) ? imposed.length : undefined;
}
