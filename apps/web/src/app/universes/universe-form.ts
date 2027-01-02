import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, input, type OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  type Companion,
  COMPANIONS,
  creationBudget,
  type ImportedSource,
  isPackSource,
  type PackSource,
  type Effect,
  EFFECT_TARGETS,
  type EffectTarget,
  NAME_MAX_LENGTH,
  parseUniverse,
  type Theme,
  THEMES,
  type UniverseInput,
  type UniverseRule,
} from '@swade-repo/rules';
import { map, of, switchMap } from 'rxjs';
import { errorCodes } from '../core/error-codes';
import { THEME_ICONS, ThemeService } from '../core/themes';
import { ImageReader } from './image-reader';
import { UniverseApi } from './universe-api';
import { UniverseLogo } from './universe-logo';

const text = (value = '') => new FormControl(value, { nonNullable: true });

function effectGroup({ target, amount }: Effect) {
  return new FormGroup({
    target: new FormControl<EffectTarget>(target, { nonNullable: true }),
    amount: new FormControl<number>(amount, { nonNullable: true }),
  });
}

function ruleGroup({ name, description, effects }: UniverseRule) {
  return new FormGroup({
    name: text(name),
    description: text(description),
    effects: new FormArray(effects.map(effectGroup)),
  });
}

@Component({
  imports: [
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    RouterLink,
    TranslocoDirective,
    UniverseLogo,
  ],
  templateUrl: './universe-form.html',
  styleUrl: './universe-form.scss',
})
export class UniverseForm implements OnInit {
  /** Paramètre de route ; absent à la création. */
  readonly id = input<string>();

  private readonly api = inject(UniverseApi);
  private readonly router = inject(Router);
  private readonly themes = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly themeNames = THEMES;
  protected readonly themeIcons = THEME_ICONS;
  protected readonly companionNames = COMPANIONS;
  protected readonly targets = EFFECT_TARGETS;
  protected readonly nameMaxLength = NAME_MAX_LENGTH;

  protected readonly form = new FormGroup({
    name: text(),
    description: text(),
    theme: new FormControl<Theme>('neutral', { nonNullable: true }),
    companions: new FormControl<Companion[]>([], { nonNullable: true }),
    packs: new FormControl<PackSource[]>([], { nonNullable: true }),
    ancestryPoints: new FormControl<number>(2, { nonNullable: true }),
    backgroundEdgesLater: new FormControl(false, { nonNullable: true }),
    rules: new FormArray<ReturnType<typeof ruleGroup>>([]),
  });

  /** Compendiums personnels importés, que l'univers peut utiliser. */
  protected readonly packNames = toSignal(
    inject(HttpClient)
      .get<ImportedSource[]>('/api/foundry/imported')
      .pipe(
        map((imported) =>
          imported.flatMap(({ source, world, title }) => (isPackSource(source) ? [{ source, name: `${world} — ${title}` }] : [])),
        ),
      ),
    { initialValue: [] },
  );

  private readonly images = inject(ImageReader);
  /** Adresse de l'image enregistrée, ou image nouvellement choisie. */
  protected readonly background = signal<string | null>(null);
  private savedBackground: string | null = null;
  /** `null` : pas de logo, l'icône du thème le remplace. */
  protected readonly logo = signal<string | null>(null);
  private savedLogo: string | null = null;
  /** Identifiant obtenu à la création, si l'enregistrement du logo échoue ensuite. */
  private createdId?: string;
  protected readonly errors = signal<string[]>([]);
  /** Faux tant qu'un univers existant n'est pas chargé : on ne l'écrase jamais à vide. */
  protected readonly ready = signal(false);
  protected readonly saving = signal(false);

  protected readonly budget = toSignal(
    this.form.valueChanges.pipe(map(() => this.currentBudget())),
    { initialValue: creationBudget([]) },
  );

  constructor() {
    this.form.controls.theme.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((theme) => this.themes.apply(theme));
    this.destroyRef.onDestroy(() => this.themes.reset());
  }

  ngOnInit(): void {
    const id = this.id();
    if (!id) {
      this.ready.set(true);
      return;
    }
    this.api
      .get(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (universe) => {
          universe.rules.forEach((rule) => this.form.controls.rules.push(ruleGroup(rule)));
          this.form.patchValue({ ...universe, rules: undefined });
          this.savedLogo = universe.logo ?? null;
          this.logo.set(this.savedLogo);
          this.savedBackground = universe.background ?? null;
          this.setBackground(this.savedBackground);
          this.ready.set(true);
        },
        error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
      });
  }

  protected chooseLogo(input: HTMLInputElement): Promise<void> {
    return this.choose(input, (file) => this.images.logo(file), (logo) => this.logo.set(logo), 'universe.logo.invalid');
  }

  protected chooseBackground(input: HTMLInputElement): Promise<void> {
    return this.choose(
      input,
      (file) => this.images.background(file),
      (image) => this.setBackground(image),
      'universe.background.invalid',
    );
  }

  protected setBackground(image: string | null): void {
    this.background.set(image);
    this.themes.background(image);
  }

  private async choose(
    input: HTMLInputElement,
    read: (file: File) => Promise<string>,
    keep: (image: string) => void,
    error: string,
  ): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    try {
      keep(await read(file));
      this.errors.set([]);
    } catch {
      this.errors.set([error]);
    }
    // Le même fichier doit pouvoir être choisi de nouveau.
    input.value = '';
  }

  protected addRule(): void {
    this.form.controls.rules.push(ruleGroup({ name: '', description: '', effects: [] }));
  }

  protected addEffect(rule: ReturnType<typeof ruleGroup>): void {
    rule.controls.effects.push(effectGroup({ target: 'skillPoints', amount: 1 }));
  }

  protected save(): void {
    const { universe, anomalies } = parseUniverse(this.form.getRawValue());
    this.errors.set(anomalies.map(({ code }) => code));
    if (!universe) return;

    this.saving.set(true);
    const logo = this.logo();
    const background = this.background();
    this.api
      .save(universe, this.id() ?? this.createdId)
      .pipe(
        switchMap((saved) => {
          this.createdId = saved.id;
          return logo === this.savedLogo ? of(saved.id) : this.api.setLogo(saved.id, logo).pipe(map(() => saved.id));
        }),
        switchMap((id) => (background === this.savedBackground ? of(undefined) : this.api.setBackground(id, background))),
      )
      .subscribe({
        next: () => void this.router.navigate(['/universes']),
        error: (error: HttpErrorResponse) => {
          this.errors.set(errorCodes(error));
          this.saving.set(false);
        },
      });
  }

  /** Aperçu en cours de saisie : les modificateurs incomplets comptent pour zéro. */
  private currentBudget() {
    const { rules } = this.form.getRawValue() as UniverseInput;
    return creationBudget(
      rules.map((rule) => ({
        ...rule,
        effects: rule.effects.map(({ target, amount }) => ({ target, amount: Math.trunc(Number(amount) || 0) })),
      })),
    );
  }
}
