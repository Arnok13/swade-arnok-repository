import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ElementRef, Component, computed, DestroyRef, inject, input, type OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatAutocompleteModule, type MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTabsModule } from '@angular/material/tabs';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  type Catalogue,
  CATALOGUE_KINDS,
  type CatalogueElement,
  type CatalogueKind,
  cleanDescription,
  SOURCES,
  isCoreSkill,
  isPackSource,
  type Universe,
} from '@swade-repo/rules';
import { errorCodes } from '../core/error-codes';
import { ThemeService } from '../core/themes';
import { ConfirmDelete } from './confirm-delete';
import { ElementDialog, type ElementDialogData } from './element-dialog';
import { categoryIcon, summaryText } from './element-summary';
import { compareFacet, type Facet, facetLabel, FACETS, facetValue } from './facets';
import { UniverseApi } from './universe-api';

type Translate = (key: string, params?: Record<string, string>) => string;

@Component({
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatAutocompleteModule,
    MatCheckboxModule,
    MatChipsModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTabsModule,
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
  protected readonly kindIcons: Record<CatalogueKind, string> = {
    ancestry: 'groups',
    hindrance: 'heart_broken',
    skill: 'school',
    edge: 'star',
    power: 'auto_fix_high',
  };
  protected readonly clean = cleanDescription;
  protected readonly universe = signal<Universe | undefined>(undefined);
  protected readonly catalogue = signal<Catalogue | undefined>(undefined);
  protected readonly kind = signal<CatalogueKind>('edge');
  protected readonly search = signal('');
  /** Vide : toutes les origines. */
  protected readonly origins = signal<CatalogueElement['source'][]>([]);
  protected readonly filters = signal<Partial<Record<Facet, string[]>>>({});
  protected readonly sort = signal<'name' | Facet>('name');
  protected readonly facets = computed(() => FACETS[this.kind()]);
  protected readonly categoryIcon = categoryIcon;
  protected readonly categorySearch = signal('');
  protected readonly kindCounts = computed(() => countBy(this.catalogue()?.elements ?? [], (element) => element.kind));
  /** Valeurs réellement présentes pour la nature affichée. */
  protected readonly facetOptions = computed(() => {
    const elements = (this.catalogue()?.elements ?? []).filter((element) => element.kind === this.kind());
    return this.facets().map((facet) => {
      const counts = countBy(elements, (element) => facetValue(element, facet));
      const values = [...counts.keys()].sort((first, second) => compareFacet(facet, first, second));
      return { facet, values: values.map((value) => ({ value, count: counts.get(value)! })) };
    });
  });
  /** Catégories encore proposées, d'après la saisie. */
  protected readonly categorySuggestions = computed(() => {
    const search = fold(this.categorySearch());
    const chosen = this.filters().category ?? [];
    return (this.facetOptions().find(({ facet }) => facet === 'category')?.values ?? []).filter(
      ({ value }) => !chosen.includes(value) && fold(value).includes(search),
    );
  });
  protected readonly filtering = computed(
    () => !!this.search() || !!this.origins().length || Object.values(this.filters()).some((values) => values.length),
  );
  /** Origines présentes dans l'univers, quelle que soit la nature affichée. */
  protected readonly availableOrigins = computed(() => {
    const present = new Set(this.catalogue()?.elements.map((element) => element.source));
    const packs = [...present].filter(isPackSource).sort();
    return [...SOURCES, ...packs, 'universe' as const].filter((source) => present.has(source));
  });
  protected readonly errors = signal<string[]>([]);

  protected readonly shown = computed(() => {
    const search = fold(this.search());
    // Une valeur disparue (dernier élément propre supprimé) ne doit pas continuer à filtrer.
    const origins = this.origins().filter((origin) => this.availableOrigins().includes(origin));
    const filters = this.facetOptions().map(({ facet, values }) => ({
      facet,
      wanted: (this.filters()[facet] ?? []).filter((wanted) => values.some(({ value }) => value === wanted)),
    }));
    const sort = this.sort();
    const found = (this.catalogue()?.elements ?? []).filter(
      (element) =>
        element.kind === this.kind() &&
        (!origins.length || origins.includes(element.source)) &&
        filters.every(({ facet, wanted }) => !wanted.length || wanted.includes(facetValue(element, facet))) &&
        fold(element.name).includes(search),
    );
    // À valeur égale, ou sans autre critère, l'ordre alphabétique.
    return found.sort(
      (first, second) =>
        (sort === 'name' ? 0 : compareFacet(sort, facetValue(first, sort), facetValue(second, sort))) ||
        first.name.localeCompare(second.name, 'fr'),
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
        this.themes.background(universe.background);
      },
      error: (error: HttpErrorResponse) => this.fail(error),
    });
    this.load();
  }

  protected summaryText(element: CatalogueElement, t: (key: string) => string): string {
    return summaryText(element, this.names(), t);
  }

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Celle qui suit l'onglet affiché ; après la dernière, on revient à la première. */
  protected readonly nextKind = computed(() => this.kinds[(this.kinds.indexOf(this.kind()) + 1) % this.kinds.length]!);

  protected toTop(): void {
    this.host.nativeElement.scrollIntoView?.({ block: 'start' });
  }

  protected goToNextKind(): void {
    this.selectKind(this.nextKind());
    this.toTop();
  }

  protected selectKind(kind: CatalogueKind): void {
    this.kind.set(kind);
    this.filters.set({});
    this.sort.set('name');
    this.categorySearch.set('');
  }

  protected reset(): void {
    this.search.set('');
    this.origins.set([]);
    this.filters.set({});
    this.categorySearch.set('');
  }

  protected addCategory({ option }: MatAutocompleteSelectedEvent, input: HTMLInputElement): void {
    this.setFilter('category', [...(this.filters().category ?? []), option.value as string]);
    this.categorySearch.set('');
    input.value = '';
  }

  protected removeCategory(category: string): void {
    this.setFilter('category', (this.filters().category ?? []).filter((value) => value !== category));
  }

  protected setFilter(facet: Facet, values: string[]): void {
    this.filters.update((filters) => ({ ...filters, [facet]: values }));
  }

  protected facetValueName(facet: Facet, value: string, t: (key: string) => string): string {
    const { key, text } = facetLabel(facet, value);
    return key ? t(key) : text!;
  }

  /** Signale qu'un élément existe sous plusieurs versions, et laquelle est écartée. */
  protected replacement({ source, versions }: CatalogueElement, t: Translate): string {
    const others = versions.filter((version) => version !== source);
    if (!others.length) return '';
    const key = source === versions.at(-1) ? 'catalogue.replaces' : 'catalogue.otherVersion';
    return t(key, { sources: others.map((other) => this.originName(other, t)).join(', ') });
  }

  protected originName(source: CatalogueElement['source'], t: Translate): string {
    if (isPackSource(source)) {
      const pack = this.catalogue()?.packs?.find((candidate) => candidate.source === source);
      // Sans import, on ne connaît que son identifiant.
      return pack ? `${pack.world} — ${pack.title}` : source;
    }
    return t(source === 'universe' ? 'catalogue.own' : `sources.${source}`);
  }

  protected chooseVersion({ ref }: CatalogueElement, source: CatalogueElement['source']): void {
    this.errors.set([]);
    this.http.put(`/api/universes/${this.id()}/versions`, { ref, source }).subscribe({
      next: () => this.load(),
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }

  protected sourceNames(sources: readonly CatalogueElement['source'][], t: Translate): string {
    return sources.map((source) => this.originName(source, t)).join(', ');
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

  protected readonly isCore = isCoreSkill;

  protected toggleCore(element: CatalogueElement): void {
    const core = !isCoreSkill(element);
    this.errors.set([]);
    this.setCore(element.ref, core);
    this.http.put(`/api/universes/${this.id()}/core-skills`, { ref: element.ref, core }).subscribe({
      error: (error: HttpErrorResponse) => {
        this.setCore(element.ref, !core);
        this.fail(error);
      },
    });
  }

  private setCore(ref: string, core: boolean): void {
    this.catalogue.update(
      (catalogue) =>
        catalogue && {
          ...catalogue,
          elements: catalogue.elements.map((element) =>
            element.ref === ref ? { ...element, data: { ...element.data, universeCore: core } } : element,
          ),
        },
    );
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
      ancestry: {
        abilities: this.catalogue()?.abilities ?? [],
        hindrances: targets('hindrance'),
        edges: targets('edge'),
        skills: targets('skill'),
        target: this.universe()?.ancestryPoints ?? 2,
      },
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

function countBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, number> {
  const counts = new Map<K, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
