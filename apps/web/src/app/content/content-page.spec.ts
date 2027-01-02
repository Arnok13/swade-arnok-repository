import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { ContentPage } from './content-page';

const core = { source: 'core', title: 'Core Rules', version: '14.0' };

describe('ContentPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ContentPage, provideTranslocoTesting()],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(ContentPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/foundry/default-path').flush({ path: 'K:/Foundry/Data' });
    http.expectOne('/api/foundry/imported').flush([]);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const input = page.querySelector<HTMLInputElement>('input')!;
    const click = async (action: string) => {
      page.querySelector<HTMLElement>(`[data-action="${action}"]`)!.click();
      await fixture.whenStable();
    };
    return { fixture, http, page, input, click };
  }

  it('suggests the usual Foundry folder', async () => {
    const { input, page } = await render();

    expect(input.value).toBe('K:/Foundry/Data');
    expect(page.textContent).toContain('Rien n’a encore été importé.');
  });

  it('scans the folder given by the GM, imports the modules found and shows the result', async () => {
    const { fixture, http, page, input, click } = await render();
    input.value = 'D:/MyFoundry';
    input.dispatchEvent(new Event('input'));

    await click('scan');
    const scan = http.expectOne('/api/foundry/scan');
    expect(scan.request.body).toEqual({ path: 'D:/MyFoundry' });
    scan.flush({ dataPath: 'D:/MyFoundry/Data', modules: [core], packs: [] });
    await fixture.whenStable();
    expect(page.textContent).toContain('Core Rules');

    await click('import');
    const request = http.expectOne('/api/foundry/import');
    expect(request.request.body).toEqual({ path: 'D:/MyFoundry/Data', sources: ['core'] });
    request.flush([{ ...core, importedAt: '2027-01-01T10:00:00Z', counts: { edge: 138 } }]);
    await fixture.whenStable();

    http.expectOne('/api/foundry/imported').flush([{ ...core, importedAt: '2027-01-01T10:00:00Z', counts: { edge: 138 } }]);
    await fixture.whenStable();
    expect(page.querySelector('[data-source="core"]')?.textContent).toContain('138');
    expect(page.querySelector('[data-source="core"]')?.textContent).toContain('Atouts');
  });

  it('offers the compendiums of the worlds, and imports the checked ones', async () => {
    const { fixture, http, page, click } = await render();
    const pack = { source: 'world:etu/atouts', world: 'ETU', title: 'Atouts' };

    await click('scan');
    http.expectOne('/api/foundry/scan').flush({ dataPath: 'D:/Data', modules: [], packs: [{ ...pack, counts: { edge: 31 } }] });
    await fixture.whenStable();
    const box = page.querySelector('[data-pack="world:etu/atouts"]')!;
    expect(box.textContent).toContain('31');
    expect(page.querySelector<HTMLButtonElement>('[data-action="import"]')!.disabled).toBe(true);

    box.querySelector<HTMLInputElement>('input')!.click();
    await fixture.whenStable();
    await click('import');
    const request = http.expectOne('/api/foundry/import');
    expect(request.request.body).toEqual({ path: 'D:/Data', sources: ['world:etu/atouts'] });
    const imported = { ...pack, version: '', importedAt: '2027-01-02T10:00:00Z', counts: { edge: 31 } };
    request.flush([imported]);
    await fixture.whenStable();
    http.expectOne('/api/foundry/imported').flush([imported]);
    await fixture.whenStable();

    expect(page.querySelector('[data-world="ETU"]')?.textContent).toContain('31');
  });

  it('gathers the compendiums of a world on one card, as for a rule book', async () => {
    const pack = (name: string, importedAt: string, counts: object) => ({ source: `world:etu/${name}`, world: 'ETU', title: name, version: '', importedAt, counts });
    const fixture = TestBed.createComponent(ContentPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/foundry/default-path').flush({ path: '' });
    http.expectOne('/api/foundry/imported').flush([
      { ...core, importedAt: '2027-01-01T10:00:00Z', counts: { edge: 138 } },
      pack('Atouts', '2027-01-01T10:00:00Z', { edge: 18, skill: 3 }),
      pack('Handicaps', '2027-01-02T10:00:00Z', { edge: 2, hindrance: 4 }),
    ]);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    const cards = page.querySelectorAll('[data-world]');
    expect(cards).toHaveLength(1);
    const text = cards[0]!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('ETU');
    expect(text).toContain('Atouts, Handicaps');
    expect(text).toContain('02/01/2027');
    expect(text).toContain('Atouts20');
    expect(page.querySelectorAll('[data-source]')).toHaveLength(1);
  });

  it('explains a wrong folder', async () => {
    const { fixture, http, page, click } = await render();

    await click('scan');
    http
      .expectOne('/api/foundry/scan')
      .flush({ anomalies: [{ code: 'foundry.path.invalid' }] }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();

    expect(page.textContent).toContain('Ce dossier ne contient pas de données Foundry VTT.');
  });
});
