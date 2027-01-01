import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { Theme } from '@swade-repo/rules';
import { THEME_ICONS } from '../core/themes';

/** Logo de l'univers, sinon l'icône de son thème. */
@Component({
  selector: 'app-universe-logo',
  imports: [MatIconModule],
  template: `
    @if (logo()) {
      <img [src]="logo()" alt="" />
    } @else {
      <mat-icon>{{ icons[theme()] }}</mat-icon>
    }
  `,
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 3rem;
      height: 3rem;
      color: var(--mat-sys-primary);
    }

    img {
      max-width: 100%;
      max-height: 100%;
      border-radius: 0.5rem;
    }

    mat-icon {
      width: 2.5rem;
      height: 2.5rem;
      font-size: 2.5rem;
    }
  `,
})
export class UniverseLogo {
  readonly theme = input.required<Theme>();
  readonly logo = input<string | null>();
  protected readonly icons = THEME_ICONS;
}
