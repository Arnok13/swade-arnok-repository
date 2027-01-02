import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type Catalogue,
  creationBudget,
  type CreationContext,
  elementRef,
  type ImportedSource,
  isCoreSkill,
  isElementRef,
  isPackSource,
  normalizeRef,
  parseElement,
  resolveCatalogue,
  SOURCES,
  type StoredElement,
} from '@swade-repo/rules';
import mongoose, { type Model } from 'mongoose';
import { ELEMENT_MODEL, type ElementRecord, SOURCE_MODEL } from '../foundry/content.schema.js';
import { UNIVERSE_MODEL, type UniverseRecord } from '../universes/universe.schema.js';

@Injectable()
export class CatalogueService {
  constructor(
    @InjectModel(UNIVERSE_MODEL) private readonly universes: Model<UniverseRecord>,
    @InjectModel(ELEMENT_MODEL) private readonly elements: Model<ElementRecord>,
    @InjectModel(SOURCE_MODEL) private readonly sources: Model<ImportedSource>,
  ) {}

  async catalogue(universeId: string): Promise<Catalogue> {
    const { companions, packs, banned, versions, coreSkills } = await this.universe(universeId);
    const wanted = [
      ...SOURCES.filter((source) => source === 'core' || (companions as string[]).includes(source)),
      ...packs,
    ];
    const imported = await this.sources.find({ source: { $in: wanted } }).lean();
    const documents = await this.elements
      .find({ $or: [{ source: { $in: wanted } }, { universeId }] })
      .lean();
    const elements = documents.map(toElement);

    return {
      elements: resolveCatalogue(elements, { companions, packs, banned, versions, ...(coreSkills && { coreSkills }) }),
      abilities: elements.filter((element) => element.kind === 'ability'),
      missingSources: wanted.filter((source) => !imported.some((candidate) => candidate.source === source)),
      packs: imported.flatMap(({ source, title, world = '' }) => (isPackSource(source) ? [{ source, title, world }] : [])),
    };
  }

  async creationContext(universeId: string): Promise<CreationContext> {
    const { rules, backgroundEdgesLater } = await this.universe(universeId);
    const { elements, abilities } = await this.catalogue(universeId);
    return { budget: creationBudget(rules), catalogue: elements, abilities, backgroundEdgesLater };
  }

  async assertUniverse(universeId: string): Promise<void> {
    await this.universe(universeId);
  }

  async ban(universeId: string, ref: unknown, banned: unknown): Promise<void> {
    if (!isElementRef(ref) || typeof banned !== 'boolean') reject([INVALID]);
    const universe = await this.universe(universeId);
    const refs = new Set(universe.banned.map(normalizeRef));
    if (banned) refs.add(normalizeRef(ref));
    else refs.delete(normalizeRef(ref));
    await this.universes.updateOne({ _id: universeId }, { banned: [...refs] });
  }

  async setCoreSkill(universeId: string, ref: unknown, core: unknown): Promise<void> {
    if (!isElementRef(ref) || !ref.startsWith('skill:') || typeof core !== 'boolean') reject([INVALID]);
    // Au premier choix, on part des compétences de base du moment.
    const current =
      (await this.universe(universeId)).coreSkills ??
      (await this.catalogue(universeId)).elements
        .filter((element) => element.kind === 'skill' && isCoreSkill(element))
        .map((element) => element.ref);
    const refs = new Set(current.map(normalizeRef));
    if (core) refs.add(normalizeRef(ref));
    else refs.delete(normalizeRef(ref));
    await this.universes.updateOne({ _id: universeId }, { coreSkills: [...refs] });
  }

  async chooseVersion(universeId: string, ref: unknown, source: unknown): Promise<void> {
    const origin = isPackSource(source) ? source : [...SOURCES, 'universe' as const].find((candidate) => candidate === source);
    if (!isElementRef(ref) || !origin) reject([INVALID]);
    const universe = await this.universe(universeId);
    const others = universe.versions.filter((version) => version.ref !== ref);
    await this.universes.updateOne({ _id: universeId }, { versions: [...others, { ref, source: origin }] });
  }

  async create(universeId: string, body: unknown): Promise<StoredElement> {
    const { ancestryPoints } = await this.universe(universeId);
    const element = parsed(body);
    checkPoints(element, ancestryPoints);
    await this.assertFree(universeId, element.kind, element.key);
    return toElement(await this.elements.create({ ...element, source: 'universe', universeId }));
  }

  /** La clé ne change pas au renommage : les interdits et les personnages s'y réfèrent. */
  async update(universeId: string, id: string, body: unknown): Promise<StoredElement> {
    const current = await this.own(universeId, id);
    const { key: _key, kind: _kind, ...changes } = parsed({ ...(body as object), kind: current.kind });
    checkPoints({ kind: current.kind, data: changes.data }, (await this.universe(universeId)).ancestryPoints);
    const updated = await this.elements.findByIdAndUpdate(id, changes, { returnDocument: 'after' }).lean();
    return toElement(updated!);
  }

  async remove(universeId: string, id: string): Promise<void> {
    await this.own(universeId, id);
    await this.elements.deleteOne({ _id: id });
  }

  private async universe(id: string) {
    const universe = mongoose.isValidObjectId(id) ? await this.universes.findById(id).lean() : null;
    if (!universe) throw new NotFoundException();
    // Les univers anciens n'ont pas ces listes, et `lean()` n'applique pas de valeur par défaut.
    const { companions = [], packs = [], banned = [], versions = [], rules = [], ancestryPoints = 2, coreSkills, backgroundEdgesLater = false } = universe;
    return { companions, packs, banned, versions, rules, ancestryPoints, backgroundEdgesLater, coreSkills: coreSkills ?? undefined };
  }

  private async own(universeId: string, id: string) {
    const element = mongoose.isValidObjectId(id) ? await this.elements.findOne({ _id: id, universeId }).lean() : null;
    if (!element) throw new NotFoundException();
    return element;
  }

  private async assertFree(universeId: string, kind: ElementRecord['kind'], key: string): Promise<void> {
    const own = await this.elements.find({ universeId, kind }).lean();
    if (own.some((element) => elementRef(kind, element.key) === elementRef(kind, key))) {
      throw new ConflictException({ anomalies: [{ code: 'element.name.taken', severity: 'error' }] });
    }
  }
}

/** Une ascendance composée doit totaliser exactement ce que prévoit l'univers. */
function checkPoints({ kind, data }: { kind: string; data: Record<string, unknown> }, expected: number): void {
  if (kind !== 'ancestry') return;
  const total = ((data['grants'] ?? []) as { cost?: number }[]).reduce((sum, { cost = 0 }) => sum + cost, 0);
  if (total !== expected) reject([{ code: 'element.ancestry.points', severity: 'error' }]);
}

const INVALID = { code: 'element.invalid', severity: 'error' };

function parsed(body: unknown) {
  const { element, anomalies } = parseElement(body);
  if (!element) reject(anomalies);
  return element;
}

function reject(anomalies: object[]): never {
  throw new BadRequestException({ anomalies });
}

function toElement(document: ElementRecord & { _id?: unknown }): StoredElement {
  const { _id, foundryId, source, kind, key, name, description, data } = document;
  return {
    id: String(_id),
    ...(foundryId && { foundryId }),
    source,
    kind,
    key,
    name,
    description: description ?? '',
    data: data ?? {},
  };
}
