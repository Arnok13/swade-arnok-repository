import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { Universe } from '@swade-repo/rules';
import { errorCodes } from '../core/error-codes';
import { UniverseApi } from './universe-api';

/** Demande le nom de la copie ; reste ouverte tant que le serveur la refuse. */
@Component({
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <h2 mat-dialog-title>{{ t('universes.duplicateTitle', { name: source.name }) }}</h2>
      <mat-dialog-content>
        @for (code of errors(); track code) {
          <p class="error" role="alert">{{ t('errors.' + code) }}</p>
        }
        <mat-form-field data-field="copy-name">
          <mat-label>{{ t('universes.copyName') }}</mat-label>
          <input matInput required [value]="name()" (input)="name.set($any($event.target).value)" (keydown.enter)="copy()" />
        </mat-form-field>
        <mat-checkbox data-field="copy-characters" [checked]="characters()" (change)="characters.set($event.checked)">
          {{ t('universes.copyCharacters') }}
        </mat-checkbox>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close>{{ t('common.cancel') }}</button>
        <button matButton="filled" type="button" data-action="copy" [disabled]="saving() || !name().trim()" (click)="copy()">
          {{ t('universes.duplicate') }}
        </button>
      </mat-dialog-actions>
    </ng-container>
  `,
  styles: `
    mat-form-field { display: block; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class DuplicateUniverse {
  protected readonly source = inject<Universe>(MAT_DIALOG_DATA);
  private readonly api = inject(UniverseApi);
  private readonly ref = inject<MatDialogRef<DuplicateUniverse, Universe>>(MatDialogRef);

  protected readonly name = signal(
    inject(TranslocoService).translate('universes.copyOf', { name: this.source.name }),
  );
  protected readonly characters = signal(false);
  protected readonly saving = signal(false);
  protected readonly errors = signal<string[]>([]);

  protected copy(): void {
    if (this.saving() || !this.name().trim()) return;
    this.saving.set(true);
    this.api.duplicate(this.source.id, this.name().trim(), this.characters()).subscribe({
      next: (universe) => this.ref.close(universe),
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.errors.set(errorCodes(error));
      },
    });
  }
}
