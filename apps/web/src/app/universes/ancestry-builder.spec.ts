import { TestBed } from '@angular/core/testing';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { AncestryBuilder, type BuilderSources } from './ancestry-builder';

const sources: BuilderSources = {
  abilities: [
    { source: 'core', kind: 'ability', key: 'hide', name: 'Thick Hide', foundryId: 'h1', description: '', data: { values: [1], max: 2 } },
    { source: 'core', kind: 'ability', key: 'attribute-increase', name: 'Attribute Increase', foundryId: 'a1', description: '', data: { values: [2], max: 0 } },
  ],
  hindrances: [{ key: 'lame', name: 'Lame', data: { severity: 'either' } }],
  edges: [{ key: 'brave', name: 'Brave', data: {} }],
  skills: [{ key: 'fighting', name: 'Fighting', data: {} }],
  target: 2,
};

describe('AncestryBuilder', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [AncestryBuilder, provideTranslocoTesting()] }));

  async function render() {
    const fixture = TestBed.createComponent(AncestryBuilder);
    fixture.componentRef.setInput('sources', sources);
    fixture.componentRef.setInput('grants', []);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const total = () => fixture.nativeElement.querySelector('[data-field="total"]').textContent as string;
    return { fixture, component, total };
  }

  it('adds up the cost of the traits', async () => {
    const { fixture, component, total } = await render();

    component.addAbility('a1');
    component.setAttribute(0, 'vigor');
    component.addHindrance('lame', 'major');
    component.addEdge('brave');
    await fixture.whenStable();

    expect(total()).toContain('2 / 2');
    expect(component.grants()).toEqual([
      { name: 'Attribute Increase (Vigor)', cost: 2, uuid: 'Ability.a1', bonuses: [{ trait: 'attribute', key: 'vigor', steps: 1 }] },
      { name: 'Lame (Major)', cost: -2 },
      { name: 'Brave', cost: 2 },
    ]);
  });

  it('stops at the number of times an ability may be taken', async () => {
    const { component } = await render();

    component.addAbility('h1');
    component.addAbility('h1');
    component.addAbility('h1');

    expect(component.grants()).toHaveLength(2);
  });

  it('gives a starting skill', async () => {
    const { component } = await render();

    component.addSkill('fighting', 6);

    expect(component.grants()).toEqual([{ name: 'Fighting d6', cost: 2, bonuses: [{ trait: 'skill', key: 'fighting', steps: 2 }] }]);
  });
});
