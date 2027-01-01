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
    http.expectOne('/api/universes/7/catalogue').flush({ elements, missingSources });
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
    expect(names()).toEqual(['Brave', 'Alert', 'Homemade']);
    expect(page.textContent).toContain('Aguerri, Agilité d8+');
  });

  it('filters by nature and by name', async () => {
    const { click, type, names } = await render();

    await type('[data-field="search"]', 'bra');
    expect(names()).toEqual(['Brave']);

    await type('[data-field="search"]', '');
    await click('[data-kind="hindrance"] button');
    expect(names()).toEqual(['Clumsy']);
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
    await vi.waitFor(() => http.expectOne('/api/universes/7/catalogue').flush({ elements: [], missingSources: [] }));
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
