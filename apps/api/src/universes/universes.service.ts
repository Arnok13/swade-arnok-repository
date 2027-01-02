import { BadRequestException, ConflictException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isBackground, isLogo, parseUniverse, type Universe, type UniverseInput } from '@swade-repo/rules';
import mongoose, { type Model } from 'mongoose';
import { CHARACTER_MODEL, type CharacterRecord } from '../characters/character.schema.js';
import { ELEMENT_MODEL, type ElementRecord } from '../foundry/content.schema.js';
import { NAME_COLLATION, UNIVERSE_MODEL, type UniverseDocument, type UniverseRecord } from './universe.schema.js';

const DUPLICATE_KEY = 11000;

@Injectable()
export class UniversesService implements OnModuleInit {
  constructor(
    @InjectModel(UNIVERSE_MODEL) private readonly universes: Model<UniverseRecord>,
    @InjectModel(ELEMENT_MODEL) private readonly elements: Model<ElementRecord>,
    @InjectModel(CHARACTER_MODEL) private readonly characters: Model<CharacterRecord>,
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

  /**
   * Copie un univers : règles, interdits, versions, images et éléments propres. Les personnages,
   * à la demande, se réfèrent aux éléments par leur clé : leurs fiches se copient telles quelles.
   */
  async duplicate(id: string, body: unknown): Promise<Universe> {
    const original = found(await this.universes.findById(checked(id)).select('+background'));
    const { name, characters } = (body ?? {}) as { name?: unknown; characters?: unknown };
    const { _id, __v, createdAt, updatedAt, ...settings } = original.toObject() as unknown as Record<string, unknown>;
    // Seul le nom est saisi : le reste a été validé à l'enregistrement de l'original.
    const { name: accepted } = parsed({ ...settings, name });
    const copy = await unique(() => this.universes.create({ ...settings, name: accepted }));

    try {
      const universeId = copy.id as string;
      const elements = await this.elements.find({ universeId: id }).lean();
      await this.elements.insertMany(elements.map(({ _id, ...element }) => ({ ...element, universeId })));
      if (characters === true) {
        const sheets = await this.characters.find({ universeId: id }).lean();
        await this.characters.insertMany(sheets.map(({ sheet }) => ({ universeId, sheet })));
      }
    } catch (error) {
      // Pas de transaction sur un serveur seul : on ne laisse pas une copie à moitié faite.
      await this.remove(copy.id as string);
      throw error;
    }
    return toUniverse(copy);
  }

  async setLogo(id: string, logo: unknown): Promise<void> {
    if (logo !== null && !isLogo(logo)) {
      throw new BadRequestException({ anomalies: [{ code: 'universe.logo.invalid', severity: 'error' }] });
    }
    const change = logo === null ? { $unset: { logo: 1 } } : { logo };
    found(await this.universes.findByIdAndUpdate(checked(id), change));
  }

  async setBackground(id: string, image: unknown): Promise<void> {
    if (image !== null && !isBackground(image)) {
      throw new BadRequestException({ anomalies: [{ code: 'universe.background.invalid', severity: 'error' }] });
    }
    const change =
      image === null
        ? { $unset: { background: 1, backgroundVersion: 1 } }
        : { background: image, backgroundVersion: Date.now() };
    found(await this.universes.findByIdAndUpdate(checked(id), change));
  }

  async background(id: string): Promise<{ type: string; bytes: Buffer }> {
    const document = found(await this.universes.findById(checked(id)).select('+background'));
    const parts = /^data:([^;]+);base64,(.+)$/.exec(document.background ?? '');
    if (!parts) throw new NotFoundException();
    return { type: parts[1]!, bytes: Buffer.from(parts[2]!, 'base64') };
  }

  async remove(id: string): Promise<void> {
    found(await this.universes.findByIdAndDelete(checked(id)));
    await this.elements.deleteMany({ universeId: id });
    await this.characters.deleteMany({ universeId: id });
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
  const { name, description, theme, companions, packs = [], rules, logo, backgroundVersion, ancestryPoints = 2, backgroundEdgesLater = false } = document.toObject();
  const id = document.id as string;
  // Le numéro de version force le navigateur à recharger une image remplacée.
  const background = backgroundVersion && `/api/universes/${id}/background?v=${backgroundVersion}`;
  return { id, name, description, theme, companions, packs, rules, ancestryPoints, backgroundEdgesLater, ...(logo && { logo }), ...(background && { background }) };
}
