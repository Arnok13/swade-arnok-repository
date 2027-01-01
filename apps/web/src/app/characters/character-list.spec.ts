import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CharacterSummary } from '@swade-repo/rules';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { CharacterList } from './character-list';

const riko: CharacterSummary = { id: 'c1', name: 'Riko', kind: 'pc', rank: 0, ancestry: 'Folk', status: 'non-compliant' };

describe('CharacterList', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CharacterList, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render(characters: CharacterSummary[]) {
    const fixture = TestBed.createComponent(CharacterList);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules: [] });
    http.expectOne('/api/universes/7/characters').flush(characters);
    await fixture.whenStable();
    return { fixture, http, page: fixture.nativeElement as HTMLElement };
  }

  it('lists the characters and marks those which do not conform', async () => {
    const { page } = await render([riko]);

    expect(page.textContent).toContain('Personnages de Orth');
    expect(page.textContent).toContain('Riko');
    expect(page.textContent).toContain('Folk');
    expect(page.querySelector('[data-status="non-compliant"]')?.textContent).toContain('Non conforme');
  });

  it('says when there is none', async () => {
    const { page } = await render([]);

    expect(page.textContent).toContain('Aucun personnage pour le moment.');
  });

  it('deletes a character once confirmed', async () => {
    const { fixture, http, page } = await render([riko]);

    page.querySelector<HTMLElement>('[data-action="delete"]')!.click();
    await fixture.whenStable();
    document.body.querySelector<HTMLElement>('[data-action="confirm"]')!.click();
    await fixture.whenStable();

    await vi.waitFor(() => http.expectOne({ method: 'DELETE', url: '/api/universes/7/characters/c1' }).flush(null));
    await fixture.whenStable();
    expect(page.textContent).not.toContain('Riko');
  });
});
