import { Location, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, Injector, inject, input, type OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { type MatStepper, MatStepperModule } from '@angular/material/stepper';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  type Anomaly,
  anomalyId,
  ATTRIBUTES,
  type Attribute,
  type CatalogueElement,
  type CatalogueKind,
  changeAncestry,
  type Character,
  type CharacterKind,
  checkRequirements,
  cleanDescription,
  creationBudget,
  type CreationContext,
  DICE,
  newCharacter,
  parseCharacter,
  RANKS,
  displayStatus,
  STORY_MAX_LENGTH,
  rankOfAdvances,
  describeProgression,
  isDetailed,
  type Progression,
  PROGRESSION_TYPES,
  type ProgressionType,
  type Holdings,
  isBackgroundEdge,
  progressionsOf,
  rebase,
  type StoredElement,
  type Universe,
  validateCharacter,
  elementRef,
  type InPlayEffect,
  STATS,
} from '@swade-repo/rules';
import { Clipboard, FileDownload } from './file-download';
import { dieName, progressionWords, runningName, signed, UNSKILLED } from './format';
import { forkJoin, of } from 'rxjs';
import { errorCodes } from '../core/error-codes';
import { ThemeService } from '../core/themes';
import { categoryIcon, summaryText } from '../universes/element-summary';
import { UniverseApi } from '../universes/universe-api';
import { UniverseLogo } from '../universes/universe-logo';
import { anomalyText } from './anomaly-text';
import { CharacterApi } from './character-api';
import { PortraitPicker } from './portrait-picker';
import { SpendConfirmer } from './spend-confirmer';
import { StatusBadge } from './status-badge';

type Severity = 'minor' | 'major';
type Step = 'identity' | 'hindrances' | 'attributes' | 'skills' | 'edges' | 'powers' | 'abilities';
const STEPS = ['identity', 'hindrances', 'attributes', 'skills', 'edges', 'powers', 'abilities', 'progressions', 'story'] as const;
type StepName = (typeof STEPS)[number];
/** Atouts que l'on peut prendre plusieurs fois. */
const REPEATABLE = ['new-powers', 'power-points'];


/** Capacités que l'on peut attribuer : ascendance et capacités spéciales, dont les monstrueuses. */
const GRANTABLE = /positive|negative|special abilit|ancestral/i;
const abilityId = (ability: StoredElement) => (ability.foundryId ?? ability.id)!;

const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const categoryOf = (element: CatalogueElement) => String(element.data['category'] ?? '');

@Component({
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatStepperModule,
    PortraitPicker,
    NgTemplateOutlet,
    RouterLink,
    StatusBadge,
    TranslocoDirective,
    UniverseLogo,
  ],
  templateUrl: './character-editor.html',
  styleUrl: './character-editor.scss',
})
export class CharacterEditor implements OnInit {
  readonly id = input.required<string>();
  /** Absent à la création. */
  readonly characterId = input<string>();
  /** Nature d'un nouveau personnage. */
  readonly kind = input<string>();

  private readonly api = inject(CharacterApi);
  private readonly universes = inject(UniverseApi);
  private readonly themes = inject(ThemeService);
  private readonly location = inject(Location);
  private readonly transloco = inject(TranslocoService);
  private readonly http = inject(HttpClient);
  private readonly download = inject(FileDownload);
  private readonly clipboard = inject(Clipboard);
  private readonly spending = inject(SpendConfirmer);

  protected readonly attributeNames = ATTRIBUTES;
  protected readonly spendings = ['attributes', 'edges', 'skills', 'funds'] as const;
  protected readonly sheetLines = ['skills', 'hindrances', 'edges', 'powers', 'abilities'] as const;
  protected readonly ranks = RANKS;
  protected readonly displayStatus = displayStatus;
  /** Dans l'ordre des `mat-step` du gabarit. */
  protected readonly stepNames = computed(() => STEPS.filter((step) => step !== 'progressions' || this.isPlayer()));
  protected readonly progressionTypes = PROGRESSION_TYPES;
  protected readonly storyFields = ['appearance', 'backstory'] as const;
  protected readonly storyMaxLength = STORY_MAX_LENGTH;
  protected readonly dieName = dieName;
  protected readonly runningName = runningName;
  /** Relu par les calculs qui traduisent, pour suivre un changement de langue. */
  private readonly lang = toSignal(this.transloco.langChanges$);
  protected readonly abilityId = abilityId;
  protected readonly clean = cleanDescription;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly universe = signal<Universe | undefined>(undefined);
  private readonly context = signal<CreationContext | undefined>(undefined);
  protected readonly character = signal<Character | undefined>(undefined);
  protected readonly errors = signal<string[]>([]);
  protected readonly dirty = signal(false);
  protected readonly saving = signal(false);
  private savedId?: string;
  /** Identifiant sous lequel la fiche est enregistrée : seul ce qui l'est s'exporte. */
  protected readonly storedId = signal<string | undefined>(undefined);
  protected readonly canExport = computed(
    () => !!this.storedId() && !this.dirty() && !!this.result()?.exportable && !!this.character()?.name.trim(),
  );

