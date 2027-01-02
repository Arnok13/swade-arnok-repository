import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type CatalogueElement, type Character, elementRef, newCharacter } from '@swade-repo/rules';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { CharacterPrint } from './character-print';

const element = (kind: CatalogueElement['kind'], name: string, data: Record<string, unknown> = {}, description = ''): CatalogueElement => {
  const key = name.toLowerCase();
  return { kind, key, name, data, description, source: 'core', ref: elementRef(kind, key), banned: false, versions: ['core'] };
};
const elements = [
  element('ancestry', 'Folk'),
  element('skill', 'Stealth', { attribute: 'agility' }),
  element('hindrance', 'Greedy', { severity: 'either', modifiers: [{ stat: 'pace', value: -1 }] }, '<p>Wants <strong>more</strong>.</p>'),
];

describe('CharacterPrint', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CharacterPrint, provideTranslocoTesting()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  async function render(character: Character, rules: object[] = []) {
    const fixture = TestBed.createComponent(CharacterPrint);
    fixture.componentRef.setInput('id', '7');
    fixture.componentRef.setInput('characterId', 'c1');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/universes/7').flush({ id: '7', name: 'Orth', theme: 'horror', companions: [], rules });
    http.expectOne('/api/universes/7/catalogue').flush({ elements, abilities: [], missingSources: [] });
    http.expectOne('/api/universes/7/characters/c1').flush({ id: 'c1', ...character });
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lays out the sheet in the colours of the universe, then prints it', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const page = await render({
      ...newCharacter('npc', 'Reg'),
      skills: [{ ref: 'skill:stealth', die: 8 }],
      hindrances: [{ ref: 'hindrance:greedy', severity: 'major' }],
      backstory: 'Born in the mud.',
    });

    expect(document.documentElement.dataset['theme']).toBe('horror');
    const text = page.textContent!.replace(/\s+/g, ' ');
    for (const expected of ['Orth', 'Reg', 'Stealth* (Agilité) d8', 'Compétence par défaut de l’univers', 'Unskilled Attempt d4−2', 'PNJ', 'Course d6', 'Greedy (Majeur)', 'Wants more.', 'Allure −1 — Greedy', 'Born in the mud.']) {
      expect(text).toContain(expected);
    }
    expect(page.querySelector('.skills sup')!.textContent).toBe('*');
    page.querySelector<HTMLElement>('[data-action="print"]')!.click();
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });

  it('names the player of a finished player character, without calling it so', async () => {
    // Un univers sans point à dépenser rend la fiche complète d'emblée.
    const rules = [{ name: 'Rien', description: '', effects: [{ target: 'attributePoints', amount: -5 }, { target: 'skillPoints', amount: -12 }] }];
    const page = await render({ ...newCharacter('pc', 'Riko'), player: 'Léa', ancestry: 'ancestry:folk' }, rules);

    const text = page.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Joueur : Léa');
    expect(text).toContain('Rang : Novice · Progressions : 0');
    // La ligne à remplir disparaît quand le nom est connu.
    expect(page.querySelector('.player span')!.classList).not.toContain('blank');
    expect(text).not.toContain('PJ');
  });

  it('gives no sheet to print for an unfinished player character', async () => {
    const page = await render(newCharacter('pc', 'Riko'));

    expect(page.querySelector('[data-action="print"]')).toBeNull();
    expect(page.textContent).toContain('ne peut pas être exporté');
  });
});
