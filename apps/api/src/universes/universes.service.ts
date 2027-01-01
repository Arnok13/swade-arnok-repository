import { BadRequestException, ConflictException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { parseUniverse, type Universe, type UniverseInput } from '@swade-repo/rules';
import mongoose, { type Model } from 'mongoose';
import { ELEMENT_MODEL, type ElementRecord } from '../foundry/content.schema.js';
import { NAME_COLLATION, UNIVERSE_MODEL, type UniverseDocument, type UniverseRecord } from './universe.schema.js';

const DUPLICATE_KEY = 11000;

@Injectable()
export class UniversesService implements OnModuleInit {
  constructor(
    @InjectModel(UNIVERSE_MODEL) private readonly universes: Model<UniverseRecord>,
    @InjectModel(ELEMENT_MODEL) private readonly elements: Model<ElementRecord>,
  ) {}

  /** L'index d'unicité doit exister avant la première écriture. */
  async onModuleInit(): Promise<void> {
    await this.universes.init();
  }

  async list(): Promise<Universe[]> {
    const documents = await this.universes.find().collation(NAME_COLLATION).sort({ name: 1 });
    return documents.map(toUniverse);
  }

  async get(id: string): Promise<Universe> {
    return toUniverse(found(await this.universes.findById(checked(id))));
  }

  async create(body: unknown): Promise<Universe> {
    const input = parsed(body);
    return toUniverse(await unique(() => this.universes.create(input)));
  }

  async update(id: string, body: unknown): Promise<Universe> {
    checked(id);
    const input = parsed(body);
    const document = await unique(async () =>
      this.universes.findByIdAndUpdate(id, input, { returnDocument: 'after' }),
    );
    return toUniverse(found(document));
  }

  async remove(id: string): Promise<void> {
    found(await this.universes.findByIdAndDelete(checked(id)));
    await this.elements.deleteMany({ universeId: id });
  }
}

function parsed(body: unknown): UniverseInput {
  const { universe, anomalies } = parseUniverse(body);
  if (!universe) throw new BadRequestException({ anomalies });
  return universe;
}

function checked(id: string): string {
  if (!mongoose.isValidObjectId(id)) throw new NotFoundException();
  return id;
}

function found(document: UniverseDocument | null): UniverseDocument {
  if (!document) throw new NotFoundException();
  return document;
}

async function unique<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if ((error as { code?: number }).code === DUPLICATE_KEY) {
      throw new ConflictException({ anomalies: [{ code: 'universe.name.taken', severity: 'error' }] });
    }
    throw error;
  }
}

function toUniverse(document: UniverseDocument): Universe {
  const { name, description, theme, companions, rules } = document.toObject();
  return { id: document.id as string, name, description, theme, companions, rules };
}
