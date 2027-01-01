import { describe, expect, it } from 'vitest';
import { toElement } from './index.js';

const doc = (type: string, system: object = {}, name = 'Sky Dancer') => ({ _id: 'abc', name, type, system });

describe('toElement', () => {
  it('keeps what an edge needs to be checked', () => {
    const requirements = [{ type: 'attribute', selector: 'agility', value: 8 }];

    expect(
      toElement('core', doc('edge', { swid: 'sky-dancer', category: 'Background', requirements, description: '<p>x</p>' })),
    ).toEqual({
      source: 'core',
      kind: 'edge',
      key: 'sky-dancer',
      foundryId: 'abc',
      name: 'Sky Dancer',
      description: '<p>x</p>',
      data: { category: 'Background', requirements, isArcaneBackground: false },
    });
  });

  it.each([
    ['hindrance', { severity: 'either' }, { severity: 'either' }],
    ['skill', { attribute: 'smarts', isCoreSkill: true }, { attribute: 'smarts', isCoreSkill: true }],
    ['power', { rank: 'Novice', pp: 2, range: 'Sm', duration: '5' }, { rank: 'Novice', pp: 2, range: 'Sm', duration: '5' }],
    ['ancestry', { grants: [{ name: 'Wings', uuid: 'u', img: 'i' }] }, { grants: [{ name: 'Wings', uuid: 'u' }], bonuses: [] }],
    ['ability', { category: 'Positive' }, { category: 'Positive', bonuses: [] }],
  ])('reads a %s', (type, system, data) => {
    expect(toElement('fantasy', doc(type, system))?.data).toEqual(data);
  });

  it('derives a key from the name when the swid is missing or generic', () => {
    expect(toElement('core', doc('edge', {}, 'Très Élégant !'))?.key).toBe('tres-elegant');
    expect(toElement('core', doc('edge', { swid: 'none' }))?.key).toBe('sky-dancer');
  });

  it('ignores the items which are not part of character creation', () => {
    expect(toElement('core', doc('weapon'))).toBeUndefined();
    expect(toElement('core', { _id: 'folder', name: 'x' })).toBeUndefined();
  });
});

describe('bonuses of an ancestry or an ability', () => {
  const effect = (key: string, value: unknown, more: object = {}) => ({ changes: [{ key, value, mode: 2 }], ...more });

  it('reads the die steps given to attributes and skills', () => {
    const effects = [
      effect('system.attributes.agility.die.sides', '+2'),
      effect('system.attributes.strength.die.sides', 4),
      effect('@Skill{Common Knowledge}[system.die.sides]', 2),
    ];

    expect(toElement('core', { _id: 'a', name: 'x', type: 'ability', system: {} }, effects)?.data['bonuses']).toEqual([
      { trait: 'attribute', key: 'agility', steps: 1 },
      { trait: 'attribute', key: 'strength', steps: 2 },
      { trait: 'skill', key: 'common-knowledge', steps: 1 },
    ]);
  });

  it('ignores roll modifiers, disabled effects and the effects of edges', () => {
    const effects = [
      effect('system.attributes.spirit.die.modifier', 2),
      effect('system.attributes.agility.die.sides', 2, { disabled: true }),
    ];

    expect(toElement('core', { _id: 'a', name: 'x', type: 'ancestry', system: {} }, effects)?.data['bonuses']).toEqual([]);
    const edge = toElement('core', { _id: 'a', name: 'x', type: 'edge', system: {} }, [effect('system.attributes.vigor.die.sides', 2)]);
    expect(edge?.data).not.toHaveProperty('bonuses');
  });
});
