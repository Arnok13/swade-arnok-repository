import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, input, type OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { type CharacterSummary, RANKS, type Universe } from '@swade-repo/rules';
import { errorCodes } from '../core/error-codes';
import { ThemeService } from '../core/themes';
import { ConfirmDelete } from '../universes/confirm-delete';
import { UniverseApi } from '../universes/universe-api';
import { UniverseLogo } from '../universes/universe-logo';
import { CharacterApi } from './character-api';
import { StatusBadge } from './status-badge';

@Component({
  imports: [MatButtonModule, MatCardModule, MatIconModule, RouterLink, StatusBadge, TranslocoDirective, UniverseLogo],
  templateUrl: './character-list.html',
  styleUrl: './character-list.scss',
})
export class CharacterList implements OnInit {
  readonly id = input.required<string>();

  private readonly api = inject(CharacterApi);
  private readonly universes = inject(UniverseApi);
  private readonly dialog = inject(MatDialog);
  private readonly themes = inject(ThemeService);

  protected readonly ranks = RANKS;
  protected readonly universe = signal<Universe | undefined>(undefined);
  protected readonly characters = signal<CharacterSummary[] | undefined>(undefined);
  protected readonly errors = signal<string[]>([]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.themes.reset());
  }

  ngOnInit(): void {
    const fail = (error: HttpErrorResponse) => this.errors.set(errorCodes(error));
    this.universes.get(this.id()).subscribe({
      next: (universe) => {
        this.universe.set(universe);
        this.themes.apply(universe.theme);
        this.themes.background(universe.background);
      },
      error: fail,
    });
    this.api.list(this.id()).subscribe({ next: (characters) => this.characters.set(characters), error: fail });
  }

  protected remove({ id, name }: CharacterSummary): void {
    this.dialog
      .open(ConfirmDelete, { data: { title: 'characters.deleteTitle', name } })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.api.remove(this.id(), id).subscribe({
          next: () => this.characters.update((all) => all?.filter((character) => character.id !== id)),
          error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
        });
      });
  }
}
