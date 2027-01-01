import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';
import type { Assessment } from '@swade-repo/rules';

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
  readonly status = input.required<Assessment['status']>();
  protected readonly icons = { compliant: 'check_circle', waived: 'gavel', 'non-compliant': 'error' };
}
