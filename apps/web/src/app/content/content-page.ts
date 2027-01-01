import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';
import { ELEMENT_KINDS, type FoundryScan, type ImportedSource, type Source } from '@swade-repo/rules';
import type { Observable } from 'rxjs';
import { errorCodes } from '../core/error-codes';

const URL = '/api/foundry';

@Component({
  imports: [
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    ReactiveFormsModule,
    TranslocoDirective,
  ],
  templateUrl: './content-page.html',
  styleUrl: './content-page.scss',
})
export class ContentPage {
  private readonly http = inject(HttpClient);

  protected readonly kinds = ELEMENT_KINDS;
  protected readonly path = new FormControl('', { nonNullable: true });
  protected readonly selected = new FormControl<Source[]>([], { nonNullable: true });
  protected readonly scan = signal<FoundryScan | undefined>(undefined);
  protected readonly imported = signal<ImportedSource[] | undefined>(undefined);
  protected readonly errors = signal<string[]>([]);
  protected readonly busy = signal(false);

  constructor() {
    this.http.get<{ path: string }>(`${URL}/default-path`).subscribe(({ path }) => {
      if (!this.path.value) this.path.setValue(path);
    });
    this.refresh();
  }

  protected analyse(): void {
    this.scan.set(undefined);
    this.run(this.http.post<FoundryScan>(`${URL}/scan`, { path: this.path.value }), (scan) => {
      this.scan.set(scan);
      this.selected.setValue(scan.modules.map(({ source }) => source));
    });
  }

  protected import(dataPath: string): void {
    const body = { path: dataPath, sources: this.selected.value };
    this.run(this.http.post<ImportedSource[]>(`${URL}/import`, body), () => this.refresh());
  }

  private refresh(): void {
    this.http.get<ImportedSource[]>(`${URL}/imported`).subscribe({
      next: (imported) => this.imported.set(imported),
      error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
    });
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.errors.set([]);
    this.busy.set(true);
    request.subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.errors.set(errorCodes(error));
      },
    });
  }
}
