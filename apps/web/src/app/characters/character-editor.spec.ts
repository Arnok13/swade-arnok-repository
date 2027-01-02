import { ImageReader } from '../universes/image-reader';
import { MatStepper } from '@angular/material/stepper';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type CatalogueElement, type Character, elementRef, newCharacter } from '@swade-repo/rules';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { CharacterEditor } from './character-editor';
import { Clipboard, FileDownload } from './file-download';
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
  element('edge', 'Brave', { category: 'Social', requirements: [] }),
  element('edge', 'Swordsman', { category: 'Combat', requirements: [{ type: 'skill', selector: 'fighting', value: 8 }] }),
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

  async function render({ kind = 'pc', existing, extra = [], universe = {} }: { kind?: string; existing?: Character; extra?: CatalogueElement[]; universe?: object } = {}) {
    const spend = vi.spyOn(TestBed.inject(SpendConfirmer), 'confirm').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CharacterEditor);
    fixture.componentRef.setInput('id', '7');
    fixture.componentRef.setInput('kind', kind);
    if (existing) fixture.componentRef.setInput('characterId', 'c1');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [], ...universe });
    http.expectOne('/api/universes/7/catalogue').flush({ elements: [...elements, ...extra], abilities, missingSources: [] });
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
      expect(find(`${row} [data-action="${severity}"]`)!.classList).toContain(`severity-${severity}`);
    }
    // La gravité n'est écrite qu'une fois, sur les boutons.
    expect(find(`${row} .summary`)!.textContent!.trim()).toBe('');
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
    expect(find('.sheet-header [data-budget="spent"]')!.textContent).toContain('2 à dépenser');
  });

  it('lists the header counters in the order of the steps', async () => {
    const { page } = await render();

    const order = [...page.querySelectorAll('.sheet-header [data-budget]')].map((box) => box.getAttribute('data-budget'));
    expect(order).toEqual(['hindrances', 'spent', 'attributes', 'skills', 'edges']);
  });

  it.each(['pc', 'npc'])('shows in the header whether the ancestry is chosen (%s)', async (kind) => {
    const { find, click, row } = await render({ kind });
    const box = () => find('.sheet-header [data-choice="ancestry"]')!.textContent;

    expect(box()).toContain('À choisir');
    await click(`${row('identity', 'ancestry:folk')} button`);
    expect(box()).toContain('Folk');
    expect(box()).not.toContain('À choisir');
  });

  it('saves the physical description and the backstory', async () => {
    const { fixture, page, name, save, find } = await render();

    await name('Reg');
    for (const [field, value] of [['appearance', 'Balafré'], ['backstory', 'Né à Orth']]) {
      const area = page.querySelector<HTMLTextAreaElement>(`[data-step="story"] [data-field="${field}"] textarea`)!;
      area.value = value!;
      area.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();

    expect(find('[data-field="sheet"]')!.textContent).toContain('Né à Orth');
    expect((await save()).body).toMatchObject({ appearance: 'Balafré', backstory: 'Né à Orth' });
  });

  it('keeps the hindrance points taken apart from those spent', async () => {
    const { find, click, row } = await render();
    const value = (selector: string) => find(`${selector} dd`)!.textContent!.trim();

    await click(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`);

    expect(value('.sheet-header [data-budget="hindrances"]')).toBe('2');
    expect(value('.sheet-header [data-budget="spent"]')).toBe('0');
    expect(find('[data-group="taken"]')!.textContent).toContain('Points pris : 2 (maximum 4)');
    expect(find('[data-group="spent"] [data-use="remaining"]')!.textContent).toContain('2');
  });

  it('brings the top of the step into view when moving to another one', async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    const { fixture, page } = await render();
    const stepper = fixture.debugElement.query(By.directive(MatStepper)).componentInstance as MatStepper;

    stepper.next();
    await fixture.whenStable();
    stepper.animationDone.emit();

    expect(scrolled).toEqual([page.querySelectorAll('.mat-step-header')[1]]);
  });

  it('moves between steps from a single bar that stays at hand', async () => {
    const { page, find, click } = await render();
    const bar = '[data-field="step-nav"]';
    const button = (action: string) => find(`${bar} [data-action="${action}"]`) as HTMLButtonElement;

    expect(page.querySelectorAll('[data-action="next"]')).toHaveLength(1);
    expect(button('previous').disabled).toBe(true);
    await click(`${bar} [data-action="next"]`);

    expect(find(bar)!.textContent).toContain('2 / 9');
    expect(find(bar)!.textContent).toContain('Handicaps');
    expect(button('previous').disabled).toBe(false);
  });

  it('shows the category apart from the requirements, and filters on it', async () => {
    const { fixture, find, row } = await render({ kind: 'npc' });
    const text = (ref: string, part: string) => find(`${row('edges', ref)} .${part}`)!.textContent!.replace(/\s+/g, ' ').trim();

    expect(text('edge:swordsman', 'category span')).toBe('Combat');
    const icon = (ref: string) => text(ref, 'category mat-icon');
    expect(icon('edge:swordsman')).toBe('sports_martial_arts');
    expect(icon('edge:brave')).toBe('forum');
    expect(text('edge:swordsman', 'summary')).not.toContain('Combat');

    find('[data-field="edge-category"] .mat-mdc-select-trigger')!.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLElement>('mat-option')].find((option) => option.textContent!.includes('Social'))!.click();
    await fixture.whenStable();

    expect(find(row('edges', 'edge:brave'))).not.toBeNull();
    expect(find(row('edges', 'edge:swordsman'))).toBeNull();
  });

  it('flags the counters that still have something to fill', async () => {
    const { find, click } = await render();
    const box = (name: string) => find(`.sheet-header [data-budget="${name}"]`)!;

    for (const [name, text] of [['hindrances', '4 à prendre'], ['attributes', '5 à répartir'], ['skills', '12 à répartir']]) {
      expect(box(name!).classList).toContain('missing');
      expect(box(name!).textContent).toContain(text);
    }
    // Rien à dépenser tant qu’aucun point n’est pris.
    expect(box('spent').classList).not.toContain('missing');

    for (const attribute of ['agility', 'agility', 'agility', 'agility', 'smarts']) {
      await click(`[data-attribute="${attribute}"] [data-action="inc"]`);
    }

    expect(box('attributes').classList).not.toContain('missing');
    expect(box('attributes').textContent).toContain('check_circle');
  });

  it('waives all the extra abilities of a player character with one button', async () => {
    const { find, click, row, name, save } = await render();
    const all = '[data-step="abilities"] [data-action="waive-abilities"]';

    await name('Reg');
    await click(all);
    await click(`${row('abilities', 'hide1')} [data-action="add"]`);

    expect(find(all)!.getAttribute('aria-pressed')).toBe('true');
    expect(find('[data-anomaly="ability.not-allowed"]')!.classList).toContain('waived');
    expect(find('[data-anomaly="ability.not-allowed"] [data-action="waive"]')).toBeNull();
    expect((await save()).body.waivers).toEqual(['ability.not-allowed']);
  });

  it('names the hindrance counters after the hindrances', async () => {
    const { find } = await render();
    const label = (name: string) => find(`.sheet-header [data-budget="${name}"] dt`)!.textContent!.trim();

    expect(label('hindrances')).toBe('Points de Handicaps pris');
    expect(label('spent')).toBe('Points de Handicaps dépensés');
  });

  it.each([
    ['pc', false, '9 / 9'],
    ['pc', true, '5 / 9'],
    ['npc', false, '5 / 8'],
  ])('skips the steps with nothing to choose (%s, hindrance points: %s)', async (kind, points, expected) => {
    const { page, find, click, row, fixture } = await render({ kind });
    const bar = '[data-field="step-nav"]';
    if (points) await click(`${row('hindrances', 'hindrance:greedy')} [data-action="major"]`);
    page.querySelectorAll<HTMLElement>('.mat-step-header')[3]!.click();
    await fixture.whenStable();

    await click(`${bar} [data-action="next"]`);
    expect(find(bar)!.textContent).toContain(expected);
    await click(`${bar} [data-action="previous"]`);
    expect(find(bar)!.textContent).toContain('4 / ');
  });

  it('takes the name in the identity step, and shows it in the header', async () => {
    const { page, find, name } = await render();
    const field = '[data-step="identity"] [data-field="name"]';

    expect(page.querySelectorAll('[data-field="name"]')).toHaveLength(1);
    expect(find(`${field} input`)!.hasAttribute('required')).toBe(true);
    expect(find(field)!.textContent).toContain('Obligatoire pour enregistrer');
    expect(find('.sheet-header .name')!.textContent).toContain('Sans nom');

    await name('Reg');
    expect(find('.sheet-header .name')!.textContent!.trim()).toBe('Reg');
  });

  it('goes back to the name when saving without one', async () => {
    const { fixture, find, click, http } = await render();
    const bar = '[data-field="step-nav"]';
    document.body.appendChild(fixture.nativeElement);

    await click(`${bar} [data-action="next"]`);
    await click('[data-action="save"]');
    await fixture.whenStable();

    expect(find(bar)!.textContent).toContain('1 / 9');
    expect(document.activeElement).toBe(find('[data-field="name"] input'));
    http.expectNone((request) => request.method !== 'GET');
    fixture.nativeElement.remove();
  });

  it('saves the occupation, typed with the name', async () => {
    const { fixture, page, name, save, find } = await render();

    await name('Reg');
    const input = page.querySelector<HTMLInputElement>('[data-step="identity"] [data-field="occupation"] input')!;
    input.value = 'Cartographe';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(find('[data-field="sheet"]')!.textContent).toContain('Cartographe');
    expect((await save()).body).toMatchObject({ occupation: 'Cartographe' });
  });

  it('marks the complete steps, and those with nothing to choose, in the step list', async () => {
    const { page, click, row, name } = await render();
    const state = (index: number) => page.querySelectorAll('.mat-step-header')[index]!.querySelector('[data-state]')?.getAttribute('aria-label');

    expect(state(0)).toBeUndefined();
    expect(state(2)).toBeUndefined();
    expect(state(4)).toBe('Rien à choisir');

    await name('Reg');
    await click(`${row('identity', 'ancestry:folk')} button`);
    for (const attribute of ['agility', 'agility', 'agility', 'agility', 'smarts']) {
      await click(`[data-attribute="${attribute}"] [data-action="inc"]`);
    }

    expect(state(0)).toBe('Étape complète');
    expect(state(2)).toBe('Étape complète');
    expect(state(3)).toBeUndefined();
  });

  it('takes an optional portrait, shows it and can remove it', async () => {
    const portrait = 'data:image/webp;base64,AAAA';
    vi.spyOn(TestBed.inject(ImageReader), 'portrait').mockResolvedValue(portrait);
    const { fixture, page, name, save, find, click } = await render();
    const choose = async () => {
      const input = page.querySelector<HTMLInputElement>('input[data-image="portrait"]')!;
      Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'reg.png')] });
      input.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };

    await name('Reg');
    await choose();
    expect(find('.sheet-header img')!.getAttribute('src')).toBe(portrait);
    expect(find('[data-field="sheet"] img')!.getAttribute('alt')).toBe('Portrait de Reg');

    await click('[data-action="remove-portrait"]');
    expect(find('.sheet-header img[data-portrait]')).toBeNull();

    await choose();
    expect((await save()).body).toMatchObject({ portrait });
  });

  it('does not call an unfinished sheet compliant', async () => {
    const { find, click, row } = await render();

    await click(`${row('identity', 'ancestry:folk')} button`);

    expect(find('.sheet-header [data-status="compliant"]')).toBeNull();
    expect(find('.sheet-header [data-status="incomplete"]')!.textContent).toContain('Incomplet');
  });

  it('sums the character up: portrait, name, occupation, description and background', async () => {
    const existing = { ...newCharacter('pc', 'Reg'), ancestry: 'ancestry:folk', occupation: 'Cartographe', portrait: 'data:image/webp;base64,AAAA' };
    const { find } = await render({ existing });
    const sheet = find('[data-field="sheet"]')!;

    expect(sheet.querySelector('.who')!.firstElementChild!.tagName).toBe('IMG');
    expect(sheet.querySelector('.who h3')!.textContent!.trim()).toBe('Reg');
    expect(sheet.querySelector('.who')!.textContent).toContain('Cartographe');
    expect(sheet.querySelector('.who')!.textContent).toContain('Folk');
    for (const field of ['appearance', 'backstory']) {
      expect(sheet.querySelector(`[data-story="${field}"]`)!.textContent).toContain('Non renseigné');
    }
    expect(find('[data-field="not-exportable"]')!.textContent).toContain('incomplet');
  });

  it('folds the open step on demand, and unfolds it when moving on', async () => {
    const { page, find, click, fixture } = await render();
    const section = () => find('section[data-step="identity"]')!;
    const fold = '[data-field="step-nav"] [data-action="fold"]';
    const header = (index: number) => page.querySelectorAll<HTMLElement>('.mat-step-header')[index]!;

    await click(fold);
    expect(section().hidden).toBe(true);
    expect(find(fold)!.getAttribute('aria-expanded')).toBe('false');
    await click(fold);
    expect(section().hidden).toBe(false);

    // Un clic sur le titre de l'étape ouverte la replie aussi.
    header(0).click();
    await fixture.whenStable();
    expect(section().hidden).toBe(true);

    header(1).click();
    await fixture.whenStable();
    expect(find('section[data-step="hindrances"]')!.hidden).toBe(false);
  });

  const choose = async (fixture: { whenStable(): Promise<unknown> }, select: HTMLElement, value: string) => {
    (select as HTMLSelectElement).value = value;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  const field = (number: number, name: string) => `[data-progression="${number}"] [data-field="${name}"]`;
  const values = (select: HTMLElement) => [...(select as HTMLSelectElement).options].map(({ value }) => value).filter(Boolean);

  it('makes a character progress, one choice at a time', async () => {
    const { fixture, find, click, name, save } = await render();

    await name('Reg');
    // Le bouton reste à portée, dans le bandeau.
    expect(find('.sheet-header [data-action="advance"]')).not.toBeNull();
    await click('[data-action="advance"]');
    await choose(fixture, find(field(1, 'type'))!, 'attribute');
    await choose(fixture, find(field(1, 'target0'))!, 'vigor');

    expect(find('[data-progression="1"]')!.textContent).toContain('Vigueur d6');
    // La liste montre le choix fait.
    expect((find(field(1, 'target0')) as HTMLSelectElement).value).toBe('vigor');
    expect(find('[data-field="sheet"]')!.textContent).toContain('Vigueur d6');
    expect((await save()).body).toMatchObject({
      advances: 1,
      attributes: { vigor: 4 },
      progressions: [{ type: 'attribute', targets: ['vigor'] }],
    });
  });

  it('offers what fits the moment of each progression', async () => {
    const { fixture, find, click } = await render();

    await click('[data-action="add-progression"]');
    await choose(fixture, find(field(1, 'type'))!, 'skill');
    expect(values(find(field(1, 'target0'))!)).toEqual(['skill:stealth']);
    await choose(fixture, find(field(1, 'type'))!, 'skills');
    expect(values(find(field(1, 'target0'))!)).toEqual(['skill:fighting']);
  });

  it.each([
    [false, false],
    [true, true],
  ])('offers a Background Edge to a progression only if the universe allows it (%s)', async (backgroundEdgesLater, offered) => {
    const quick = element('edge', 'Quick', { category: 'Background', requirements: [] });
    const { fixture, find, click } = await render({ extra: [quick], universe: { backgroundEdgesLater } });

    await click('[data-action="add-progression"]');
    await choose(fixture, find(field(1, 'type'))!, 'edge');

    expect(find('[data-progression="1"] [data-ref="edge:quick"]') !== null).toBe(offered);
  });

  it('picks the Edge of a progression in the same table as at creation', async () => {
    const { fixture, find, click } = await render();
    const pick = (ref: string) => `[data-progression="1"] [data-ref="${ref}"]`;

    await click('[data-action="add-progression"]');
    await choose(fixture, find(field(1, 'type'))!, 'edge');

    expect(find(pick('edge:brave'))!.textContent).toContain('Social');
    // Prérequis non rempli : masqué tant que seuls les accessibles sont montrés.
    expect(find(pick('edge:swordsman'))).toBeNull();
    await click('[data-field="eligible-advances"] button');
    expect(find(pick('edge:swordsman'))!.textContent).toContain('Fighting d8+');
    await click(`${pick('edge:brave')} [data-action="add"]`);

    // Le choix fait, le tableau se replie sur l'Atout pris.
    expect(find(pick('edge:swordsman'))).toBeNull();
    expect(find(pick('edge:brave'))!.textContent).toContain('Brave');
    await click(`${pick('edge:brave')} [data-action="change"]`);
    expect(find(pick('edge:swordsman'))).not.toBeNull();
  });

  it('gives the rank from the progressions, and removes the last one first', async () => {
    const { find, click, page } = await render();

    for (let number = 0; number < 4; number++) await click('[data-action="add-progression"]');

    expect(find('[data-field="rank"]')!.textContent).toContain('Aguerri');
    expect(page.querySelectorAll('[data-action="remove-progression"]')).toHaveLength(1);
    await click('[data-action="remove-progression"]');
    expect(find('[data-field="rank"]')!.textContent).toContain('Novice');
  });

  it('gives a non-player character neither rank nor progressions', async () => {
    const { find, page } = await render({ kind: 'npc' });

    expect(find('[data-step="progressions"]')).toBeNull();
    expect(find('[data-action="advance"]')).toBeNull();
    expect(page.querySelector('.sheet-header')!.textContent).not.toContain('Novice');
  });

  it('gives abilities freely to a non-player character', async () => {
    const { click, find, row, name } = await render({ kind: 'npc' });

    await name('Reg');
    await click(`${row('abilities', 'hide1')} [data-action="add"]`);

    expect(find('[data-stat="toughness"]')?.textContent).toContain('6 (2)');
    expect(find('[data-status="compliant"]')).not.toBeNull();
  });

  it('hides the abilities from a player character until the waiver is on', async () => {
    const { click, find, row } = await render();

    expect(find(row('abilities', 'hide1'))).toBeNull();
    await click('[data-step="abilities"] [data-action="waive-abilities"]');

    expect(find(row('abilities', 'hide1'))).not.toBeNull();
  });

  it('keeps showing an ability taken without the waiver, and asks for it', async () => {
    const existing = { ...newCharacter('pc', 'Reg'), abilities: ['hide1'] };
    const { find, row } = await render({ existing });

    expect(find(row('abilities', 'hide1'))).not.toBeNull();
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

    expect(find(anomaly)!.classList).toContain('waived');
    // La dérogation est acceptée, mais la fiche reste à finir.
    expect(find('[data-status="incomplete"]')).not.toBeNull();
    const request = await save();
    expect(request.method).toBe('PUT');
    expect(request.url).toBe('/api/universes/7/characters/c1');
    expect(request.body.waivers).toHaveLength(1);
  });

  it('counts no points for a non-player character', async () => {
    const { find, name } = await render({ kind: 'npc' });
    await name('Reg');

    expect(find('[data-budget="attributes"]')).toBeNull();
    expect(find('[data-status="compliant"]')).not.toBeNull();
  });

  it('shows what hindrances change, at the chosen severity, and why', async () => {
    const sluggish = element('hindrance', 'Sluggish', {
      severity: 'either',
      modifiers: [
        { stat: 'pace', value: -1, severity: 'minor' },
        { stat: 'pace', value: -2, severity: 'major' },
      ],
      rollModifiers: [
        { trait: 'skill', key: 'stealth', value: -2, severity: 'major' },
        { trait: 'attribute', key: 'agility', value: -1, conditional: true, note: 'dans la boue' },
        { trait: 'bennies', value: 1 },
      ],
    });
    const existing: Character = {
      ...newCharacter('npc', 'Reg'),
      hindrances: [{ ref: sluggish.ref, severity: 'major' }],
      skills: [{ ref: 'skill:stealth', die: 6 }],
    };

    const { find, page, row } = await render({ kind: 'npc', existing, extra: [sluggish] });

    expect(find('[data-stat="pace"]')!.textContent).toContain('4');
    expect(find('[data-field="sheet"]')!.textContent).toContain('Stealth d6 (−2)');
    expect(find('[data-field="sheet"]')!.textContent).toContain('Unskilled Attempt d4−2');
    expect(find('[data-field="sheet"]')!.textContent).toContain('Agilité d4 (selon circonstances)');
    expect(find(row('skills', 'skill:stealth'))!.textContent).toContain('−2 (Sluggish)');
    expect(find('[data-step="attributes"] [data-attribute="agility"]')!.textContent).toContain('selon circonstances (Sluggish)');
    const lines = [...page.querySelectorAll('[data-effect]')].map((line) => line.textContent!.replace(/\s+/g, ' ').trim());
    expect(lines).toEqual([
      'Allure −2 — Sluggish',
      'Stealth −2 — Sluggish',
      'Agilité −1 — Sluggish (selon circonstances) : dans la boue',
      'Jetons +1 — Sluggish',
    ]);
  });

  it('exports only a saved and finished sheet', async () => {
    const download = vi.spyOn(TestBed.inject(FileDownload), 'json').mockImplementation(() => undefined);
    const { fixture, http, find, click, name } = await render({ kind: 'npc', existing: newCharacter('npc', 'Élie') });

    await click('[data-action="export-foundry"]');
    http.expectOne('/api/universes/7/characters/c1/foundry').flush({ name: 'Élie' });
    await fixture.whenStable();
    expect(download).toHaveBeenCalledWith('elie.json', { name: 'Élie' });
    expect(find('[data-action="export-pdf"]')!.getAttribute('href')).toBe('/universes/7/characters/c1/print');

    await name('Reg');
    expect(find('[data-action="export-foundry"]')).toBeNull();
    expect(find('[data-field="export-hint"]')).not.toBeNull();
  });

  it('copies the Torgan Stat Bloc, or downloads it when the clipboard refuses', async () => {
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'richText').mockResolvedValueOnce().mockRejectedValueOnce(new Error('refused'));
    const download = vi.spyOn(TestBed.inject(FileDownload), 'file').mockImplementation(() => undefined);
    const { fixture, http, find, click } = await render({ kind: 'npc', existing: newCharacter('npc', 'Élie') });
    const export_ = async () => {
      await click('[data-action="export-stat-bloc"]');
      http.expectOne('/api/universes/7/characters/c1/stat-bloc').flush({ html: '<p>Élie</p>', text: 'Élie' });
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };

    await export_();
    expect(copy).toHaveBeenCalledWith('<p>Élie</p>', 'Élie');
    expect(find('[data-field="export-status"]')!.textContent).toContain('Stat Bloc copié');

    await export_();
    expect(download).toHaveBeenCalledWith('elie.html', expect.stringContaining('<p>Élie</p>'), 'text/html');
  });

  it('offers the Joker box to non-player characters only', async () => {
    const npc = await render({ kind: 'npc', existing: newCharacter('npc', 'Élie') });

    await npc.click('[data-field="wildcard"] input');
    expect(npc.find('[data-field="wildcard"] input')).toHaveProperty('checked', true);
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
