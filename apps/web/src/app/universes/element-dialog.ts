import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, viewChild } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  ATTRIBUTES,
  type CatalogueElement,
  type CatalogueKind,
  DICE,
  parseElement,
  RANKS,
  type Requirement,
  REQUIREMENT_TYPES,
  ROLL_TRAITS,
  type Modifier,
  type RollModifier,
  SEVERITIES,
  STATS,
} from '@swade-repo/rules';
import { errorCodes } from '../core/error-codes';
import { AncestryBuilder, type BuilderSources, type Grant } from './ancestry-builder';

export interface ElementDialogData {
  universeId: string;
  kind: CatalogueKind;
  element?: CatalogueElement;
  /** Cibles possibles des prérequis. */
  skills: { key: string; name: string }[];
  edges: { key: string; name: string }[];
  /** Pour composer une ascendance. */
  ancestry?: BuilderSources;
}

const text = (value: unknown) => new FormControl(String(value ?? ''), { nonNullable: true });

function requirementGroup({ type, selector, value, label }: Requirement) {
  const group = new FormGroup({
    type: new FormControl<Requirement['type']>(type, { nonNullable: true }),
    selector: text(selector),
    value: new FormControl<number>(value ?? 0, { nonNullable: true }),
    label: text(label),
  });
  // La cible et la valeur d'un type n'ont pas de sens pour un autre.
  group.controls.type.valueChanges.subscribe((next) =>
    group.patchValue({ selector: '', value: next === 'rank' ? 0 : 6 }),
  );
  return group;
}

function effectGroup(effect: Partial<Modifier & RollModifier>) {
  const group = new FormGroup({
    target: text(effect.stat ?? effect.trait),
    key: text(effect.key),
    value: new FormControl<number>(effect.value ?? 0, { nonNullable: true }),
    severity: text(effect.severity),
    conditional: new FormControl(effect.conditional === true, { nonNullable: true }),
    note: text(effect.note),
  });
  // La compétence ou l'attribut choisi n'a pas de sens pour une autre cible.
  group.controls.target.valueChanges.subscribe(() => group.controls.key.setValue(''));
  return group;
}

const isStat = (target: string) => (STATS as readonly string[]).includes(target);

@Component({
  imports: [
    AncestryBuilder,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    TranslocoDirective,
  ],
  templateUrl: './element-dialog.html',
  styleUrl: './element-dialog.scss',
})
export class ElementDialog {
  protected readonly data = inject<ElementDialogData>(MAT_DIALOG_DATA);
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialogRef<ElementDialog>);

  protected readonly attributes = ATTRIBUTES;
  protected readonly dice = DICE;
  protected readonly ranks = RANKS;
  protected readonly severities = SEVERITIES;
  protected readonly requirementTypes = REQUIREMENT_TYPES;
  protected readonly stats = STATS;
  protected readonly rollTraits = ROLL_TRAITS;
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);

  private readonly initial = (this.data.element?.data ?? {}) as Record<string, unknown>;

  protected readonly form = new FormGroup({
    name: text(this.data.element?.name),
    description: text(this.data.element?.description),
    severity: text(this.initial['severity'] ?? 'minor'),
    attribute: text(this.initial['attribute'] ?? 'smarts'),
    isCoreSkill: new FormControl(this.initial['isCoreSkill'] === true, { nonNullable: true }),
    rank: text(this.initial['rank'] ?? 'Novice'),
    pp: new FormControl(Number(this.initial['pp'] ?? 1), { nonNullable: true }),
    category: text(this.initial['category']),
    isArcaneBackground: new FormControl(this.initial['isArcaneBackground'] === true, { nonNullable: true }),
    requirements: new FormArray(((this.initial['requirements'] ?? []) as Requirement[]).map(requirementGroup)),
    effects: new FormArray(
      [
        ...((this.initial['modifiers'] ?? []) as Modifier[]),
        ...((this.initial['rollModifiers'] ?? []) as RollModifier[]),
      ].map(effectGroup),
    ),
  });

  private readonly builder = viewChild(AncestryBuilder);
  protected readonly initialGrants = (this.initial['grants'] ?? []) as Grant[];

  protected addRequirement(): void {
    this.form.controls.requirements.push(requirementGroup({ type: 'rank', value: 0 }));
  }

  protected addEffect(): void {
    // Un Handicap pénalise, un Atout avantage : la valeur proposée suit.
    this.form.controls.effects.push(effectGroup({ stat: 'pace', value: this.data.kind === 'hindrance' ? -1 : 1 }));
  }

  protected save(): void {
    const value = this.form.getRawValue();
    const body = {
      kind: this.data.kind,
      name: value.name,
      description: value.description,
      data: {
        ...value,
        pp: Number(value.pp),
        grants: this.builder()?.grants() ?? [],
        modifiers: value.effects
          .filter(({ target }) => isStat(target))
          .map(({ target, key: _key, value: amount, ...terms }) => ({ stat: target, value: Number(amount), ...terms })),
        rollModifiers: value.effects
          .filter(({ target }) => !isStat(target))
          .map(({ target, value: amount, ...terms }) => ({ trait: target, value: Number(amount), ...terms })),
      },
    };
    // Le moteur ne retient que les champs propres à la nature de l'élément.
    const { element, anomalies } = parseElement(body);
    this.errors.set(anomalies.map(({ code }) => code));
    if (!element) return;
    const builder = this.builder();
    if (builder && builder.total() !== this.data.ancestry!.target) {
      this.errors.set(['element.ancestry.points']);
      return;
    }

    const { key: _key, ...input } = element;
    const url = `/api/universes/${this.data.universeId}/elements`;
    const request = this.data.element
      ? this.http.put(`${url}/${this.data.element.id}`, input)
      : this.http.post(url, input);

    this.saving.set(true);
    request.subscribe({
      next: () => this.dialog.close(true),
      error: (error: HttpErrorResponse) => {
        this.errors.set(errorCodes(error));
        this.saving.set(false);
      },
    });
  }
}
