import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CatalogueElement } from '@swade-repo/rules';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { CataloguePage } from './catalogue-page';

const element = (name: string, changes: Partial<CatalogueElement> = {}): CatalogueElement => ({
  ref: `edge:${name.toLowerCase()}`,
  key: name.toLowerCase(),
  kind: 'edge',
  source: 'core',
  name,
  description: `<p>About ${name}</p>`,
  data: { requirements: [{ type: 'rank', value: 1 }, { type: 'attribute', selector: 'agility', value: 8 }] },
  banned: false,
  versions: [changes.source ?? 'core'],
  ...changes,
});

const own = element('Homemade', { id: 'e1', source: 'universe', description: '<b>plain</b>', data: {} });

describe('CataloguePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CataloguePage, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render(missingSources: string[] = []) {
    const fixture = TestBed.createComponent(CataloguePage);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [] });
    const elements = [element('Brave'), element('Alert'), own, element('Clumsy', { kind: 'hindrance', data: { severity: 'major' } })];
    http.expectOne('/api/universes/7/catalogue').flush({ elements, abilities: [], missingSources });
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const click = async (selector: string, root: ParentNode = page) => {
      root.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    const type = async (selector: string, value: string, root: ParentNode = page) => {
      const input = root.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const names = () => [...page.querySelectorAll('.element-name')].map((node) => node.textContent?.trim());
    return { fixture, http, page, click, type, names };
  }

  it('wears the theme of the universe and lists its edges with their requirements', async () => {
    const { page, names } = await render();

    expect(document.documentElement.dataset['theme']).toBe('horror');
    expect(page.textContent).toContain('Catalogue de Orth');
    expect(names()).toEqual(['Alert', 'Brave', 'Homemade']);
    expect(page.textContent).toContain('Aguerri, Agilité d8+');
  });

  it('filters by nature and by name', async () => {
    const { click, type, names } = await render();

    await type('[data-field="search"] input', 'bra');
    expect(names()).toEqual(['Brave']);

    await type('[data-field="search"] input', '');
    await click('[data-kind="hindrance"]');
    expect(names()).toEqual(['Clumsy']);
  });

  it('filters by origin, several at once, across natures', async () => {
    const { page, click, names } = await render();
    const chips = () => [...page.querySelectorAll('[data-source]')].map((chip) => chip.getAttribute('data-source'));
    expect(chips()).toEqual(['core', 'universe']);

    await click('[data-source="universe"] button');
    expect(names()).toEqual(['Homemade']);
    await click('[data-kind="hindrance"]');
    expect(names()).toEqual([]);

    await click('[data-source="core"] button');
    expect(names()).toEqual(['Clumsy']);

    await click('[data-source="core"] button');
    await click('[data-source="universe"] button');
    await click('[data-kind="edge"]');
    expect(names()).toEqual(['Alert', 'Brave', 'Homemade']);
  });

  it('signals a replacement and switches the version', async () => {
    const { fixture, http, page, click } = await render();
    expect(page.querySelector('[data-ref="edge:brave"]')?.textContent).not.toContain('Remplace');
    const versions = ['core', 'fantasy'] as const;
    await click('[data-kind="hindrance"]');
    await click('[data-kind="edge"]');
    fixture.componentInstance['catalogue'].set({
      elements: [element('Brave', { source: 'fantasy', versions: [...versions] })],
      abilities: [],
      missingSources: [],
    });
    await fixture.whenStable();
    const row = () => page.querySelector('[data-ref="edge:brave"]')!;
    expect(row().textContent).toContain('Remplace : Livre de base');

    await click('[data-ref="edge:brave"] mat-expansion-panel-header');
    await click('[data-ref="edge:brave"] [data-version="core"] button');

    const request = http.expectOne({ method: 'PUT', url: '/api/universes/7/versions' });
    expect(request.request.body).toEqual({ ref: 'edge:brave', source: 'core' });
    request.flush(null);
    http.expectOne('/api/universes/7/catalogue').flush({
      elements: [element('Brave', { versions: [...versions] })],
      abilities: [],
      missingSources: [],
    });
    await fixture.whenStable();
    expect(row().textContent).toContain('Autre version : Compagnon Fantasy');
  });

  it('bans an element', async () => {
    const { fixture, http, page, click } = await render();

    await click('[data-ref="edge:brave"] mat-slide-toggle button');

    const request = http.expectOne({ method: 'PUT', url: '/api/universes/7/bans' });
    expect(request.request.body).toEqual({ ref: 'edge:brave', banned: true });
    request.flush(null);
    await fixture.whenStable();
    expect(page.querySelector('[data-ref="edge:brave"]')?.textContent).toContain('Interdit');
  });

  it('warns about content not imported yet', async () => {
    const { page } = await render(['core', 'scifi']);

    expect(page.textContent).toContain('Contenu non importé : Livre de base, Compagnon Science-fiction.');
  });

  it('adds an element of its own with a requirement, then reloads', async () => {
    const { fixture, http, click, type } = await render();

    await click('[data-action="add"]');
    await type('[formcontrolname="name"]', 'Sky Dancer', document.body);
    await click('[data-action="add-requirement"]', document.body);
    await click('[data-action="save-element"]', document.body);

    const request = http.expectOne({ method: 'POST', url: '/api/universes/7/elements' });
    expect(request.request.body).toEqual({
      kind: 'edge',
      name: 'Sky Dancer',
      description: '',
      data: { category: '', isArcaneBackground: false, requirements: [{ type: 'rank', value: 0 }] },
    });
    request.flush({});
    await fixture.whenStable();
    await vi.waitFor(() => http.expectOne('/api/universes/7/catalogue').flush({ elements: [], abilities: [], missingSources: [] }));
  });

  it('adds an effect to an edge of its own', async () => {
    const { http, click, type } = await render();

    await click('[data-action="add"]');
    await type('[formcontrolname="name"]', 'Sprinter', document.body);
    await click('[data-action="add-effect"]', document.body);
    await type('[formcontrolname="value"]', '2', document.body);
    await click('[data-action="save-element"]', document.body);

    const request = http.expectOne({ method: 'POST', url: '/api/universes/7/elements' });
    expect(request.request.body.data.modifiers).toEqual([{ stat: 'pace', value: 2 }]);
  });

  it('only lets the own elements be changed, and shows their text as typed', async () => {
    const { fixture, http, page, click } = await render();

    expect(page.querySelector('[data-ref="edge:brave"] [data-action="delete"]')).toBeNull();
    await click('[data-ref="edge:homemade"] mat-expansion-panel-header');
    expect(page.querySelector('[data-ref="edge:homemade"]')?.textContent).toContain('<b>plain</b>');

    await click('[data-ref="edge:homemade"] [data-action="delete"]');
    await click('[data-action="confirm"]', document.body);
    await vi.waitFor(() => http.expectOne({ method: 'DELETE', url: '/api/universes/7/elements/e1' }).flush(null));
    await fixture.whenStable();
    expect(page.querySelector('[data-ref="edge:homemade"]')).toBeNull();
  });
});

