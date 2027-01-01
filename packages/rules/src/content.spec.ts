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
    ['ancestry', { grants: [{ name: 'Wings', uuid: 'u', img: 'i' }] }, { grants: [{ name: 'Wings', uuid: 'u' }] }],
    ['ability', { category: 'Positive' }, { category: 'Positive' }],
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
