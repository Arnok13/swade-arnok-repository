import { modifiersOf, rollsOf } from './ancestry.js';
import { arcaneRules } from './arcane.js';
import { type CatalogueElement, elementRef } from './catalogue.js';
import type { Attribute, Character } from './character.js';
import type { CreationContext, CreationResult, InPlayEffect } from './creation.js';
import { describeProgression, type ProgressionWords } from './progression.js';

/**
 * Traductions et résumés du Torgan Stat Bloc. Les résumés viennent d'ouvrages officiels : ils
 * sont lus dans un fichier local, jamais versionnés. Clés : nom anglais en minuscules, sauf
 * `summaries` et `actions`, indexés par le nom français de l'Atout.
 */
export interface StatBlocLexicon {
  ancestries?: Record<string, string>;
  skills?: Record<string, string>;
  edges?: Record<string, string>;
  hindrances?: Record<string, string>;
  summaries?: Record<string, string>;
  actions?: Record<string, string>;
}

const NBSP = '\u00a0';
const RANK_NAMES = ['Novice', 'Aguerri', 'Vétéran', 'Héroïque', 'Légendaire'];
/** Ordre alphabétique français : Agilité, Âme, Force, Intellect, Vigueur. */
const ATTRIBUTE_COLUMNS: [Attribute, string][] = [
  ['agility', 'Agi'],
  ['spirit', 'Âme'],
  ['strength', 'For'],
  ['smarts', 'Int'],
  ['vigor', 'Vig'],
];
const ATTRIBUTE_NAMES: Record<Attribute, string> = { agility: 'Agilité', smarts: 'Intellect', spirit: 'Âme', strength: 'Force', vigor: 'Vigueur' };
const ARCANA: Record<string, { name: string; skill: string }> = {
  magic: { name: 'Magie', skill: 'spellcasting' },
  miracles: { name: 'Miracles', skill: 'faith' },
  psionics: { name: 'Psioniques', skill: 'psionics' },
  'weird-science': { name: 'Science étrange', skill: 'weird-science' },
  gifted: { name: 'Don', skill: 'focus' },
};
/** Atout amélioré → celui qu'il remplace dans la liste. */
const IMPROVES: Record<string, string> = {
  'very-attractive': 'attractive',
  'filthy-rich': 'rich',
  'great-luck': 'luck',
  'tougher-than-nails': 'tough-as-nails',
  'master-of-arms': 'weapon-master',
  bruiser: 'brawler',
};
/** Atouts décrits avec les Actions ou les Réactions. */
const ACTION_EDGES = ['bruiser', 'frenzy', 'improved-frenzy'];
const REACTION_EDGES = ['counterattack', 'improved-counterattack'];
const DURATIONS: Record<string, string> = {
  instant: 'Inst.',
  special: 'spécial',
  'one minute': '1 min',
  '10 minutes': '10 min',
  '30 minutes': '30 min',
  'one hour': '1 h',
  'one year': '1 an',
};

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const bold = (html: string) => `<strong>${html}</strong>`;
const label = (text: string) => bold(`${escape(text)}${NBSP}:`);
const paragraph = (html: string, style = '') => `<p style="margin:0 0 8pt 0; padding:0;${style}">${html}</p>`;
const byName = (first: { name: string }, second: { name: string }) => first.name.localeCompare(second.name, 'fr', { sensitivity: 'base' });
const die = (value: number, modifier = 0) => {
  const total = modifier + Math.max(0, value - 12);
  return `d${Math.min(value, 12)}${total > 0 ? `+${total}` : total || ''}`;
};
const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/** « Phobia (Snakes) » ou « Driven - Save the world » : le nom de base et la précision. */
function split(name: string): { base: string; detail?: string } {
  const match = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(name) ?? /^(.*?)\s+[-–—]\s+(.+)$/.exec(name);
  return match ? { base: match[1]!, detail: match[2]! } : { base: name };
}

/**
 * Profil au format Torgan.net, à coller dans un Google Doc (`html`) ou en texte brut.
 * Les armes et l'équipement ne sont pas encore saisis.
 */
