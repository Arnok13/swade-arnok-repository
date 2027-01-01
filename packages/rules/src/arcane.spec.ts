import { describe, expect, it } from 'vitest';
import { arcaneRules } from './index.js';

// Formulations inventées, sur le modèle des descriptions d'Atouts Arcanes.
const description = (starting: string, points = 'Power Points: 10') =>
  `<ul><li>Arcane Skill: @Compendium[a.b.c]{Juggling} (Spirit)</li><li><strong>Starting Powers:</strong> ${starting}</li><li>${points}</li></ul>`;

describe('arcaneRules', () => {
  it.each([
    ['3', 3],
    ['Any two from the list below.', 2],
    ['Any three available powers from the list below.', 3],
    ['Spark and gust.', 2],
    ['Spark, gust/breeze, and two other powers chosen from the list below.', 4],
    ['Spark (fire only), ward (Limitation: self, allies) and one other power from the list below.', 3],
    ['Spark, ward, and one other available power from the list below.', 3],
  ])('reads "%s" as %i starting powers', (starting, powers) => {
    expect(arcaneRules(description(starting))).toEqual({ startingPowers: powers, powerPoints: 10 });
  });

  it('reads the power points however they are introduced', () => {
    expect(arcaneRules(description('1', 'Starting Power Points: 15'))?.powerPoints).toBe(15);
  });

  it.each([
    '<p>Those heroes have the powers listed below.</p>',
    description('Whatever the GM decides.'),
    '',
  ])('gives up when the number cannot be told', (text) => {
    expect(arcaneRules(text)?.startingPowers).toBeUndefined();
  });
});

describe('arcaneRules on Foundry markup', () => {
  it('reads labels which are themselves links', () => {
    const html = '<ul>\n<li>Starting @UUID[Compendium.a.b.Page.c]{Powers}: 3</li>\n<li>@UUID[Compendium.a.b.Page.d]{Power Points}: 10</li>\n</ul>';

    expect(arcaneRules(html)).toEqual({ startingPowers: 3, powerPoints: 10 });
  });

  it('reads a sentence cut over several lines, with linked power names', () => {
    const html = '<li>\n<strong>Starting Powers:</strong>\n<em>@Compendium[a.b.Spark]{Spark}, @Compendium[a.b.Gust]{gust} </em>and\n      two other powers chosen from the list below.\n    </li>\n<li><strong>Power Points:</strong> 10</li>';

    expect(arcaneRules(html)?.startingPowers).toBe(4);
  });

  it('tolerates doubled spaces', () => {
    expect(arcaneRules('<li>Starting Powers: Any  three from the list.</li>')?.startingPowers).toBe(3);
  });
});

describe('arcaneRules power names', () => {
  const powers = ['Spark', 'Gust', 'Raise/Calm Wind', 'Wall', 'Stone Wall', 'Ward'].map((name) => ({ ref: name, name }));
  const read = (html: string) => arcaneRules(html, powers);

  it('names the imposed and the available powers', () => {
    const rules = read('<li>Starting Powers: Spark, calm Wind (allies only), and one other power.</li><li>Available Powers: <em>@Compendium[a.b.c]{gust}, raise/calm Wind, stone wall (self only).</em></li>');

    expect(rules.requiredPowers).toEqual(['Raise/Calm Wind', 'Spark']);
    expect(rules.availablePowers).toEqual(['Gust', 'Raise/Calm Wind', 'Spark', 'Stone Wall']);
  });

  it('does not restrict when the list is described elsewhere', () => {
    const rules = read('<li>Starting Powers: Any two.</li><li>Available Powers: See your patron.</li>');

    expect(rules.availablePowers).toBeUndefined();
    expect(rules.requiredPowers).toBeUndefined();
  });

  it('reads a fixed package of powers', () => {
    const rules = read('<p>The hero has 10 dedicated Power Points, or a raise for 2 Power Points.</p><ul><strong>Adept (Agility d8+):</strong> <em>Spark (self only), gust</em> and <em>ward.</em> All are personal.</li></ul>');

    expect(rules).toEqual({ startingPowers: 3, powerPoints: 10, requiredPowers: ['Gust', 'Spark', 'Ward'], availablePowers: ['Gust', 'Spark', 'Ward'] });
  });

  it('offers a choice between several packages', () => {
    const rules = read('<p>Characters have the powers below and 10 Power Points.</p><ul><li><strong>Adept (Agility d8+):</strong> Spark, gust.</li><li><strong>Seer (Smarts d8+):</strong> Ward, wall.</li></ul>');

    expect(rules.packages).toEqual([['Gust', 'Spark'], ['Wall', 'Ward']]);
    expect(rules.startingPowers).toBe(2);
    expect(rules.requiredPowers).toBeUndefined();
  });
});
