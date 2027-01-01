import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  imports: [MatButtonModule, MatDialogModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <h2 mat-dialog-title>{{ t(data.title) }}</h2>
      <mat-dialog-content>
        <p>{{ t('universes.deleteMessage', { name: data.name }) }}</p>
        @if (data.warning) {
          <p>{{ t(data.warning) }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close>{{ t('common.cancel') }}</button>
        <button matButton="filled" type="button" data-action="confirm" [mat-dialog-close]="true">
          {{ t('common.delete') }}
        </button>
      </mat-dialog-actions>
    </ng-container>
  `,
})
export class ConfirmDelete {
  /** `title` et `warning` sont des clés de traduction. */
  protected readonly data = inject<{ title: string; name: string; warning?: string }>(MAT_DIALOG_DATA);
}