  protected readonly result = computed(() => {
    const character = this.character();
    const context = this.context();
    return character && context ? validateCharacter(character, context) : undefined;
  });
  /** Maximums, relevés de ce que les points de Handicaps paient réellement. */
  protected readonly budgets = computed(() => {
    const points = this.result()?.points;
    if (!points) return undefined;
    const covered = points.hindrances.spent <= points.hindrances.gained;
    const { uses } = points.hindrances;
    const line = (spent: number, budget: number, extra: number) => ({
      spent,
      max: budget + (covered ? extra : 0),
      extra: covered ? extra : 0,
      over: !covered && extra > 0,
    });
    return {
      attributes: line(points.attributes.spent, points.attributes.budget, uses.attributes / 2),
      skills: line(points.skills.spent, points.skills.budget, uses.skills),
      edges: line(points.edges.chosen, points.edges.free, uses.edges / 2),
    };
  });
  protected readonly maxHindrancePoints = computed(() => this.context()?.budget.maxHindrancePoints ?? 0);
  protected readonly budgetNames = ['attributes', 'skills', 'edges'] as const;
  protected readonly isPlayer = computed(() => this.character()?.kind === 'pc');
  private readonly elements = computed(
    () => new Map((this.context()?.catalogue ?? []).map((element) => [element.ref, element])),
  );
  protected readonly names = computed(
    () => new Map((this.context()?.catalogue ?? []).map((element) => [element.ref, element.name])),
  );

  protected readonly search = signal<Partial<Record<Step | 'progressions', string>>>({});
  /** `undefined` : les PJ ne voient d'abord que ce qu'ils peuvent prendre. */
  private readonly eligible = signal<boolean | undefined>(undefined);
  protected readonly eligibleOnly = computed(() => this.eligible() ?? this.isPlayer());
  protected readonly opened = signal<string | undefined>(undefined);

