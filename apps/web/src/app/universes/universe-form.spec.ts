import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { ImageReader } from './image-reader';
import { UniverseForm } from './universe-form';

describe('UniverseForm', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UniverseForm, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render(id?: string) {
    const fixture = TestBed.createComponent(UniverseForm);
    if (id) fixture.componentRef.setInput('id', id);
    const http = TestBed.inject(HttpTestingController);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const type = (field: string, value: string) => {
      const input = page.querySelector<HTMLInputElement>(`[formcontrolname="${field}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const click = async (action: string) => {
      page.querySelector<HTMLElement>(`[data-action="${action}"]`)!.click();
      await fixture.whenStable();
    };
    return { fixture, http, navigate, page, type, click, form: fixture.componentInstance['form'] };
  }

  it('lets the universe use the imported compendiums', async () => {
    const { fixture, http, page, type, click } = await render();
    http.expectOne('/api/foundry/imported').flush([
      { source: 'core', title: 'Core', version: '1', importedAt: '', counts: {} },
      { source: 'world:etu/atouts', world: 'ETU', title: 'Atouts', version: '', importedAt: '', counts: {} },
    ]);
    await fixture.whenStable();

    type('name', 'Pinebox');
    const chips = page.querySelectorAll<HTMLElement>('[data-pack] button');
    expect(page.querySelector('[data-pack="world:etu/atouts"]')!.textContent).toContain('ETU — Atouts');
    expect(chips).toHaveLength(1);
    chips[0]!.click();
    await fixture.whenStable();
    await click('save');

    expect(http.expectOne({ method: 'POST', url: '/api/universes' }).request.body.packs).toEqual(['world:etu/atouts']);
  });

  it('creates a universe with its rules then goes back to the list', async () => {
    const { http, navigate, type, click, form } = await render();

    type('name', 'Orth');
    form.controls.theme.setValue('horror');
    await click('add-rule');
    form.controls.rules.at(0).controls.name.setValue('Érudits');
    await click('add-effect');
    await click('save');

    const request = http.expectOne({ method: 'POST', url: '/api/universes' });
    expect(request.request.body).toEqual({
      name: 'Orth',
      description: '',
      theme: 'horror',
      companions: [],
      packs: [],
      ancestryPoints: 2,
      backgroundEdgesLater: false,
      rules: [{ name: 'Érudits', description: '', effects: [{ target: 'skillPoints', amount: 1 }] }],
    });
    request.flush({ id: '1', ...request.request.body });
    expect(navigate).toHaveBeenCalledWith(['/universes']);
  });

  it('explains why an invalid universe is not sent', async () => {
    const { http, page, click } = await render();

    await click('save');

    expect(page.textContent).toContain('Le nom de l’univers est obligatoire.');
    http.expectNone('/api/universes');
  });

  it('shows the refusal of the server', async () => {
    const { fixture, http, page, type, click } = await render();

    type('name', 'Orth');
    await click('save');
    http
      .expectOne('/api/universes')
      .flush({ anomalies: [{ code: 'universe.name.taken' }] }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();

    expect(page.textContent).toContain('Un univers porte déjà ce nom.');
  });

  it('updates an existing universe', async () => {
    const { fixture, http, page, click } = await render('7');
    const universe = {
      id: '7',
      name: 'Orth',
      description: '',
      theme: 'horror',
      companions: ['scifi'],
      packs: [],
      ancestryPoints: 2,
      backgroundEdgesLater: true,
      rules: [{ name: 'Malédiction', description: '', effects: [{ target: 'freeEdges', amount: 2 }] }],
    };
    http.expectOne({ method: 'GET', url: '/api/universes/7' }).flush(universe);
    await fixture.whenStable();

    expect(page.querySelector('[data-budget="freeEdges"]')?.textContent).toContain('2');
    await click('save');

    const request = http.expectOne({ method: 'PUT', url: '/api/universes/7' });
    const { id: _id, ...input } = universe;
    expect(request.request.body).toEqual(input);
  });

  it('sends the chosen logo once the universe is saved', async () => {
    const logo = 'data:image/webp;base64,AAAA';
    vi.spyOn(TestBed.inject(ImageReader), 'logo').mockResolvedValue(logo);
    const { fixture, http, navigate, page, type, click } = await render();

    type('name', 'Orth');
    const input = page.querySelector<HTMLInputElement>('input[data-image="logo"]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'logo.png')] });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(page.querySelector('app-universe-logo img')?.getAttribute('src')).toBe(logo);

    await click('save');
    http.expectOne({ method: 'POST', url: '/api/universes' }).flush({ id: '1' });
    const request = http.expectOne({ method: 'PUT', url: '/api/universes/1/logo' });
    expect(request.request.body).toEqual({ logo });
    request.flush(null);
    expect(navigate).toHaveBeenCalledWith(['/universes']);
  });

  it('previews the chosen background and sends it once the universe is saved', async () => {
    const image = 'data:image/webp;base64,BBBB';
    vi.spyOn(TestBed.inject(ImageReader), 'background').mockResolvedValue(image);
    const { fixture, http, page, type, click } = await render();

    type('name', 'Orth');
    const input = page.querySelector<HTMLInputElement>('input[data-image="background"]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'map.jpg')] });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(document.documentElement.style.getPropertyValue('--universe-background')).toContain(image);

    await click('save');
    http.expectOne({ method: 'POST', url: '/api/universes' }).flush({ id: '1' });
    const request = http.expectOne({ method: 'PUT', url: '/api/universes/1/background' });
    expect(request.request.body).toEqual({ image });
    request.flush(null);

    fixture.destroy();
    expect(document.documentElement.style.getPropertyValue('--universe-background')).toBe('');
  });

  it('never saves over a universe that could not be loaded', async () => {
    const { fixture, http, page } = await render('9');
    http.expectOne('/api/universes/9').flush(null, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(page.textContent).toContain('Cet univers n’existe pas ou plus.');
    expect(page.querySelector('[data-action="save"]')).toBeNull();
  });

  it('previews the chosen theme and restores the default on leaving', async () => {
    const { fixture, form } = await render();

    form.controls.theme.setValue('western');
    await fixture.whenStable();
    expect(document.documentElement.dataset['theme']).toBe('western');

    fixture.destroy();
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });
});
