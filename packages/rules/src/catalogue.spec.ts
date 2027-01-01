import { describe, expect, it } from 'vitest';
import { cleanDescription, parseElement, resolveCatalogue, type StoredElement } from './index.js';

const element = (source: StoredElement['source'], name: string, kind: StoredElement['kind'] = 'edge'): StoredElement => ({
  source,
  kind,
  key: name.toLowerCase().replace(/\s/g, '-'),
  name,
  description: '',
  data: {},
});

describe('resolveCatalogue', () => {
  const all = [
    element('core', 'Brave'),
    element('core', 'Alert'),
    element('fantasy', 'Brave'),
    element('scifi', 'Cyborg'),
    element('universe', 'Alert'),
    element('core', 'Claws', 'ability'),
  ];
  const resolve = (companions: ('fantasy' | 'scifi')[], banned: string[] = []) =>
    resolveCatalogue(all, { companions, banned }).map((e) => `${e.source}:${e.name}${e.banned ? ' (banned)' : ''}`);

  it('gathers the core rules, the companions of the universe and its own elements', () => {
    expect(resolve([])).toEqual(['universe:Alert', 'core:Brave']);
    expect(resolve(['scifi'])).toEqual(['universe:Alert', 'core:Brave', 'scifi:Cyborg']);
  });

  it('lets a companion replace a core element, and an own element replace any other', () => {
    expect(resolve(['fantasy'])).toEqual(['universe:Alert', 'fantasy:Brave']);
  });

  it('marks the banned elements', () => {
    expect(resolve([], ['edge:brave', 'power:alert'])).toEqual(['universe:Alert', 'core:Brave (banned)']);
  });

  it('keeps the homonyms of a same source', () => {
    const twins = [element('core', 'Elf', 'ancestry'), element('core', 'Elf', 'ancestry')];

    expect(resolveCatalogue(twins, { companions: [], banned: [] })).toHaveLength(2);
  });
});

describe('parseElement', () => {
  it.each([
    ['edge', { requirements: [{ type: 'rank', value: 1 }, { type: 'attribute', selector: 'agility', value: 8 }, { type: 'skill', selector: 'fighting', value: 6 }, { type: 'edge', selector: 'brave' }, { type: 'other', label: 'Noble' }], isArcaneBackground: false, category: '' }],
    ['hindrance', { severity: 'major' }],
    ['skill', { attribute: 'smarts', isCoreSkill: true }],
    ['power', { rank: 'Seasoned', pp: 3 }],
    ['ancestry', { grants: [{ name: 'Wings' }] }],
  ])('accepts a %s', (kind, data) => {
    const input = { kind, name: ' Sky Dancer ', description: 'x', data };

    expect(parseElement(input)).toEqual({ element: { ...input, name: 'Sky Dancer', key: 'sky-dancer' }, anomalies: [] });
  });

  it.each([
    [{ kind: 'edge', name: '' }, 'element.name.required'],
    [{ kind: 'edge', name: '!!!' }, 'element.name.required'],
    [{ kind: 'ability', name: 'x' }, 'element.invalid'],
    [{ kind: 'hindrance', name: 'x', data: { severity: 'huge' } }, 'element.data.invalid'],
    [{ kind: 'skill', name: 'x', data: {} }, 'element.data.invalid'],
    [{ kind: 'power', name: 'x', data: { rank: 'Novice', pp: -1 } }, 'element.data.invalid'],
    [{ kind: 'edge', name: 'x', data: { requirements: [{ type: 'attribute', selector: 'agility', value: 7 }] } }, 'element.requirement.invalid'],
    [{ kind: 'edge', name: 'x', data: { requirements: [{ type: 'skill', selector: '', value: 6 }] } }, 'element.requirement.invalid'],
    [{ kind: 'ancestry', name: 'x', data: { grants: [{ name: '' }] } }, 'element.data.invalid'],
  ])('rejects %o', (input, code) => {
    expect(parseElement(input).anomalies.map((a) => a.code)).toContain(code);
    expect(parseElement(input).element).toBeUndefined();
  });
});

describe('cleanDescription', () => {
  it('keeps the label of Foundry links and drops the pictures of the module', () => {
    const html = '<p>See @UUID[Compendium.a.b]{Bolt}, @Compendium[a.b]{Blast} and @UUID[Compendium.c.d].</p><img src="modules/x.webp">';

    expect(cleanDescription(html)).toBe('<p>See Bolt, Blast and .</p>');
  });
});