  protected readonly ancestries = computed(() => this.pickable('ancestry', 'identity', [this.character()?.ancestry ?? '']));
  /** Tout ce qu'apporte l'ascendance, qu'il y ait un effet à la création ou non. */
  protected readonly ancestryAbilities = computed(() => {
    const element = this.elements().get(this.character()?.ancestry ?? '');
    return ((element?.data['grants'] ?? []) as { name: string }[]).map(({ name }) => name);
  });
  protected readonly startingDice = computed(() => {
    const result = this.result();
    if (!result) return [];
    return [
      ...ATTRIBUTES.filter((attribute) => result.traits.attributes[attribute]).map((attribute) => ({
        key: `attributes.${attribute}`,
        name: '',
        die: dieName(result.starts.attributes[attribute]),
      })),
      ...Object.keys(result.traits.skills).flatMap((ref) =>
        result.starts.skills[ref] ? [{ key: '', name: this.nameOf(ref), die: dieName(result.starts.skills[ref]) }] : [],
      ),
    ];
  });
  protected readonly hindrances = computed(() =>
    this.pickable('hindrance', 'hindrances', this.character()?.hindrances.map(({ ref }) => ref) ?? []).filter(
      (element) => !this.result()?.traits.hindrances.includes(element.ref) || this.severityOf(element.ref),
    ),
  );
  protected readonly skills = computed(() =>
    this.pickable('skill', 'skills', this.character()?.skills.map(({ ref }) => ref) ?? []).sort(
      (first, second) =>
        ATTRIBUTES.indexOf(first.data['attribute'] as Attribute) - ATTRIBUTES.indexOf(second.data['attribute'] as Attribute),
    ),
  );
  protected readonly categoryIcon = categoryIcon;
  protected readonly edgeCategories = signal<string[]>([]);
  protected readonly advanceCategories = signal<string[]>([]);
  /** La progression dont le tableau des Atouts est ouvert. */
  protected readonly pickingFor = signal<number | undefined>(undefined);
  protected categoryNames(categories: readonly string[], t: (key: string) => string): string {
    return categories
      .map((category) => category || t('catalogue.noCategory'))
      .join(', ');
  }
  /** Catégories des Atouts de l'univers, avec leur nombre. */
  protected readonly categoryOptions = computed(() => {
    const counts = new Map<string, number>();
    for (const element of this.context()?.catalogue ?? []) {
      if (element.kind !== 'edge' || element.banned) continue;
      counts.set(categoryOf(element), (counts.get(categoryOf(element)) ?? 0) + 1);
    }
    return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value));
  });
  protected readonly edges = computed(() => {
    const chosen = this.character()?.edges ?? [];
    const granted = this.result()?.traits.edges ?? [];
    const found = this.pickable('edge', 'edges', chosen).filter(
      (element) =>
        chosen.includes(element.ref) ||
        ((!this.eligibleOnly() || this.meets(element)) &&
          (!this.edgeCategories().length || this.edgeCategories().includes(categoryOf(element)))),
    );
    // Les Atouts choisis restent en tête ; ceux de l'ascendance ne se choisissent pas.
    return found
      .filter((element) => !granted.includes(element.ref))
      .sort((first, second) => Number(chosen.includes(second.ref)) - Number(chosen.includes(first.ref)));
  });
  protected readonly powers = computed(() => {
    const result = this.result();
    if (!result) return [];
    const held = result.powers.all;
    const { available } = result.powers;
    const rank = result.rank;
    return this.pickable('power', 'powers', held)
      .filter(
        (element) =>
          held.includes(element.ref) ||
          ((!available || element.source === 'universe' || available.includes(element.ref)) &&
            (!this.eligibleOnly() || RANKS.indexOf(element.data['rank'] as (typeof RANKS)[number]) <= rank)),
      )
      .sort((first, second) => Number(held.includes(second.ref)) - Number(held.includes(first.ref)));
  });
  protected readonly hasArcane = computed(() => {
    const result = this.result();
    return !!result && result.holdings.edges.some((ref) => this.elements().get(ref)?.data['isArcaneBackground']);
  });

  /** Capacités de l'ascendance, avec leur description quand elle est connue. */
  protected readonly ancestryDetails = computed(() => {
    const element = this.elements().get(this.character()?.ancestry ?? '');
    const context = this.context();
    if (!element || !context) return [];
    const known = [...context.abilities, ...context.catalogue];
    return ((element.data['grants'] ?? []) as { name: string; uuid?: string }[]).map(({ name, uuid }, index) => {
      const found = uuid ? known.find((item) => item.foundryId === uuid.split('.').at(-1)) : undefined;
      return { ref: `grant-${index}`, name, description: found?.description ?? '', source: found?.source ?? element.source };
    });
  });
  protected readonly abilities = computed(() => {
    const chosen = this.character()?.abilities ?? [];
    const search = fold(this.search().abilities ?? '');
    const all = this.context()?.abilities ?? [];
    // Une seule version par nom, celle déjà prise de préférence.
    const byName = new Map<string, StoredElement>();
    for (const ability of all) {
      if (!GRANTABLE.test(String(ability.data['category'] ?? ''))) continue;
      const known = byName.get(ability.name);
      if (!known || !chosen.includes(abilityId(known))) byName.set(ability.name, ability);
    }
    // Sans dérogation, un PJ ne voit que ce qu'il a déjà, pour pouvoir le retirer.
    const offered = !this.isPlayer() || this.abilitiesWaived();
    return [...byName.values()]
      .filter((ability) => (offered || chosen.includes(abilityId(ability))) && fold(ability.name).includes(search))
      .sort(
        (first, second) =>
          Number(chosen.includes(abilityId(second))) - Number(chosen.includes(abilityId(first))) ||
          first.name.localeCompare(second.name, 'fr'),
      );
  });
  /** « (−2) », « (selon circonstances) » : ce qui pèse sur une valeur de la fiche récapitulative. */
  protected mark(trait: InPlayEffect['trait'], key?: string): string {
    const { total, conditional } = this.bearing(trait, key);
    // Les statistiques affichées comprennent déjà les effets permanents.
    const fixed = (STATS as readonly string[]).includes(trait) ? 0 : total;
    const parts = [
      fixed && signed(fixed),
      conditional.length && this.transloco.translate('effects.conditional'),
    ].filter(Boolean);
    return parts.length ? `(${parts.join(', ')})` : '';
  }

  /** La même chose sur la ligne d'un attribut ou d'une compétence, avec la cause. */
  protected rowMark(trait: 'attribute' | 'skill', key: string): string {
    const { total, fixed, conditional } = this.bearing(trait, key);
    const sources = (effects: InPlayEffect[]) => [...new Set(effects.map(({ source }) => source))].join(', ');
    return [
      total && `${signed(total)} (${sources(fixed)})`,
      conditional.length && `${this.transloco.translate('effects.conditional')} (${sources(conditional)})`,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** Les effets d'une valeur ; `key` est un attribut ou une référence de compétence. */
  private bearing(trait: InPlayEffect['trait'], key?: string) {
    const effects = (this.result()?.effects ?? []).filter(
      (effect) =>
        effect.trait === trait &&
        (trait === 'skill' ? elementRef('skill', effect.key!) === key : effect.key === key),
    );
    const fixed = effects.filter((effect) => !effect.conditional);
    return {
      fixed,
      conditional: effects.filter((effect) => effect.conditional),
      total: fixed.reduce((sum, { value }) => sum + value, 0),
    };
  }

  /** Tout ce qui pèse sur le personnage, une ligne par effet. */
  protected readonly effectLines = computed(() =>
    (this.result()?.effects ?? []).map((effect) => ({ ...effect, amount: signed(effect.value) })),
  );

  protected traitLabel({ trait, key }: InPlayEffect): string {
    if (trait === 'skill') return this.nameOf(elementRef('skill', key!));
    if (trait === 'attribute') return this.transloco.translate(`attributes.${key}`);
    const group = (STATS as readonly string[]).includes(trait) ? 'stats' : 'effects.traits';
    return this.transloco.translate(`${group}.${trait}`);
  }

  /** Récapitulatif de la fiche. */
  protected readonly sheet = computed(() => {
    const character = this.character();
    const result = this.result();
    if (!character || !result) return undefined;
    this.lang();
    const names = (refs: string[]) => refs.map((ref) => this.nameOf(ref)).join(', ');
    const dice = result.effective.skills;
    const words = this.words();
    const all = this.context()?.abilities ?? [];
    return {
      skills: Object.entries(dice)
        .map(([ref, die]) => [`${this.nameOf(ref)} ${dieName(die)}`, this.mark('skill', ref)].filter(Boolean).join(' '))
        .sort((first, second) => first.localeCompare(second, 'fr'))
        .concat(`${UNSKILLED.name} ${UNSKILLED.die}`)
        .join(', '),
      attributes: result.effective.attributes,
      progressions: result.progressions.map((progression) => describeProgression(progression, words) || this.transloco.translate('progressions.pending')),
      hindrances: names([...result.traits.hindrances, ...result.effective.hindrances.map(({ ref }) => ref)]),
      edges: names([...result.traits.edges, ...result.effective.edges]),
      powers: names(result.powers.all),
      abilities: [
        ...this.ancestryAbilities(),
        ...character.abilities.map((id) => all.find((ability) => abilityId(ability) === id)?.name ?? id),
      ].join(', '),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.themes.reset());
  }

  ngOnInit(): void {
    const universeId = this.id();
    const characterId = (this.savedId = this.characterId());
    this.storedId.set(characterId);
    forkJoin({
      universe: this.universes.get(universeId),
      catalogue: this.api.catalogue(universeId),
      saved: characterId ? this.api.get(universeId, characterId) : of(undefined),
    }).subscribe({
      next: ({ universe, catalogue, saved }) => {
        this.universe.set(universe);
        this.themes.apply(universe.theme);
        this.themes.background(universe.background);
        this.context.set({
          budget: creationBudget(universe.rules),
          backgroundEdgesLater: universe.backgroundEdgesLater,
          catalogue: catalogue.elements,
          abilities: catalogue.abilities,
        });
        const kind: CharacterKind = this.kind() === 'npc' ? 'npc' : 'pc';
        this.character.set(saved ? parseCharacter(saved).character : newCharacter(kind, ''));
      },
      error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
    });
  }

  /** Demande confirmation avant de perdre des saisies. */
  canLeave(): boolean {
    return !this.dirty() || window.confirm(this.transloco.translate('editor.leave'));
  }

  protected save(stepper: MatStepper): void {
    const { character, anomalies } = parseCharacter(this.character());
    this.errors.set(anomalies.map(({ code }) => code));
    if (!character) {
      if (anomalies.some(({ code }) => code.startsWith('character.name'))) this.goToName(stepper);
      return;
    }

    this.saving.set(true);
    this.api.save(this.id(), character, this.savedId).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.dirty.set(false);
        if (!this.savedId) {
          this.savedId = saved.id;
          this.storedId.set(saved.id);
          this.location.replaceState(`/universes/${this.id()}/characters/${saved.id}`);
        }
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.errors.set(errorCodes(error));
      },
    });
  }

  /** Message annoncé après un export : copié, ou remis en fichier. */
  protected readonly exportStatus = signal<string | undefined>(undefined);

  protected copyStatBloc(): void {
    this.errors.set([]);
    this.exportStatus.set(undefined);
    this.http.get<{ html: string; text: string }>(`/api/universes/${this.id()}/characters/${this.storedId()}/stat-bloc`).subscribe({
      next: async ({ html, text }) => {
        try {
          await this.clipboard.richText(html, text);
          this.exportStatus.set('export.statBlocCopied');
        } catch {
          const name = fold(this.character()!.name).replace(/[^a-z0-9]+/g, '-');
          this.download.file(`${name}.html`, `<!doctype html><meta charset="utf-8">${html}`, 'text/html');
          this.exportStatus.set('export.statBlocDownloaded');
        }
      },
      error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
    });
  }

  protected exportFoundry(): void {
    this.errors.set([]);
    this.http.get(`/api/universes/${this.id()}/characters/${this.storedId()}/foundry`).subscribe({
      next: (actor) => this.download.json(`${fold(this.character()!.name).replace(/[^a-z0-9]+/g, '-')}.json`, actor),
      error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
    });
  }

  protected change(changes: Partial<Character>): void {
    this.character.update((character) => character && { ...character, ...changes });
    this.dirty.set(true);
  }

  /** Étape voisine dans le sens donné, en sautant celles où un PJ n'a rien à faire. */
  protected reachable(from: number, direction: 1 | -1): number {
    let index = from + direction;
    // La première et la dernière étape ne sont jamais vides : la boucle s'arrête avant de sortir.
    while (index > 0 && index < this.stepNames().length - 1 && this.isEmptyStep(this.stepNames()[index]!)) index += direction;
    return index;
  }

  /** Rien à choisir ni à revoir ; l'étape reste accessible par son titre. */
  private isEmptyStep(step: StepName): boolean {
    const character = this.character()!;
    const result = this.result()!;
    if (!this.isPlayer()) return false;
    if (step === 'edges') {
      // Un emplacement libre, ou deux points de Handicaps, permettent encore d'en prendre un.
      const { gained, spent } = result.points.hindrances;
      return !character.edges.length && result.points.edges.free <= 0 && gained - spent < 2;
    }
    if (step === 'powers') return !result.powers.all.length && !this.hasArcane();
    if (step === 'progressions') return !progressionsOf(character).length;
    return step === 'abilities' && !character.abilities.length && !this.abilitiesWaived();
  }

  /** « done » : complète ; « none » : rien à choisir ; sinon il reste à faire. */
  protected stepState(step: StepName): 'done' | 'none' | undefined {
    const character = this.character()!;
    const result = this.result()!;
    const done = (complete: boolean) => (complete ? ('done' as const) : undefined);
    if (step === 'identity') return done(!!character.name.trim() && !!character.ancestry);
    if (step === 'progressions') {
      const taken = progressionsOf(character);
      return taken.length ? done(taken.every(isDetailed)) : 'none';
    }
    if (step === 'story') return done(!!character.appearance.trim() && !!character.backstory.trim());
    // Un PNJ n'a pas de points à dépenser : une étape est remplie dès qu'on y a choisi quelque chose.
    if (!this.isPlayer()) {
      if (step === 'attributes') return done(Object.values(character.attributes).some((die) => die > 4));
      return done((step === 'powers' ? result.powers.all : character[step]).length > 0);
    }
    if (this.isEmptyStep(step)) return 'none';
    const { hindrances, edges } = result.points;
    if (step === 'hindrances') return done(hindrances.gained >= this.maxHindrancePoints());
    if (step === 'attributes' || step === 'skills') {
      const line = this.budgets()![step];
      return done(line.spent === line.max);
    }
    if (step === 'edges') return done(edges.chosen === this.budgets()!.edges.max && hindrances.gained - hindrances.spent < 2);
    if (step === 'powers') return done(!result.anomalies.some(({ code }) => code.startsWith('power.count')));
    return done(character.abilities.length > 0);
  }

  /** Étape ouverte repliée : on voit la liste des étapes et la feuille. */
  protected readonly folded = signal(false);
  private justSelected = false;

  protected onStepChange(): void {
    this.stepChanged = true;
    this.folded.set(false);
    // Le clic qui a changé d'étape remonte encore jusqu'à la liste : il ne doit pas la replier.
    this.justSelected = true;
    queueMicrotask(() => (this.justSelected = false));
  }

  /** Un clic sur le titre de l'étape déjà ouverte la replie ou la déplie. */
  protected onStepperClick(event: Event, selected: number): void {
    const header = (event.target as Element).closest('.mat-step-header');
    if (!header || this.justSelected) return;
    const headers = [...this.host.nativeElement.querySelectorAll('.mat-step-header')];
    if (headers.indexOf(header) === selected) this.folded.set(!this.folded());
  }

  private goToName(stepper: MatStepper): void {
    stepper.selectedIndex = 0;
    this.folded.set(false);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLInputElement>('[data-field="name"] input')?.focus(), {
      injector: this.injector,
    });
  }

  protected stepChanged = false;

  /** Cale le haut de l'étape ouverte sous la barre fixe, une fois la précédente repliée. */
  protected showStep(index: number): void {
    // L’animation se termine aussi au premier affichage : on ne défile qu’après un changement d’étape.
    if (!this.stepChanged) return;
    this.stepChanged = false;
    const page = this.host.nativeElement;
    const header = page.querySelectorAll<HTMLElement>('.mat-step-header')[index];
    if (!header) return;
    const bar = page.querySelector<HTMLElement>('.sheet-header')?.offsetHeight ?? 0;
    header.style.scrollMarginTop = `${bar + 8}px`;
    // Sans défilement animé : rien à désactiver pour qui réduit les animations.
    header.scrollIntoView?.({ block: 'start' });
  }

  protected setStory(field: 'appearance' | 'backstory', value: string): void {
    this.change({ [field]: value });
  }

  protected setSearch(step: Step | 'progressions', value: string): void {
    this.search.update((search) => ({ ...search, [step]: value }));
  }

  protected setEligibleOnly(value: boolean): void {
    this.eligible.set(value);
  }

  protected toggleDescription(ref: string): void {
    this.opened.update((opened) => (opened === ref ? undefined : ref));
  }

  protected summary(element: CatalogueElement, t: (key: string) => string): string {
    return summaryText(element, this.names(), t);
  }

  protected text(anomaly: Anomaly, t: (key: string, params?: Record<string, unknown>) => string): string {
    return anomalyText(anomaly, this.names(), t);
  }

  /** Nom d'un élément, même disparu du catalogue. */
  protected nameOf(ref: string): string {
    return this.names().get(ref) ?? ref;
  }

  protected pickAncestry(ref: string): void {
    this.character.set(changeAncestry(this.character()!, ref, this.context()!));
    this.dirty.set(true);
  }

  protected pickHeritage(heritage: 'edge' | 'agility'): void {
    const character = this.character()!;
    this.character.set(rebase(character, { ...character, heritage }, this.context()!));
    this.dirty.set(true);
  }

  protected severityOf(ref: string): Severity | undefined {
    return this.character()!.hindrances.find((hindrance) => hindrance.ref === ref)?.severity;
  }

  /** Un chevron pour Mineur, deux pour Majeur : lisible même sans la couleur. */
  protected readonly severityIcons: Record<Severity, string> = {
    minor: 'keyboard_arrow_up',
    major: 'keyboard_double_arrow_up',
  };

  protected severities(element: CatalogueElement): Severity[] {
    const severity = element.data['severity'];
    return severity === 'either' ? ['minor', 'major'] : [severity as Severity];
  }

  protected setHindrance(ref: string, severity?: Severity): void {
    const others = this.character()!.hindrances.filter((hindrance) => hindrance.ref !== ref);
    this.change({ hindrances: severity ? [...others, { ref, severity }] : others });
  }

  protected canStepAttribute(attribute: Attribute, delta: number): boolean {
    const start = this.isPlayer() ? DICE.indexOf(this.result()!.starts.attributes[attribute] as (typeof DICE)[number]) : 0;
    const max = this.isPlayer() ? DICE.indexOf(12) + start : DICE.length - 1;
    const next = DICE.indexOf(this.character()!.attributes[attribute] as (typeof DICE)[number]) + delta;
    return next >= Math.min(start, max) && next <= max;
  }

  protected stepAttribute(attribute: Attribute, delta: number): void {
    const { attributes } = this.character()!;
    const index = DICE.indexOf(attributes[attribute] as (typeof DICE)[number]) + delta;
    const what = `${this.transloco.translate(`attributes.${attribute}`)} ${dieName(DICE[index]!)}`;
    void this.spend({ attributes: { ...attributes, [attribute]: DICE[index]! } }, what);
  }

  protected skillDie(ref: string): number | undefined {
    return this.character()!.skills.find((skill) => skill.ref === ref)?.die ?? this.result()!.starts.skills[ref];
  }

  /** Position du dé d'une compétence ; -1 : non entraînée. */
  private skillStep(ref: string): number {
    return DICE.indexOf(this.skillDie(ref) as (typeof DICE)[number]);
  }

  private skillStart(ref: string): number {
    return DICE.indexOf(this.result()!.starts.skills[ref] as (typeof DICE)[number]);
  }

  protected canStepSkill(ref: string, delta: number): boolean {
    const next = this.skillStep(ref) + delta;
    const bonus = Math.max(0, this.result()!.traits.skills[ref] ? this.skillStart(ref) : 0);
    const max = this.isPlayer() ? DICE.indexOf(12) + bonus : DICE.length - 1;
    return next >= this.skillStart(ref) && next <= max;
  }

  protected stepSkill(ref: string, delta: number): void {
    const next = this.skillStep(ref) + delta;
    const { skills } = this.character()!;
    const bought = next > this.skillStart(ref) ? { ref, die: DICE[next]! } : undefined;
    const known = skills.some((skill) => skill.ref === ref);
    const changes = {
      skills: known
        ? skills.flatMap((skill) => (skill.ref === ref ? (bought ?? []) : skill))
        : [...skills, ...(bought ? [bought] : [])],
    };
    void this.spend(changes, `${this.nameOf(ref)} ${bought ? dieName(bought.die) : ''}`.trim());
  }

  /** `holdings` : ce que le personnage possède à ce moment ; par défaut, à la création. */
  protected meets(edge: CatalogueElement, holdings: Holdings = this.result()!.creationHoldings): boolean {
    return checkRequirements(edge, holdings, this.elements(), this.isPlayer()).every(({ severity }) => severity !== 'error');
  }

  /** Prérequis en texte libre : l'Atout reste proposé, signalé à vérifier. */
  protected toCheck(edge: CatalogueElement, holdings: Holdings = this.result()!.creationHoldings): boolean {
    const found = checkRequirements(edge, holdings, this.elements(), this.isPlayer());
    return found.some(({ code }) => code === 'requirement.manual') && found.every(({ severity }) => severity !== 'error');
  }

  protected toggle(list: 'edges' | 'powers', ref: string): void {
    const current = this.character()![list];
    const next = current.includes(ref) ? current.filter((other) => other !== ref) : [...current, ref];
    void this.spend({ [list]: next }, this.nameOf(ref));
  }

  private words() {
    return progressionWords((key, params) => this.transloco.translate(key, params), (ref) => this.nameOf(ref));
  }

  /** Une ligne par progression, avec les choix possibles au moment où elle est prise. */
  protected readonly progressionRows = computed(() => {
    const character = this.character();
    const context = this.context();
    const result = this.result();
    if (!character || !context || !result) return [];
    this.lang();
    const words = this.words();
    const steps = progressionsOf(character);

    return steps.map((progression, index) => {
      const before = validateCharacter({ ...character, progressions: steps.slice(0, index), advances: index }, context);
      return {
        number: index + 1,
        rank: RANKS[rankOfAdvances(index + 1)]!,
        ...progression,
        last: index === steps.length - 1,
        choices: this.progressionChoices(progression, before),
        holdings: { ...before.holdings, rank: rankOfAdvances(index + 1) },
        edge: progression.type === 'edge' ? this.elements().get(progression.targets[0] ?? '') : undefined,
        edgeOptions:
          this.pickingFor() === index && progression.type === 'edge'
            ? this.advanceEdges(progression, { ...before.holdings, rank: rankOfAdvances(index + 1) })
            : [],
        done: describeProgression(result.progressions[index]!, words),
      };
    });
  });

  /** Les listes à remplir selon la nature de la progression ; une cible déjà choisie reste proposée. */
  private progressionChoices({ type, targets }: Progression, before: ReturnType<typeof validateCharacter>) {
    const { attributes, skills, hindrances } = before.effective;
    const catalogue = this.context()!.catalogue.filter((element) => !element.banned || targets.includes(element.ref));
    const option = (value: string, label: string) => ({ value, label });
    const sorted = (options: { value: string; label: string }[]) => options.sort((first, second) => first.label.localeCompare(second.label, 'fr'));
    const skillOptions = (fits: (die: number | undefined, linked: number) => boolean, other?: string) =>
      sorted(
        catalogue
          .filter((element) => element.kind === 'skill' && element.ref !== other)
          .filter((element) => {
            const linked = attributes[element.data['attribute'] as Attribute] ?? 4;
            return targets.includes(element.ref) || fits(skills[element.ref], linked);
          })
          .map((element) => option(element.ref, skills[element.ref] ? `${element.name} (${dieName(skills[element.ref]!)})` : element.name)),
      );
    const raisable = (die: number | undefined, linked: number) => die !== undefined && die >= linked && die < 12;
    const below = (die: number | undefined, linked: number) => die === undefined || die < linked;

    if (type === 'skill') return [skillOptions(raisable)];
    if (type === 'skills') return [skillOptions(below, targets[1]), skillOptions(below, targets[0])];
    if (type === 'attribute') {
      return [ATTRIBUTES.map((key) => option(key, `${this.transloco.translate(`attributes.${key}`)} (${dieName(attributes[key])})`))];
    }
    if (type === 'hindrance') {
      return [hindrances.map(({ ref, severity }) => option(ref, `${this.nameOf(ref)} (${this.transloco.translate(`severities.${severity}`)})`))];
    }
    return [];
  }

  protected creationOnly(edge: CatalogueElement): boolean {
    return !this.context()!.backgroundEdgesLater && isBackgroundEdge(edge);
  }

  /** Les Atouts qu'une progression peut prendre ; celui déjà pris reste proposé, en tête. */
  private advanceEdges({ targets }: Progression, holdings: Holdings): CatalogueElement[] {
    const held = new Set(holdings.edges);
    const categories = this.advanceCategories();
    const fits = (element: CatalogueElement) =>
      (!held.has(element.ref) || REPEATABLE.includes(element.key)) &&
      (!categories.length || categories.includes(categoryOf(element))) &&
      (!this.eligibleOnly() || (!this.creationOnly(element) && this.meets(element, holdings)));
    return this.pickable('edge', 'progressions', targets)
      .filter((element) => targets.includes(element.ref) || fits(element))
      .sort((first, second) => Number(targets.includes(second.ref)) - Number(targets.includes(first.ref)) || first.name.localeCompare(second.name, 'fr'));
  }

  protected chooseAdvanceEdge(index: number, ref: string): void {
    this.setProgressionTarget(index, 0, ref);
    this.pickingFor.set(undefined);
  }

  private setProgressions(progressions: Progression[]): void {
    const advances = progressions.length;
    this.change({ progressions, advances, rank: rankOfAdvances(advances) });
  }

  protected addProgression(): void {
    this.setProgressions([...progressionsOf(this.character()!), { type: 'pending', targets: [] }]);
  }

  /** Depuis la feuille : ajoute une progression et ouvre son étape. */
  protected advance(stepper: MatStepper): void {
    this.addProgression();
    this.folded.set(false);
    afterNextRender(() => (stepper.selectedIndex = this.stepNames().indexOf('progressions')), { injector: this.injector });
  }

  protected removeLastProgression(): void {
    this.pickingFor.set(undefined);
    this.setProgressions(progressionsOf(this.character()!).slice(0, -1));
  }

  protected setProgressionType(index: number, type: string): void {
    const progressions = progressionsOf(this.character()!);
    progressions[index] = { type: type as ProgressionType, targets: [] };
    this.pickingFor.set(type === 'edge' ? index : undefined);
    this.setProgressions(progressions);
  }

  protected setProgressionTarget(index: number, position: number, value: string): void {
    const progressions = progressionsOf(this.character()!);
    const targets = [...progressions[index]!.targets];
    targets[position] = value;
    progressions[index] = { type: progressions[index]!.type, targets: targets.filter(Boolean) };
    this.setProgressions(progressions);
  }

  /** Une capacité peut changer les dés de départ : les points achetés sont conservés. */
  protected toggleAbility(id: string): void {
    const character = this.character()!;
    const abilities = character.abilities.includes(id)
      ? character.abilities.filter((other) => other !== id)
      : [...character.abilities, id];
    this.character.set(rebase(character, { ...character, abilities }, this.context()!));
    this.dirty.set(true);
  }

  protected stepFunds(delta: number): void {
    void this.spend(
      { extraFunds: this.character()!.extraFunds + delta },
      this.transloco.translate('editor.extraFunds'),
    );
  }

  /** Applique un changement ; s'il coûte des points de Handicaps, après accord. */
  private async spend(changes: Partial<Character>, what: string): Promise<void> {
    const character = this.character()!;
    const before = this.result()!.points.hindrances;
    const after = validateCharacter({ ...character, ...changes }, this.context()!).points.hindrances;
    const points = after.spent - before.spent;
    if (this.isPlayer() && points > 0) {
      const key = after.spent > after.gained ? 'spend.short' : 'spend.confirm';
      const remaining = Math.max(0, after.gained - before.spent);
      if (!(await this.spending.confirm(this.transloco.translate(key, { points, what, remaining })))) return;
    }
    this.change(changes);
  }

  protected readonly abilitiesWaived = computed(() => !!this.character()?.waivers.includes('ability.not-allowed'));

  /** Une seule dérogation pour toutes les capacités, y compris celles ajoutées ensuite. */
  protected toggleAbilityWaiver(): void {
    const others = this.character()!.waivers.filter((waiver) => waiver.split('|')[0] !== 'ability.not-allowed');
    this.change({ waivers: this.abilitiesWaived() ? others : [...others, 'ability.not-allowed'] });
  }

  protected waive(anomaly: Anomaly): void {
    const id = anomalyId(anomaly);
    const { waivers } = this.character()!;
    this.change({ waivers: waivers.includes(id) ? waivers.filter((other) => other !== id) : [...waivers, id] });
  }

  /** Éléments proposés : ceux que l'univers autorise, et ceux déjà pris, pour pouvoir les retirer. */
  private pickable(kind: CatalogueKind, step: Step | 'progressions', chosen: readonly string[]): CatalogueElement[] {
    const search = fold(this.search()[step] ?? '');
    return (this.context()?.catalogue ?? []).filter(
      (element, index, all) =>
        element.kind === kind &&
        (!element.banned || chosen.includes(element.ref)) &&
        fold(element.name).includes(search) &&
        all.findIndex((other) => other.ref === element.ref) === index,
    );
  }
}
