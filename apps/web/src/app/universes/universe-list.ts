import { Component } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  imports: [MatCardModule, MatIconModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <h2>{{ t('universes.title') }}</h2>
      <mat-card appearance="outlined">
        <mat-card-content class="empty">
          <mat-icon>public_off</mat-icon>
          <p>{{ t('universes.empty') }}</p>
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styles: `
    .empty {
      display: grid;
      justify-items: center;
      padding-block: 3rem;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class UniverseList {}
