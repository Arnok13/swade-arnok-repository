import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';
import { ELEMENT_KINDS, type FoundryScan, type ImportedSource, type PackSource, type Source } from '@swade-repo/rules';
import type { Observable } from 'rxjs';
import { errorCodes } from '../core/error-codes';

const URL = '/api/foundry';

interface Card {
  source?: ImportedSource['source'];
  world?: string;
  version: string;
  importedAt: string;
  packs: string[];
  counts: ImportedSource['counts'];
}

@Component({
  imports: [
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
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
  /** Compendiums personnels cochés. */
  protected readonly packs = signal<ReadonlySet<PackSource>>(new Set());
  protected readonly scan = signal<FoundryScan | undefined>(undefined);
  protected readonly worlds = computed(() => {
    const worlds = new Map<string, FoundryScan['packs']>();
    for (const pack of this.scan()?.packs ?? []) worlds.set(pack.world, [...(worlds.get(pack.world) ?? []), pack]);
    return [...worlds].map(([name, packs]) => ({ name, packs }));
  });
  protected readonly imported = signal<ImportedSource[] | undefined>(undefined);
  /** Une carte par livre officiel, puis une par monde, ses compendiums additionnés. */
  protected readonly cards = computed(() => {
    const cards: Card[] = [];
    for (const { source, world, title, version, importedAt, counts } of this.imported() ?? []) {
      let card = world ? cards.find((candidate) => candidate.world === world) : undefined;
      if (!card) cards.push((card = { ...(world ? { world } : { source }), version, importedAt, packs: [], counts: {} }));
      if (world) card.packs.push(title);
      // La date la plus récente ; le format ISO se compare comme du texte.
      if (importedAt > card.importedAt) card.importedAt = importedAt;
      for (const kind of ELEMENT_KINDS) {
        if (counts[kind]) card.counts[kind] = (card.counts[kind] ?? 0) + counts[kind];
      }
    }
    return cards;
  });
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
      // Ceux déjà importés restent cochés : les réimporter les met à jour.
      const known = new Set(this.imported()?.map(({ source }) => source));
      this.packs.set(new Set(scan.packs.map(({ source }) => source).filter((source) => known.has(source))));
    });
  }

  protected import(dataPath: string): void {
    const body = { path: dataPath, sources: [...this.selected.value, ...this.packs()] };
    this.run(this.http.post<ImportedSource[]>(`${URL}/import`, body), () => this.refresh());
  }

  protected check(source: PackSource, checked: boolean): void {
    const packs = new Set(this.packs());
    if (checked) packs.add(source);
    else packs.delete(source);
    this.packs.set(packs);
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
