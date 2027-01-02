import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import type { Universe } from '@swade-repo/rules';
import { errorCodes } from '../core/error-codes';
import { ConfirmDelete } from './confirm-delete';
import { DuplicateUniverse } from './duplicate-universe';
import { UniverseApi } from './universe-api';
import { UniverseLogo } from './universe-logo';

@Component({
  imports: [MatButtonModule, MatCardModule, MatChipsModule, MatIconModule, RouterLink, TranslocoDirective, UniverseLogo],
  templateUrl: './universe-list.html',
  styleUrl: './universe-list.scss',
})
export class UniverseList {
  private readonly api = inject(UniverseApi);
  private readonly dialog = inject(MatDialog);

  protected readonly universes = signal<Universe[] | undefined>(undefined);
  protected readonly errors = signal<string[]>([]);

  constructor() {
    this.api.list().subscribe({
      next: (universes) => this.universes.set(universes),
      error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
    });
  }

  protected duplicate(source: Universe): void {
    this.dialog
      .open<DuplicateUniverse, Universe, Universe>(DuplicateUniverse, { data: source, width: '28rem' })
      .afterClosed()
      .subscribe((copy) => {
        if (!copy) return;
        this.universes.update((all) => [...(all ?? []), copy].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
      });
  }

  protected remove({ id, name }: Universe): void {
    this.dialog
      .open(ConfirmDelete, { data: { title: 'universes.deleteTitle', name, warning: 'universes.deleteWarning' } })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.api.remove(id).subscribe({
          next: () => this.universes.update((all) => all?.filter((universe) => universe.id !== id)),
          error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
        });
      });
  }
}
