import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';
import { LanguageService } from './core/language';
import { provideTranslocoTesting } from './testing/transloco-testing';

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App, provideTranslocoTesting()],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('shows the translated title and follows language changes', async () => {
    const fixture = TestBed.createComponent(App);
    const page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(page.querySelector('h1')?.textContent).toContain('Dépôt de personnages SWADE');

    TestBed.inject(LanguageService).use('en');
    await fixture.whenStable();
    expect(page.querySelector('h1')?.textContent).toContain('SWADE character repository');
  });

  it('opens on the universe list', async () => {
    const harness = await RouterTestingHarness.create('/');

    TestBed.inject(HttpTestingController).expectOne('/api/universes').flush([]);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Aucun univers pour le moment.');
  });
});
