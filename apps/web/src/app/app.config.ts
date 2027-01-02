import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig, inject, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { type NavigationError, provideRouter, Router, withComponentInputBinding, withNavigationErrorHandler } from '@angular/router';
import { provideTransloco } from '@jsverse/transloco';
import { routes } from './app.routes';
import { LANGUAGES } from './core/language';
import { isMissingChunk } from './core/stale-app';
import { TranslocoHttpLoader } from './core/transloco-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // On recharge la page à l'adresse demandée. Jamais au premier affichage, pour ne pas boucler.
      withNavigationErrorHandler(({ error, url }: NavigationError) => {
        if (inject(Router).navigated && isMissingChunk(error)) location.assign(url);
      }),
    ),
    provideHttpClient(),
    provideTransloco({
      config: {
        availableLangs: [...LANGUAGES],
        defaultLang: 'fr',
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: TranslocoHttpLoader,
    }),
  ],
};