export function toStatBloc(
  character: Character,
  result: CreationResult,
  context: CreationContext,
  lexicon: StatBlocLexicon = {},
): { html: string; text: string } {
  const catalogue = new Map(context.catalogue.map((element) => [element.ref, element]));
  const known = (refs: readonly string[]) => [...new Set(refs)].flatMap((ref) => catalogue.get(ref) ?? []);
  const isPlayer = character.kind === 'pc';
  const wildcard = isPlayer || character.wildcard;

  const translate = (words: Record<string, string> | undefined, name: string) => words?.[plain(name)] ?? name;
  const skillName = (ref: string) => translate(lexicon.skills, catalogue.get(ref)?.name ?? ref.split(':')[1]!);

  const { effective } = result;
  const edges = known(result.holdings.edges);
  const arcana = (edge: CatalogueElement) =>
    edge.key.startsWith('arcane-background') ? ARCANA[edge.key.slice('arcane-background-'.length).replace(/[()]/g, '')] : undefined;
  const edgeName = (edge: CatalogueElement) => {
    const background = arcana(edge);
    return background ? `Arcanes (${background.name})` : translate(lexicon.edges, edge.name);
  };
  const keys = new Set(edges.map((edge) => edge.key));
  const replaced = new Set(
    edges.flatMap(({ key }) => [IMPROVES[key] ?? [], key.startsWith('improved-') ? key.slice('improved-'.length) : []].flat()),
  );
  const current = edges.filter((edge) => !replaced.has(edge.key));

  /** Ce qui s'ajoute au dé en permanence, et ce qui dépend des circonstances, nommé. */
  const modified = (matches: (effect: InPlayEffect) => boolean) => {
    const effects = result.effects.filter(matches);
    const permanent = effects.filter((effect) => !effect.conditional).reduce((sum, { value }) => sum + value, 0);
    const situational = effects
      .filter((effect) => effect.conditional)
      .map((effect) => {
        const edge = edges.find(({ name }) => name === effect.source);
        return `${signed(effect.value)} ${effect.note ?? (edge ? edgeName(edge) : translate(lexicon.hindrances, split(effect.source).base))}`;
      });
    return { permanent, situational: situational.length ? ` (${situational.join(', ')})` : '' };
  };

  const bearsOn = (ref: string) => (effect: InPlayEffect) =>
    effect.trait === 'skill' && !!effect.key && elementRef('skill', effect.key) === ref;

  const blocks: string[] = [];
  const section = (title: string, lines: string[]) => {
    if (!lines.length) return;
    blocks.push(paragraph(`<em>${title}</em>`, ' color:#666666;'), paragraph(lines.join('<br>')));
  };
  const field = (name: string, values: string[]) => {
    if (values.length) blocks.push(paragraph(`${label(name)} ${values.join(', ')}.`));
  };

  // En-tête : les cercles des Extras ne sont pas notés.
  const wounds = keys.has('tougher-than-nails') ? 5 : keys.has('tough-as-nails') ? 4 : 3;
  const ignored = keys.has('improved-nerves-of-steel') ? 2 : keys.has('nerves-of-steel') ? 1 : 0;
  const counted = Math.min(3, wounds - ignored);
  const unpenalized = wounds - ignored - counted;
  const circles = [
    ignored ? `(${'O'.repeat(ignored)}) ` : '',
    'O'.repeat(counted),
    unpenalized ? `(${'O'.repeat(unpenalized)})` : '',
  ].join('');
  blocks.push(paragraph(bold(`(${wildcard ? 'J' : 'X'}) ${escape(character.name)}`) + (wildcard ? `\t${circles}` : ''), ' font-size:13pt;'));

  const ancestry = character.ancestry ? catalogue.get(character.ancestry) : undefined;
  if (ancestry) {
    // Un PNJ n'a pas de rang.
    const rank = isPlayer ? `\t${label('Rang')} ${RANK_NAMES[result.rank]}.` : '';
    blocks.push(paragraph(`${label('Ascendance')} ${escape(translate(lexicon.ancestries, ancestry.name))}.${rank}`));
  }

  const { sides, modifier } = result.running;
  const running = sides !== 6 || modifier ? ` (d${sides}${modifier || ''})` : '';
  blocks.push(paragraph(`${label('Allure')} ${result.stats.pace}${running}.`));

  const attributes = ATTRIBUTE_COLUMNS.map(([key]) => {
    const { permanent, situational } = modified((effect) => effect.trait === 'attribute' && effect.key === key);
    return escape(die(effective.attributes[key], permanent) + situational);
  });
  blocks.push(paragraph(`\t${ATTRIBUTE_COLUMNS.map(([, short]) => bold(short)).join('\t')}`));
  blocks.push(paragraph(`\t${attributes.join('\t')}`));

  // Compétences : la Relance gratuite se lit dans la description des Atouts.
  const rerolls = edges
    .map((edge) => plain(edge.description.replace(/<[^>]+>/g, ' ')))
    .filter((text) => text.includes('free reroll'));
  const dice = effective.skills;
  const skills = Object.entries(dice)
    .map(([ref, value]) => {
      const key = ref.split(':')[1]!;
      const english = plain(catalogue.get(ref)?.name ?? key);
      const { permanent, situational } = modified(bearsOn(ref));
      const reroll = rerolls.some((text) => text.includes(english)) ? '<sup>R</sup>' : '';
      const name = skillName(ref);
      return { name, html: `${escape(name)} ${die(value, permanent)}${reroll}${escape(situational)}` };
    })
    .sort(byName);
  field('Compétences', skills.map(({ html }) => html));

  const hindrances = known(result.holdings.hindrances)
    .map((hindrance) => {
      const { base, detail } = split(hindrance.name);
      const name = translate(lexicon.hindrances, base);
      const severity =
        effective.hindrances.find(({ ref }) => ref === hindrance.ref)?.severity ?? result.traits.severities[hindrance.ref] ?? 'minor';
      // La gravité ne se précise que si elle était au choix.
      const parts = [detail, hindrance.data['severity'] === 'either' ? (severity === 'major' ? 'Majeur' : 'Mineur') : undefined].filter(Boolean);
      return { name, html: escape(parts.length ? `${name} (${parts.join(', ')})` : name) };
    })
    .sort(byName);
  field('Handicaps', hindrances.map(({ html }) => html));

  const isMerged = (edge: CatalogueElement) => ACTION_EDGES.includes(edge.key) || REACTION_EDGES.includes(edge.key) || !!arcana(edge);
  const isAbility = (edge: CatalogueElement) => !isMerged(edge) && !isOnlySkillBonus(edge);
  // Pour un PNJ, ne restent que les Atouts qui n'apparaissent dans aucune section.
  const listed = (isPlayer ? current : current.filter((edge) => !isMerged(edge) && !isAbility(edge)))
    .map((edge) => ({ name: edgeName(edge) }))
    .sort(byName);
  field('Atouts', listed.map(({ name }) => escape(name)));

  const fighting = dice[elementRef('skill', 'fighting')] ?? 0;
  const parryBonus = result.stats.parry - 2 - Math.floor(fighting / 2);
  const parry = parryBonus ? `${result.stats.parry} (${parryBonus})` : `${result.stats.parry}`;
  const toughness = result.stats.armor ? `${result.stats.toughness} (${result.stats.armor})` : `${result.stats.toughness}`;
  blocks.push(paragraph(`\t${bold('Parade')}\t${bold('Résistance')}`), paragraph(`\t${parry}\t${toughness}`));

  // Capacités spéciales
  const skillDie = (key: string) => {
    const value = dice[elementRef('skill', key)];
    return value === undefined ? 'd4-2' : die(value, modified(bearsOn(elementRef('skill', key))).permanent);
  };
  const recharge = keys.has('improved-rapid-recharge') ? 20 : keys.has('rapid-recharge') ? 10 : 5;
  const backgrounds = edges.flatMap((edge) => {
    const background = arcana(edge);
    return background ? [{ ...background, points: arcaneRules(edge.description).powerPoints }] : [];
  });
  const arcaneLines = backgrounds.map(({ name, skill, points }) => {
    const total = points === undefined ? '[PP à compléter]' : `${points + (keys.has('power-points') ? 5 : 0)} PP`;
    return `${label(`(A) Arcanes (${name})`)} ${escape(skillName(elementRef('skill', skill)))} ${skillDie(skill)}, ${total}, recharge ${recharge} PP/h de repos.`;
  });

  const chosenAbilities = character.abilities.flatMap((id) => context.abilities.find((ability) => (ability.foundryId ?? ability.id) === id) ?? []);
  const abilityLines = [...result.traits.abilities, ...chosenAbilities]
    // Ce qui ne change que l'Allure est déjà compté là.
    .filter((ability) => {
      const modifiers = modifiersOf(ability);
      return !modifiers.length || rollsOf(ability).length > 0 || modifiers.some(({ stat }) => stat !== 'pace' && stat !== 'runningDie');
    })
    .map((ability) => ({ name: ability.name, html: bold(`(*) ${escape(ability.name)}.`) }));
  const edgeLines = current
    .filter((edge) => isAbility(edge) && edge.key !== 'fleet-footed')
    .map((edge) => {
      const name = edgeName(edge);
      const summary = lexicon.summaries?.[name];
      const text = summary ? escape(lowerFirst(summary, lexicon)) : '[résumé non répertorié — à compléter manuellement]';
      return { name, html: `${label(`(*) ${name}`)} ${text}` };
    });
  section('Capacités spéciales', [...arcaneLines, ...[...abilityLines, ...edgeLines].sort(byName).map(({ html }) => html)]);

  // Actions : les effets d'Atouts d'abord par type (mêlée), puis les pouvoirs.
  const merged = current
    .filter((edge) => ACTION_EDGES.includes(edge.key))
    .map((edge) => ({ name: edgeName(edge) }))
    .sort(byName)
    .map(({ name }) => `${label(`(+C) ${name}`)} ${escape(lexicon.actions?.[name] ?? '[effet à compléter]')}.`);
  const background = backgrounds[0];
  const smarts = effective.attributes.smarts;
  const powers = known(result.powers.all)
    .sort(byName)
    .map((power) => {
      const skill = background ? `${escape(skillName(elementRef('skill', background.skill)))} ${skillDie(background.skill)}` : '[Compétence à compléter]';
      const values = [skill, `${power.data['pp'] ?? '?'} PP`, escape(range(power.data['range'], smarts)), escape(duration(power.data['duration']))];
      const line = values.join(', ');
      return `${bold(`<em>(A) ${escape(power.name)}${NBSP}:</em>`)} ${line}${line.endsWith('.') ? '' : '.'}`;
    });
  section('Actions', [...merged, ...powers]);

  const reactions = current
    .filter((edge) => REACTION_EDGES.includes(edge.key))
    .map((edge) => {
      const name = edgeName(edge);
      const summary = lexicon.summaries?.[name];
      return `${label(`(C) ${name}`)} ${summary ? escape(lowerFirst(summary, lexicon)) : '[résumé non répertorié — à compléter manuellement]'}`;
    });
  section('Réactions', reactions);

  // Progressions, dans l'ordre où elles ont été prises.
  const words: ProgressionWords = {
    name: (ref) => {
      const element = catalogue.get(ref);
      if (!element) return ref;
      if (element.kind === 'edge') return edgeName(element);
      return element.kind === 'skill' ? skillName(ref) : translate(lexicon.hindrances, split(element.name).base);
    },
    attribute: (key) => ATTRIBUTE_NAMES[key as Attribute],
    removed: (name) => `Suppression de ${name}`,
    reduced: (name) => `${name} réduit en Mineur`,
    half: (name) => `Rachat de ${name} (1/2)`,
    and: 'et',
  };
  const taken = result.progressions.map((progression) => describeProgression(progression, words)).filter(Boolean);
  if (taken.length) section('Progressions', [`${escape(taken.join(', '))}.`]);

  const html = `<div style="font-size:11pt;">${blocks.join('\n')}</div>`;
  const text = html
    .replace(/<br>/g, '\n')
    .replace(/<\/p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  return { html, text };
}

/** Un Atout qui ne donne qu'un bonus de Compétence se lit déjà sur la ligne des Compétences. */
function isOnlySkillBonus(edge: CatalogueElement): boolean {
  const effects = [...modifiersOf(edge), ...rollsOf(edge)];
  return effects.length > 0 && effects.every((effect) => 'trait' in effect && effect.trait === 'skill');
}

/** Après les deux-points, une minuscule, sauf devant un terme de jeu. */
function lowerFirst(text: string, lexicon: StatBlocLexicon): string {
  const terms = ['Agilité', 'Âme', 'Force', 'Intellect', 'Vigueur', 'Parade', 'Résistance', 'Allure', 'Aura', 'Encaissement', 'Taille', 'Trait', 'CdT', 'Compétence', 'Atout', 'Handicap'];
  const names = [...terms, ...Object.values({ ...lexicon.skills, ...lexicon.edges, ...lexicon.hindrances })].map((name) => plain(name.split(' ')[0]!));
  const first = /^[^\s,.;:!?()]+/.exec(text)?.[0];
  return !first || names.includes(plain(first)) ? text : text[0]!.toLowerCase() + text.slice(1);
}

function range(value: unknown, smarts: number): string {
  const text = String(value ?? '').trim();
  const cases = /^smarts(?:\s*[×x]\s*(\d+))?$/i.exec(text);
  if (cases) return `${smarts * Number(cases[1] ?? 1)} cases`;
  if (!text || /^self$/i.test(text)) return 'Pers.';
  if (/^touch$/i.test(text)) return 'Contact';
  return /^special$/i.test(text) ? 'spécial' : '[portée à compléter]';
}

function duration(value: unknown): string {
  const text = String(value ?? '').trim();
  if (/^\d+$/.test(text)) return `${text} rounds`;
  return DURATIONS[text.toLowerCase()] ?? '[durée à compléter]';
}
