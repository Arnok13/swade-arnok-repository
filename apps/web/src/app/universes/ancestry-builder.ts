import { Component, computed, input, linkedSignal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoDirective } from '@jsverse/transloco';
import { ATTRIBUTES, isCoreSkill, type Requirement, type StoredElement } from '@swade-repo/rules';

export interface Grant {
  name: string;
  cost?: number;
  uuid?: string;
  bonuses?: { trait: 'attribute' | 'skill'; key: string; steps: number }[];
}

type Target = { key: string; name: string; data: Record<string, unknown> };

export interface BuilderSources {
  abilities: StoredElement[];
  hindrances: Target[];
  edges: Target[];
  skills: Target[];
  /** Total attendu par l'univers. */
  target: number;
}

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);
/** Remplacées par le choix direct d'un Atout ou d'un Handicap. */
const DIRECT = /^(edge|hindrance)$/i;
const ATTRIBUTE_ABILITY = /^attribute (increase|penalty)/i;

/** Compose une ascendance à partir de capacités, d'Atouts et de Handicaps, et en compte les points. */
@Component({
  selector: 'app-ancestry-builder',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatSelectModule, TranslocoDirective],
  templateUrl: './ancestry-builder.html',
  styleUrl: './ancestry-builder.scss',
})
export class AncestryBuilder {
  readonly sources = input.required<BuilderSources>();
  readonly initial = input<Grant[]>([], { alias: 'grants' });
  readonly grants = linkedSignal(() => [...this.initial()]);

  protected readonly attributes = ATTRIBUTES;
  readonly total = computed(() => this.grants().reduce((sum, { cost = 0 }) => sum + cost, 0));

  /** Seules les capacités dont le coût est connu ; la dernière version de chaque nom. */
  protected readonly abilities = computed(() => {
    const byName = new Map(
      this.sources()
        .abilities.filter(({ name, data }) => data['values'] && !DIRECT.test(name))
        .map((ability) => [ability.name, ability]),
    );
    return [...byName.values()].sort((first, second) => first.name.localeCompare(second.name, 'fr'));
  });

  addAbility(foundryId: string): void {
    const ability = this.find(foundryId);
    if (!ability || !this.canAdd(ability)) return;
    this.append({ name: ability.name, cost: this.levels(ability)[0]!, uuid: `Ability.${foundryId}` });
  }

  protected canAdd(ability: StoredElement): boolean {
    const max = Number(ability.data['max'] ?? 0);
    return !max || this.grants().filter(({ uuid }) => uuid === `Ability.${ability.foundryId}`).length < max;
  }

  addHindrance(key: string, severity: 'minor' | 'major'): void {
    const hindrance = this.sources().hindrances.find((candidate) => candidate.key === key)!;
    this.append({ name: `${hindrance.name} (${capital(severity)})`, cost: severity === 'major' ? -2 : -1 });
  }

  /** Un Atout vaut 2 points, plus 1 par Rang au-delà de Novice. */
  addEdge(key: string): void {
    const edge = this.sources().edges.find((candidate) => candidate.key === key)!;
    const rank = ((edge.data['requirements'] ?? []) as Requirement[]).find(({ type }) => type === 'rank')?.value ?? 0;
    this.append({ name: edge.name, cost: 2 + rank });
  }

  /** d4 pour 1 point ; d6 pour 2 points, ou 1 pour une compétence de base. */
  addSkill(key: string, die: 4 | 6): void {
    const skill = this.sources().skills.find((candidate) => candidate.key === key)!;
    const core = isCoreSkill(skill);
    const steps = (die === 6 ? 1 : 0) + (core ? 0 : 1);
    if (!steps) return;
    this.append({
      name: `${skill.name} d${die}`,
      cost: die === 6 && !core ? 2 : 1,
      bonuses: [{ trait: 'skill', key, steps }],
    });
  }

  remove(index: number): void {
    this.grants.update((grants) => grants.filter((_, position) => position !== index));
  }

  setAttribute(index: number, attribute: string): void {
    this.grants.update((grants) =>
      grants.map((grant, position) => {
        if (position !== index) return grant;
        const base = grant.name.replace(/\s*\([^)]*\)$/, '');
        const increase = /increase/i.test(base);
        return {
          ...grant,
          name: `${base} (${capital(attribute)})`,
          ...(increase && { bonuses: [{ trait: 'attribute' as const, key: attribute, steps: 1 }] }),
        };
      }),
    );
  }

  protected setLevel(index: number, cost: number): void {
    this.grants.update((grants) => grants.map((grant, position) => (position === index ? { ...grant, cost } : grant)));
  }

  protected abilityOf(grant: Grant): StoredElement | undefined {
    return grant.uuid ? this.find(grant.uuid.split('.').at(-1)!) : undefined;
  }

  protected levels(ability: StoredElement): number[] {
    return (ability.data['values'] ?? []) as number[];
  }

  protected needsAttribute(grant: Grant): boolean {
    return ATTRIBUTE_ABILITY.test(grant.name);
  }

  protected attributeOf(grant: Grant): string {
    return /\(([^)]*)\)$/.exec(grant.name)?.[1]?.toLowerCase() ?? '';
  }

  private find(foundryId: string): StoredElement | undefined {
    return this.sources().abilities.find((ability) => ability.foundryId === foundryId);
  }

  private append(grant: Grant): void {
    this.grants.update((grants) => [...grants, grant]);
  }
}
