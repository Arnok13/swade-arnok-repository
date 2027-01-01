import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, type OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  type Catalogue,
  CATALOGUE_KINDS,
  type CatalogueElement,
  type CatalogueKind,
  cleanDescription,
  RANKS,
  type Requirement,
  type Universe,
} from '@swade-repo/rules';
import { errorCodes } from '../core/error-codes';
import { ThemeService } from '../core/themes';
import { ConfirmDelete } from './confirm-delete';
import { ElementDialog, type ElementDialogData } from './element-dialog';
import { UniverseApi } from './universe-api';

@Component({
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSlideToggleModule,
    RouterLink,
    TranslocoDirective,
  ],
  templateUrl: './catalogue-page.html',
  styleUrl: './catalogue-page.scss',
})
export class CataloguePage implements OnInit {
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly api = inject(UniverseApi);
  private readonly dialog = inject(MatDialog);
  private readonly themes = inject(ThemeService);

  protected readonly kinds = CATALOGUE_KINDS;
  protected readonly clean = cleanDescription;
  protected readonly universe = signal<Universe | undefined>(undefined);
  protected readonly catalogue = signal<Catalogue | undefined>(undefined);
  protected readonly kind = signal<CatalogueKind>('edge');
  protected readonly search = signal('');
  protected readonly errors = signal<string[]>([]);

  protected readonly shown = computed(() => {
    const search = fold(this.search());
    return (this.catalogue()?.elements ?? []).filter(
      (element) => element.kind === this.kind() && fold(element.name).includes(search),
    );
  });
  protected readonly bannedCount = computed(() => this.shown().filter((element) => element.banned).length);

  private readonly names = computed(
    () => new Map((this.catalogue()?.elements ?? []).map((element) => [element.ref, element.name])),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.themes.reset());
  }

  ngOnInit(): void {
    this.api.get(this.id()).subscribe({
      next: (universe) => {
        this.universe.set(universe);
        this.themes.apply(universe.theme);
      },
      error: (error: HttpErrorResponse) => this.fail(error),
    });
    this.load();
  }

  protected summaryText(element: CatalogueElement, t: (key: string) => string): string {
    return this.summary(element)
      .map(({ key, text }) => [key && t(key), text].filter(Boolean).join(' '))
      .join(', ');
  }

  /** Parties d'un résumé : clé de traduction, ou texte déjà lisible. */
  private summary({ kind, data }: CatalogueElement): { key?: string; text?: string }[] {
    if (kind === 'hindrance') return [{ key: `severities.${data['severity']}` }];
    if (kind === 'skill') return [{ key: `attributes.${data['attribute']}` }];
    if (kind === 'power') return [{ key: `ranks.${data['rank']}` }, { text: `${data['pp']} PP` }];
    if (kind === 'ancestry') {
      return ((data['grants'] ?? []) as { name: string }[]).map(({ name }) => ({ text: name }));
    }
    return ((data['requirements'] ?? []) as Requirement[]).map((requirement) => this.requirement(requirement));
  }

  protected sourceNames(sources: readonly string[], t: (key: string) => string): string {
    return sources.map((source) => t(`sources.${source}`)).join(', ');
  }

  protected toggle({ ref, banned }: CatalogueElement): void {
    this.errors.set([]);
    this.setBanned(ref, !banned);
    this.http.put(`/api/universes/${this.id()}/bans`, { ref, banned: !banned }).subscribe({
      error: (error: HttpErrorResponse) => {
        this.setBanned(ref, banned);
        this.fail(error);
      },
    });
  }

  protected edit(element?: CatalogueElement): void {
    const targets = (kind: CatalogueKind) =>
      (this.catalogue()?.elements ?? []).filter((candidate) => candidate.kind === kind);
    const data: ElementDialogData = {
      universeId: this.id(),
      kind: this.kind(),
      element,
      skills: targets('skill'),
      edges: targets('edge'),
    };
    this.dialog
      .open(ElementDialog, { data, width: '40rem' })
      .afterClosed()
      .subscribe((saved) => saved && this.load());
  }

  protected remove({ id, name }: CatalogueElement): void {
    this.dialog
      .open(ConfirmDelete, { data: { title: 'catalogue.deleteTitle', name } })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.http.delete(`/api/universes/${this.id()}/elements/${id}`).subscribe({
          next: () => {
            this.catalogue.update(
              (catalogue) =>
                catalogue && { ...catalogue, elements: catalogue.elements.filter((element) => element.id !== id) },
            );
            // Un élément officiel masqué par celui-ci réapparaît.
            this.load();
          },
          error: (error: HttpErrorResponse) => this.fail(error),
        });
      });
  }

  private requirement({ type, selector = '', value = 0, label }: Requirement): { key?: string; text?: string } {
    if (type === 'rank') return { key: `ranks.${RANKS[value]}` };
    if (type === 'attribute') return { key: `attributes.${selector}`, text: `d${value}+` };
    if (type === 'skill') return { text: `${this.names().get(`skill:${selector}`) ?? selector} d${value}+` };
    if (type === 'edge') return { text: this.names().get(`edge:${selector}`) ?? selector };
    return { text: label ?? '' };
  }

  private setBanned(ref: string, banned: boolean): void {
    this.catalogue.update(
      (catalogue) =>
        catalogue && {
          ...catalogue,
          elements: catalogue.elements.map((element) => (element.ref === ref ? { ...element, banned } : element)),
        },
    );
  }

  private load(): void {
    this.http.get<Catalogue>(`/api/universes/${this.id()}/catalogue`).subscribe({
      next: (catalogue) => this.catalogue.set(catalogue),
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }

  private fail(error: HttpErrorResponse): void {
    this.errors.set(errorCodes(error));
  }
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
