import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideTranslocoTesting } from '../testing/transloco-testing';
import { LanguageService } from './language';

describe('LanguageService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [provideTranslocoTesting()] });
  });

  it('defaults to French', () => {
    expect(TestBed.inject(LanguageService).current()).toBe('fr');
  });

  it('switches the translations and the document language, and remembers the choice', () => {
    TestBed.inject(LanguageService).use('en');

    expect(TestBed.inject(TranslocoService).getActiveLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('language')).toBe('en');
  });

  it('restores the remembered language', () => {
    localStorage.setItem('language', 'en');

    expect(TestBed.inject(LanguageService).current()).toBe('en');
  });

  it('ignores an unknown remembered language', () => {
    localStorage.setItem('language', 'xx');

    expect(TestBed.inject(LanguageService).current()).toBe('fr');
  });
});
