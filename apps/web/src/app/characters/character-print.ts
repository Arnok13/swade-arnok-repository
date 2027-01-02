import { Component, computed, DestroyRef, inject, input, type OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  ATTRIBUTES,
  type Catalogue,
  type Character,
  cleanDescription,
  creationBudget,
  elementRef,
  isCoreSkill,
  type InPlayEffect,
  RANKS,
  STATS,
  type Universe,
  validateCharacter,
  describeProgression,
} from '@swade-repo/rules';
import { forkJoin } from 'rxjs';
import { errorCodes } from '../core/error-codes';
import { ThemeService } from '../core/themes';
import { UniverseApi } from '../universes/universe-api';
import { UniverseLogo } from '../universes/universe-logo';
import { CharacterApi } from './character-api';
import { dieName, progressionWords, runningName, signed, UNSKILLED } from './format';

/** Feuille à imprimer, ou à enregistrer en PDF depuis la fenêtre d'impression. */
@Component({
  imports: [MatButtonModule, MatIconModule, RouterLink, TranslocoDirective, UniverseLogo],
  templateUrl: './character-print.html',
  styleUrl: './character-print.scss',
})
export class CharacterPrint implements OnInit {
  readonly id = input.required<string>();
  readonly characterId = input.required<string>();

  private readonly universes = inject(UniverseApi);
  private readonly api = inject(CharacterApi);
  private readonly themes = inject(ThemeService);
  private readonly transloco = inject(TranslocoService);
  private readonly lang = toSignal(this.transloco.langChanges$);

  protected readonly errors = signal<string[]>([]);
  private readonly loaded = signal<{ universe: Universe; catalogue: Catalogue; character: Character } | undefined>(undefined);

  protected readonly sheet = computed(() => {
    const loaded = this.loaded();
    if (!loaded) return undefined;
    this.lang();
    const { universe, catalogue, character } = loaded;
    const context = { budget: creationBudget(universe.rules), catalogue: catalogue.elements, abilities: catalogue.abilities, backgroundEdgesLater: universe.backgroundEdgesLater };
    const result = validateCharacter(character, context);
    const elements = new Map(catalogue.elements.map((element) => [element.ref, element]));
    const name = (ref: string) => elements.get(ref)?.name ?? ref;
    const described = (ref: string) => ({
      name: name(ref),
      description: cleanDescription(elements.get(ref)?.description ?? ''),
      data: elements.get(ref)?.data ?? {},
    });
    const label = ({ trait, key }: InPlayEffect) => {
      if (trait === 'skill') return name(elementRef('skill', key!));
      if (trait === 'attribute') return this.transloco.translate(`attributes.${key}`);
      const group = (STATS as readonly string[]).includes(trait) ? 'stats' : 'effects.traits';
      return this.transloco.translate(`${group}.${trait}`);
    };
    const dice = result.effective.skills;
    const words = progressionWords((key, params) => this.transloco.translate(key, params), name);
    const severity = (ref: string) =>
      result.effective.hindrances.find((hindrance) => hindrance.ref === ref)?.severity ?? result.traits.severities[ref];
    const abilities = [
      ...result.traits.abilities,
      ...character.abilities.flatMap((id) => catalogue.abilities.find((ability) => (ability.foundryId ?? ability.id) === id) ?? []),
    ];

    return {
      universe,
      character,
      // Même règle que pour les autres exports : une fiche non conforme ou inachevée ne sort pas.
      exportable: result.exportable && !!character.name.trim(),
      waived: result.status === 'waived',
      stats: result.stats,
      running: runningName(result.running),
      rank: RANKS[result.rank]!,
      progressions: result.progressions.map((progression) => describeProgression(progression, words)).filter(Boolean),
      ancestry: character.ancestry ? name(character.ancestry) : '',
      attributes: ATTRIBUTES.map((attribute) => ({ attribute, die: dieName(result.effective.attributes[attribute]) })),
      unskilled: UNSKILLED,
      skills: Object.entries(dice)
        .map(([ref, die]) => ({ name: name(ref), attribute: String(elements.get(ref)?.data['attribute'] ?? ''), die: dieName(die), core: !!elements.get(ref) && isCoreSkill(elements.get(ref)!) }))
        .sort((first, second) => first.name.localeCompare(second.name, 'fr')),
      hindrances: [...new Set(result.holdings.hindrances)].map((ref) => ({ ...described(ref), severity: severity(ref) })),
      edges: [...new Set(result.holdings.edges)].map(described),
      powers: result.powers.all.map(described),
      abilities: abilities.map((ability) => ({ name: ability.name, description: cleanDescription(ability.description) })),
      effects: result.effects.map((effect) => ({ ...effect, label: label(effect), amount: signed(effect.value) })),
    };
  });

  protected readonly hasCore = computed(() => this.sheet()?.skills.some(({ core }) => core) ?? false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.themes.reset());
  }

  ngOnInit(): void {
    forkJoin({
      universe: this.universes.get(this.id()),
      catalogue: this.api.catalogue(this.id()),
      character: this.api.get(this.id(), this.characterId()),
    }).subscribe({
      next: (loaded) => {
        this.themes.apply(loaded.universe.theme);
        this.loaded.set(loaded);
      },
      error: (error: HttpErrorResponse) => this.errors.set(errorCodes(error)),
    });
  }

  protected print(): void {
    window.print();
  }
}
