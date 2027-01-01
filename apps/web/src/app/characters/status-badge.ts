import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';
import type { Status } from '@swade-repo/rules';

@Component({
  selector: 'app-status-badge',
  imports: [MatIconModule, TranslocoDirective],
  template: `
    <span *transloco="let t" class="badge" [attr.data-status]="status()">
      <mat-icon aria-hidden="true">{{ icons[status()] }}</mat-icon>{{ t('status.' + status()) }}
    </span>
  `,
  styles: `
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.25rem 0.75rem;
      border-radius: 1rem;
      font: var(--mat-sys-label-large);
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }

    [data-status='waived'] {
      background: var(--mat-sys-tertiary-container);
      color: var(--mat-sys-on-tertiary-container);
    }

    [data-status='incomplete'] {
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
      outline: 2px dashed var(--mat-sys-on-surface-variant);
    }

    [data-status='non-compliant'] {
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }

    mat-icon {
      width: 1.25rem;
      height: 1.25rem;
      font-size: 1.25rem;
    }
  `,
})
export class StatusBadge {
  readonly status = input.required<Status>();
  protected readonly icons = { compliant: 'check_circle', waived: 'gavel', incomplete: 'pending', 'non-compliant': 'error' };
}
