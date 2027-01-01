import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type Catalogue,
  isElementRef,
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
    @InjectModel(SOURCE_MODEL) private readonly sources: Model<{ source: string }>,
  ) {}

  async catalogue(universeId: string): Promise<Catalogue> {
    const { companions, banned } = await this.universe(universeId);
    const wanted = SOURCES.filter((source) => source === 'core' || (companions as string[]).includes(source));
    const imported = await this.sources.distinct('source');
    const documents = await this.elements
      .find({ $or: [{ source: { $in: wanted }, kind: { $ne: 'ability' } }, { universeId }] })
      .lean();

    return {
      elements: resolveCatalogue(documents.map(toElement), { companions, banned }),
      missingSources: wanted.filter((source) => !imported.includes(source)),
    };
  }

  async ban(universeId: string, ref: unknown, banned: unknown): Promise<void> {
    if (!isElementRef(ref) || typeof banned !== 'boolean') reject([{ code: 'element.invalid', severity: 'error' }]);
    await this.universe(universeId);
    await this.universes.updateOne(
      { _id: universeId },
      banned ? { $addToSet: { banned: ref } } : { $pull: { banned: ref } },
    );
  }

  async create(universeId: string, body: unknown): Promise<StoredElement> {
    await this.universe(universeId);
    const element = parsed(body);
    await this.assertFree(universeId, element.kind, element.key);
    return toElement(await this.elements.create({ ...element, source: 'universe', universeId }));
  }

  /** La clé ne change pas au renommage : les interdits et les personnages s'y réfèrent. */
  async update(universeId: string, id: string, body: unknown): Promise<StoredElement> {
    const current = await this.own(universeId, id);
    const { key: _key, kind: _kind, ...changes } = parsed({ ...(body as object), kind: current.kind });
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
    return universe;
  }

  private async own(universeId: string, id: string) {
    const element = mongoose.isValidObjectId(id) ? await this.elements.findOne({ _id: id, universeId }).lean() : null;
    if (!element) throw new NotFoundException();
    return element;
  }

  private async assertFree(universeId: string, kind: ElementRecord['kind'], key: string): Promise<void> {
    if (await this.elements.exists({ universeId, kind, key })) {
      throw new ConflictException({ anomalies: [{ code: 'element.name.taken', severity: 'error' }] });
    }
  }
}

function parsed(body: unknown) {
  const { element, anomalies } = parseElement(body);
  if (!element) reject(anomalies);
  return element;
}

function reject(anomalies: object[]): never {
  throw new BadRequestException({ anomalies });
}

function toElement(document: ElementRecord & { _id?: unknown }): StoredElement {
  const { _id, source, kind, key, name, description, data } = document;
  return { id: String(_id), source, kind, key, name, description: description ?? '', data: data ?? {} };
}