describe('CataloguePage filters and sorting', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CataloguePage, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  const edge = (name: string, category: string, rank: number) =>
    element(name, { data: { category, requirements: [{ type: 'rank', value: rank }] } });
  const other = (name: string, kind: CatalogueElement['kind'], data: Record<string, unknown>) =>
    element(name, { kind, data, ref: `${kind}:${name.toLowerCase()}` });

  async function render() {
    const fixture = TestBed.createComponent(CataloguePage);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'neutral', companions: [], rules: [] });
    http.expectOne('/api/universes/7/catalogue').flush({
      abilities: [],
      missingSources: [],
      elements: [
        edge('Ace', 'Professional', 0),
        edge('Block', 'Combat', 1),
        edge('Command', 'Leadership', 0),
        edge('Dodge', 'Combat', 0),
        other('Greedy', 'hindrance', { severity: 'either' }),
        other('Mean', 'hindrance', { severity: 'minor' }),
        other('Vow', 'hindrance', { severity: 'major' }),
        other('Athletics', 'skill', { attribute: 'agility' }),
        other('Science', 'skill', { attribute: 'smarts' }),
        other('Blast', 'power', { rank: 'Seasoned', pp: 3 }),
        other('Bolt', 'power', { rank: 'Novice', pp: 1 }),
        other('Zombie', 'power', { rank: 'Veteran', pp: 3 }),
        other('Arcane', 'power', { rank: 'Veteran', pp: 2 }),
      ],
    });
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const click = async (selector: string, root: ParentNode = page) => {
      root.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    /** Clique des puces de filtre, ou un critère de tri. */
    const choose = async (field: string, ...values: string[]) => {
      for (const value of values) await click(`[data-field="${field}"] [data-value="${value}"] button`);
    };
    /** Saisit le début d'une catégorie puis retient la suggestion. */
    const category = async (typed: string, value: string) => {
      const input = page.querySelector<HTMLInputElement>('[data-field="category"] input')!;
      input.focus();
      input.dispatchEvent(new Event('focusin'));
      input.value = typed;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(`mat-option[data-value="${value}"]`, document.body);
    };
    const nature = (kind: string) => click(`[data-kind="${kind}"]`);
    const names = () => [...page.querySelectorAll('.element-name')].map((node) => node.textContent?.trim());
    const fields = () => [...page.querySelectorAll('[data-field]')].map((node) => node.getAttribute('data-field'));
    return { page, click, choose, category, nature, names, fields };
  }

  it('shows the category of the edges, and combines category and rank', async () => {
    const { page, choose, category, names, fields } = await render();
    expect(fields()).toEqual(['search', 'sort', 'category', 'rank']);
    const block = page.querySelector('[data-ref="edge:block"]')!;
    expect(block.querySelector('.category span')?.textContent?.trim()).toBe('Combat');
    expect(block.querySelector('.category mat-icon')?.textContent?.trim()).toBe('sports_martial_arts');
    expect(block.querySelector('.summary')?.textContent?.trim()).toBe('Aguerri');

    await category('comb', 'Combat');
    expect(names()).toEqual(['Block', 'Dodge']);
    await choose('rank', 'Novice');
    expect(names()).toEqual(['Dodge']);
  });

  it('sorts the edges by rank or by category, then by name', async () => {
    const { choose, names } = await render();

    await choose('sort', 'rank');
    expect(names()).toEqual(['Ace', 'Command', 'Dodge', 'Block']);
    await choose('sort', 'category');
    expect(names()).toEqual(['Block', 'Dodge', 'Command', 'Ace']);
  });

  it('filters and sorts the hindrances by severity', async () => {
    const { nature, choose, names, fields } = await render();
    await nature('hindrance');
    expect(fields()).toEqual(['search', 'sort', 'severity']);

    await choose('sort', 'severity');
    expect(names()).toEqual(['Mean', 'Vow', 'Greedy']);
    await choose('severity', 'major', 'either');
    expect(names()).toEqual(['Vow', 'Greedy']);
  });

  it('counts each value, and resets every filter at once', async () => {
    const { page, click, choose, category, names } = await render();
    expect(page.querySelector('[data-field="rank"] [data-value="Novice"]')?.textContent).toContain('3');
    expect(page.querySelector('[data-kind="power"]')?.textContent).toContain('4');
    expect(page.querySelector('[data-action="reset"]')).toBeNull();

    await category('comb', 'Combat');
    await choose('rank', 'Seasoned');
    expect(names()).toEqual(['Block']);
    await click('[data-action="reset"]');
    expect(names()).toHaveLength(4);
  });

  it('filters the skills by linked attribute', async () => {
    const { nature, choose, names } = await render();
    await nature('skill');

    await choose('attribute', 'smarts');
    expect(names()).toEqual(['Science']);
  });

  it('sorts and filters the powers by rank, and forgets both on another nature', async () => {
    const { nature, choose, names } = await render();
    await nature('power');

    await choose('sort', 'rank');
    expect(names()).toEqual(['Bolt', 'Blast', 'Arcane', 'Zombie']);
    await choose('rank', 'Veteran');
    expect(names()).toEqual(['Arcane', 'Zombie']);

    await nature('edge');
    expect(names()).toEqual(['Ace', 'Block', 'Command', 'Dodge']);
  });
});

