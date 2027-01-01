import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import type { Theme } from '@swade-repo/rules';

/** Couleurs et polices de chaque thème : voir `src/themes.scss`. */
export const THEME_ICONS: Record<Theme, string> = {
  neutral: 'public',
  fantasy: 'castle',
  western: 'landscape',
  scifi: 'rocket_launch',
  horror: 'dark_mode',
  superpowers: 'bolt',
};

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;

  apply(theme: Theme): void {
    this.root.dataset['theme'] = theme;
  }

  /** Image de fond de l'univers affiché ; voir `app.scss`. */
  background(image?: string | null): void {
    if (image) this.root.style.setProperty('--universe-background', `url("${image}")`);
    else this.root.style.removeProperty('--universe-background');
  }

  reset(): void {
    delete this.root.dataset['theme'];
    this.background();
  }
}
