import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Universe } from '@swade-repo/rules';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { UniverseList } from './universe-list';

const ferremont: Universe = {
  id: '1',
  name: 'Ferremont',
  description: 'Dark fantasy',
  theme: 'fantasy',
  companions: ['fantasy'],
  rules: [],
};

describe('UniverseList', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UniverseList, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render(universes: Universe[]) {
    const fixture = TestBed.createComponent(UniverseList);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes').flush(universes);
    await fixture.whenStable();
    return { fixture, http, page: fixture.nativeElement as HTMLElement };
  }

  const click = (root: ParentNode, action: string) =>
    root.querySelector<HTMLElement>(`[data-action="${action}"]`)!.click();

  it('says when there is no universe', async () => {
    const { page } = await render([]);

    expect(page.textContent).toContain('Aucun univers pour le moment.');
  });

  it('shows each universe with its own theme and companions', async () => {
    const { page } = await render([ferremont]);
    const card = page.querySelector('mat-card[data-theme="fantasy"]')!;

    expect(card.textContent).toContain('Ferremont');
    expect(card.textContent).toContain('Dark fantasy');
    expect(card.querySelector('mat-chip')?.textContent).toContain('Fantasy');
  });

  it('shows the logo of a universe instead of the theme icon', async () => {
    const { page } = await render([{ ...ferremont, logo: 'data:image/png;base64,AAAA' }]);

    expect(page.querySelector('mat-card img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(page.querySelector('mat-card-header mat-icon')).toBeNull();
  });

  it('deletes a universe once confirmed', async () => {
    const { fixture, http, page } = await render([ferremont]);

    click(page, 'delete');
    await fixture.whenStable();
    expect(document.body.textContent).toContain('« Ferremont » sera définitivement supprimé.');
    click(document.body, 'confirm');
    await fixture.whenStable();

    await vi.waitFor(() => http.expectOne({ method: 'DELETE', url: '/api/universes/1' }).flush(null));
    await fixture.whenStable();
    expect(page.querySelector('mat-card[data-theme="fantasy"]')).toBeNull();
  });

  it('keeps the edit, duplicate and delete buttons together', async () => {
    const { page } = await render([ferremont]);

    expect(page.querySelectorAll('mat-card-actions .manage > *')).toHaveLength(3);
  });

  it('puts the companions above the description, at the same height on every card', async () => {
    const { page } = await render([ferremont]);

    expect(page.querySelector('mat-card-content')!.firstElementChild!.tagName).toBe('MAT-CHIP-SET');
  });

  it('duplicates a universe, with or without its characters', async () => {
    const { fixture, http, page } = await render([ferremont]);

    click(page, 'duplicate');
    await fixture.whenStable();
    const name = document.querySelector<HTMLInputElement>('[data-field="copy-name"] input')!;
    expect(name.value).toBe('Ferremont (copie)');
    document.querySelector<HTMLInputElement>('[data-field="copy-characters"] input')!.click();
    await fixture.whenStable();
    click(document.body, 'copy');

    const request = http.expectOne({ method: 'POST', url: '/api/universes/1/duplicate' });
    expect(request.request.body).toEqual({ name: 'Ferremont (copie)', characters: true });
    request.flush({ ...ferremont, id: '2', name: 'Ferremont (copie)' });
    await fixture.whenStable();

    await vi.waitFor(() => expect(page.querySelectorAll('mat-card[data-theme]')).toHaveLength(2));
  });

  it('keeps the dialog open when the name is taken', async () => {
    const { fixture, http, page } = await render([ferremont]);

    click(page, 'duplicate');
    await fixture.whenStable();
    click(document.body, 'copy');
    http
      .expectOne('/api/universes/1/duplicate')
      .flush({ anomalies: [{ code: 'universe.name.taken' }] }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();

    expect(document.querySelector('mat-dialog-container [role="alert"]')).not.toBeNull();
    document.querySelector<HTMLElement>('mat-dialog-container [mat-dialog-close]')!.click();
  });

  it('reports an unreachable server', async () => {
    const fixture = TestBed.createComponent(UniverseList);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/universes')
      .flush(null, { status: 504, statusText: 'Gateway Timeout' });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Le serveur ne répond pas.');
  });
});
