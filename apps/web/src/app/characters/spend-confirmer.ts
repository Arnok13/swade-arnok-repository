import { Component, inject, Injectable } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

@Component({
  imports: [MatButtonModule, MatDialogModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <h2 mat-dialog-title>{{ t('spend.title') }}</h2>
      <mat-dialog-content>{{ message }}</mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" [mat-dialog-close]="false">{{ t('common.cancel') }}</button>
        <button matButton="filled" type="button" data-action="confirm" [mat-dialog-close]="true">
          {{ t('spend.accept') }}
        </button>
      </mat-dialog-actions>
    </ng-container>
  `,
})
class SpendDialog {
  protected readonly message = inject<string>(MAT_DIALOG_DATA);
}

/** Demande l'accord avant de dépenser des points de Handicaps. */
@Injectable({ providedIn: 'root' })
export class SpendConfirmer {
  private readonly dialog = inject(MatDialog);

  async confirm(message: string): Promise<boolean> {
    return !!(await firstValueFrom(this.dialog.open(SpendDialog, { data: message }).afterClosed()));
  }
}