describe('CataloguePage with a personal compendium', () => {
  it('names it after its world, and filters on it', async () => {
    TestBed.configureTestingModule({
      imports: [CataloguePage, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(CataloguePage);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [] });
    const source = 'world:etu/atouts';
    http.expectOne('/api/universes/7/catalogue').flush({
      elements: [element('Brave'), element('Exorcist', { source })],
      abilities: [],
      missingSources: ['world:gone/atouts'],
      packs: [{ source, world: 'ETU', title: 'Atouts' }],
    });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('world:gone/atouts');
    const chip = page.querySelector(`mat-chip-option[data-source="${source}"]`)!;
    expect(chip.textContent).toContain('ETU — Atouts');
    chip.querySelector<HTMLElement>('button')!.click();
    await fixture.whenStable();
    expect([...page.querySelectorAll('.element-name')].map((node) => node.textContent?.trim())).toEqual(['Exorcist']);
  });
});

describe('CataloguePage bottom bar', () => {
  it('goes back to the top, or on to the next nature, the first one after the last', async () => {
    TestBed.configureTestingModule({
      imports: [CataloguePage, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(CataloguePage);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    const scrolled = vi.fn();
    (fixture.nativeElement as HTMLElement).scrollIntoView = scrolled;
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [] });
    http.expectOne('/api/universes/7/catalogue').flush({ elements: [element('Brave')], abilities: [], missingSources: [] });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const click = async (action: string) => {
      page.querySelector<HTMLElement>(`[data-action="${action}"]`)!.click();
      await fixture.whenStable();
    };
    const active = () => page.querySelector('[data-kind][aria-selected="true"]')?.getAttribute('data-kind');

    await click('top');
    expect(scrolled).toHaveBeenCalledTimes(1);

    expect(page.querySelector('[data-action="next-kind"]')!.textContent).toContain('Pouvoirs');
    await click('next-kind');
    expect(active()).toBe('power');
    expect(page.querySelector('[data-action="next-kind"]')!.textContent).toContain('Ascendances');
    await click('next-kind');
    expect(active()).toBe('ancestry');
    expect(scrolled).toHaveBeenCalledTimes(3);
  });
});

describe('CataloguePage default skills', () => {
  it('lets the universe choose them, among the skills only', async () => {
    TestBed.configureTestingModule({
      imports: [CataloguePage, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(CataloguePage);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [] });
    const elements = [element('Brave'), element('Stealth', { kind: 'skill', key: 'stealth', ref: 'skill:stealth' })];
    http.expectOne('/api/universes/7/catalogue').flush({ elements, abilities: [], missingSources: [] });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[data-action="core"]')).toBeNull();

    page.querySelector<HTMLElement>('[data-kind="skill"]')!.click();
    await fixture.whenStable();
    const box = page.querySelector<HTMLInputElement>('[data-action="core"] input')!;
    expect(box.checked).toBe(true);
    box.click();
    await fixture.whenStable();

    const request = http.expectOne({ method: 'PUT', url: '/api/universes/7/core-skills' });
    expect(request.request.body).toEqual({ ref: 'skill:stealth', core: false });
    expect(box.checked).toBe(false);
  });
});
