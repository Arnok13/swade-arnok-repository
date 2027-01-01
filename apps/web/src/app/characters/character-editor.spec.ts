import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type CatalogueElement, type Character, elementRef, newCharacter } from '@swade-repo/rules';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { CharacterEditor } from './character-editor';
import { SpendConfirmer } from './spend-confirmer';

const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}, more: Partial<CatalogueElement> = {}): CatalogueElement => {
  const key = name.toLowerCase().replace(/ /g, '-');
  return { kind, key, name, data, description: '', source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'], ...more };
};

const elements = [
  element('ancestry', 'Folk'),
  element('ancestry', 'Brutes', { grants: [{ name: 'Greedy' }, { name: 'Thick Skin' }], bonuses: [{ trait: 'attribute', key: 'vigor', steps: 2 }] }),
  element('ancestry', 'Ogres', {}, { banned: true }),
  element('hindrance', 'Greedy', { severity: 'either' }),
  element('skill', 'Stealth', { attribute: 'agility' }),
  element('skill', 'Fighting', { attribute: 'agility' }),
  element('edge', 'Brave', { requirements: [] }),
  element('edge', 'Swordsman', { requirements: [{ type: 'skill', selector: 'fighting', value: 8 }] }),
  element('edge', 'Pact', { isArcaneBackground: true, requirements: [] }, { description: '<li>Starting Powers: Spark and one other power.</li>' }),
  element('power', 'Spark', { rank: 'Novice', pp: 1 }),
  element('power', 'Gust', { rank: 'Novice', pp: 2 }),
];

const abilities = [
  { source: 'core', kind: 'ability', key: 'hide', name: 'Thick Hide', foundryId: 'hide1', description: '<p>Tough skin.</p>', data: { category: 'Special Ability', modifiers: [{ stat: 'armor', value: 2 }] } },
];

describe('CharacterEditor', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CharacterEditor, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render({ kind = 'pc', existing }: { kind?: string; existing?: Character } = {}) {
    const spend = vi.spyOn(TestBed.inject(SpendConfirmer), 'confirm').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CharacterEditor);
    fixture.componentRef.setInput('id', '7');
    fixture.componentRef.setInput('kind', kind);
    if (existing) fixture.componentRef.setInput('characterId', 'c1');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [] });
    http.expectOne('/api/universes/7/catalogue').flush({ elements, abilities, missingSources: [] });
    if (existing) http.expectOne('/api/universes/7/characters/c1').flush({ id: 'c1', ...existing });
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const find = (selector: string) => page.querySelector<HTMLElement>(selector);
    const click = async (selector: string) => {
      find(selector)!.click();
      await fixture.whenStable();
    };
    const row = (step: string, ref: string) => `[data-step="${step}"] [data-ref="${ref}"]`;
    const name = async (value: string) => {
      const input = page.querySelector<HTMLInputElement>('[data-field="name"] input')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const save = async () => {
      await click('[data-action="save"]');
      return http.expectOne((request) => request.method !== 'GET').request;
    };
    return { fixture, http, page, find, click, row, name, save, spend };
  }

  it('offers only what the universe allows', async () => {
    const { find, row } = await render();

    expect(find(row('identity', 'ancestry:folk'))).not.toBeNull();
    expect(find(row('identity', 'ancestry:ogre'))).toBeNull();
  });

  it('shows everything the ancestry brings', async () => {
    const { click, row, find } = await render();

    await click(`${row('identity', 'ancestry:brute')} button`);

    const traits = find('[data-field="ancestry-traits"]')!.textContent;
    expect(traits).toContain('Thick Skin');
    expect(traits).toContain('Vigueur d8');
    expect(find('[data-step="hindrances"] [data-granted="hindrance:greedy"]')).not.toBeNull();
  });

  it('tells minor and major hindrances apart at a glance', async () => {
    const { find } = await render();

    const row = '[data-step="hindrances"] [data-ref="hindrance:greedy"]';
    for (const severity of ['minor', 'major']) {
      expect(find(`${row} [data-badge="${severity}"]`)).not.toBeNull();
      expect(find(`${row} [data-action="${severity}"]`)!.classList).toContain(`severity-${severity}`);
    }
  });

  it('never relies on colour alone (RGAA)', async () => {
    const { find, row } = await render({ kind: 'npc' });

    expect(find(`${row('edges', 'edge:swordsman')} .unmet [role="img"]`)!.getAttribute('aria-label')).toBe('Prérequis non rempli');
    expect(find(`${row('edges', 'edge:brave')} .unmet`)).toBeNull();
    const major = find(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`)!;
    expect(major.getAttribute('aria-label')).toContain('Greedy');
    expect(major.getAttribute('aria-label')).toContain(major.querySelector('.mdc-button__label')!.lastChild!.textContent!.trim());
  });

  it('shows where the hindrance points go', async () => {
    const { click, row, find } = await render();
    const use = (name: string) => find(`[data-use="${name}"]`)!.textContent;

    await click(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`);
    await click(`${row('edges', 'edge:brave')} [data-action="add"]`);

    expect(use('edges')).toContain('2');
    expect(use('remaining')).toContain('0');
    await click('[data-field="funds"] [data-action="inc"]');
    expect(use('funds')).toContain('1');
    expect(use('remaining')).toContain('-1');
  });

  it('shows the derived statistics', async () => {
    const { find } = await render();

    expect(find('[data-stat="pace"]')?.textContent).toContain('6');
    expect(find('[data-stat="toughness"]')?.textContent).toContain('4');
  });

  it('keeps the header to points, with the hindrance points left to spend', async () => {
    const { find, click, row } = await render();

    expect(find('.sheet-header [data-stat]')).toBeNull();
    expect(find('[data-field="sheet"] [data-stat="parry"]')).not.toBeNull();
    await click(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`);
    expect(find('.sheet-header [data-budget="hindrances"]')!.textContent).toContain('2 à dépenser');
  });

  it('lists the header counters in the order of the steps', async () => {
    const { page } = await render();

    const order = [...page.querySelectorAll('.sheet-header [data-budget]')].map((box) => box.getAttribute('data-budget'));
    expect(order).toEqual(['hindrances', 'attributes', 'skills', 'edges']);
  });

  it('computes the rank from the number of advances', async () => {
    const { fixture, page, name, save, find } = await render();

    await name('Reg');
    const input = page.querySelector<HTMLInputElement>('[data-field="advances"] input')!;
    input.value = '9';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(find('[data-field="rank"]')?.textContent).toContain('Vétéran');
    expect((await save()).body).toMatchObject({ advances: 9, rank: 2 });
  });

  it('gives abilities freely to a non-player character', async () => {
    const { click, find, row } = await render({ kind: 'npc' });

    await click(`${row('abilities', 'hide1')} [data-action="add"]`);

    expect(find('[data-stat="toughness"]')?.textContent).toContain('6 (2)');
    expect(find('[data-status="compliant"]')).not.toBeNull();
  });

  it('asks a player character for a waiver', async () => {
    const { click, find, row } = await render();

    await click(`${row('abilities', 'hide1')} [data-action="add"]`);

    expect(find('[data-anomaly="ability.not-allowed"]')?.textContent).toContain('Thick Hide');
  });

  it('asks before spending hindrance points, then raises the maximum instead of turning red', async () => {
    const { click, row, find, spend } = await render();
    const edges = () => find('[data-budget="edges"]')!;

    await click(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`);
    spend.mockResolvedValue(false);
    await click(`${row('edges', 'edge:brave')} [data-action="add"]`);

    expect(spend).toHaveBeenLastCalledWith('Dépenser 2 point(s) de Handicaps pour Brave ?');
    expect(edges().textContent).toContain('0 / 0');

    spend.mockResolvedValue(true);
    await click(`${row('edges', 'edge:brave')} [data-action="add"]`);

    expect(edges().textContent).toContain('1 / 1');
    expect(edges().classList).not.toContain('over');
  });

  it('warns when there are not enough hindrance points', async () => {
    const { click, row, find, spend } = await render();

    await click(`${row('edges', 'edge:brave')} [data-action="add"]`);

    expect(spend.mock.lastCall![0]).toContain('Points de Handicaps insuffisants');
    expect(find('[data-budget="edges"]')!.classList).toContain('over');
  });

  it('builds a character step by step and saves it', async () => {
    const { click, row, name, save, find } = await render();

    await name('Riko');
    await click(`${row('identity', 'ancestry:folk')} button`);
    await click(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`);
    await click('[data-attribute="agility"] [data-action="inc"]');
    await click(`${row('skills', 'skill:stealth')} [data-action="inc"]`);
    await click(`${row('skills', 'skill:fighting')} [data-action="inc"]`);
    await click(`${row('edges', 'edge:brave')} [data-action="add"]`);

    expect(find('[data-attribute="agility"]')?.textContent).toContain('d6');
    expect(find('[data-budget="attributes"]')?.textContent).toContain('1 / 5');

    const request = await save();
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/universes/7/characters');
    expect(request.body).toEqual({
      ...newCharacter('pc', 'Riko'),
      ancestry: 'ancestry:folk',
      attributes: { ...newCharacter('pc', '').attributes, agility: 6 },
      hindrances: [{ ref: 'hindrance:greedy', severity: 'major' }],
      skills: [{ ref: 'skill:stealth', die: 6 }, { ref: 'skill:fighting', die: 4 }],
      edges: ['edge:brave'],
    });
  });

  it('proposes only the edges whose requirements are met, unless asked otherwise', async () => {
    const { find, click, row } = await render();

    expect(find(row('edges', 'edge:swordsman'))).toBeNull();
    await click('[data-field="eligible-edges"] button');

    expect(find(row('edges', 'edge:swordsman'))?.textContent).toContain('Fighting d8+');
  });

  it('puts the imposed powers on the character, without a way to remove them', async () => {
    const { find, click, row } = await render();

    await click(`${row('edges', 'edge:pact')} [data-action="add"]`);

    const spark = find(row('powers', 'power:spark'))!;
    expect(spark.hasAttribute('data-locked')).toBe(true);
    expect(spark.querySelector('[data-action="remove"]')).toBeNull();
    expect(find(`${row('powers', 'power:gust')} [data-action="add"]`)).not.toBeNull();
  });

  it('explains what does not conform and lets the game master waive it', async () => {
    const existing = { ...newCharacter('pc', 'Reg'), ancestry: 'ancestry:folk', edges: ['edge:swordsman'], hindrances: [{ ref: 'hindrance:greedy', severity: 'major' as const }] };
    const { find, click, save } = await render({ existing });

    expect(find('[data-status="non-compliant"]')).not.toBeNull();
    const anomaly = '[data-anomaly="requirement.skill"]';
    expect(find(anomaly)?.textContent).toContain('Swordsman : nécessite Fighting d8+');

    await click(`${anomaly} [data-action="waive"]`);

    expect(find('[data-status="waived"]')).not.toBeNull();
    const request = await save();
    expect(request.method).toBe('PUT');
    expect(request.url).toBe('/api/universes/7/characters/c1');
    expect(request.body.waivers).toHaveLength(1);
  });

  it('counts no points for a non-player character', async () => {
    const { find } = await render({ kind: 'npc' });

    expect(find('[data-budget="attributes"]')).toBeNull();
    expect(find('[data-status="compliant"]')).not.toBeNull();
  });

  it('asks before leaving with unsaved changes', async () => {
    const { fixture, name } = await render();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    expect(fixture.componentInstance.canLeave()).toBe(true);
    await name('Riko');
    expect(fixture.componentInstance.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalled();
    confirm.mockRestore();
  });
});
