import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type Character,
  type CharacterSummary,
  displayStatus,
  type FoundryDocument,
  parseCharacter,
  slug,
  toFoundryActor, toStatBloc, type StatBlocLexicon,
  validateCharacter,
} from '@swade-repo/rules';
import mongoose, { type Model } from 'mongoose';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { DOCUMENT_MODEL, type DocumentRecord } from '../foundry/content.schema.js';
import { CHARACTER_MODEL, type CharacterRecord } from './character.schema.js';

@Injectable()
export class CharactersService {
  constructor(
    @InjectModel(CHARACTER_MODEL) private readonly characters: Model<CharacterRecord>,
    private readonly catalogue: CatalogueService,
    @InjectModel(DOCUMENT_MODEL) private readonly documents: Model<DocumentRecord>,
  ) {}

  /** L'acteur Foundry d'un personnage exportable, et le nom du fichier. */
  async foundry(universeId: string, id: string) {
    const { id: _id, ...sheet } = await this.get(universeId, id);
    const context = await this.catalogue.creationContext(universeId);
    const result = validateCharacter(sheet, context);
    if (!result.exportable) refuse('export.not-allowed');

    const ids = [...context.catalogue, ...context.abilities].flatMap((element) => element.foundryId ?? []);
    const records = await this.documents.find({ foundryId: { $in: ids } }).lean();
    const originals = new Map(records.map((record) => [`${record.source}|${record.foundryId}`, record.json]));
    const { actor, missing } = toFoundryActor(sheet, result, context, ({ source, foundryId }) => {
      const json = originals.get(`${source}|${foundryId}`);
      return json === undefined ? undefined : (JSON.parse(json) as FoundryDocument);
    });
    if (missing.length) refuse('export.reimport', { names: missing.join(', ') });

    return { actor, filename: `${slug(sheet.name) || 'personnage'}.json` };
  }

  /** Le profil Torgan.net d'un personnage exportable, en texte mis en forme et en texte brut. */
  async statBloc(universeId: string, id: string) {
    const { id: _id, ...sheet } = await this.get(universeId, id);
    const context = await this.catalogue.creationContext(universeId);
    const result = validateCharacter(sheet, context);
    if (!result.exportable) refuse('export.not-allowed');

    return toStatBloc(sheet, result, context, await lexicon());
  }

  /** La conformité est recalculée à chaque lecture : les règles de l'univers ont pu changer. */
  async list(universeId: string): Promise<CharacterSummary[]> {
    const context = await this.catalogue.creationContext(universeId);
    const documents = await this.characters.find({ universeId }).lean();
    const names = new Map(context.catalogue.map((element) => [element.ref, element.name]));

    return documents
      .map(({ _id, sheet }) => {
        const ancestry = sheet.ancestry && names.get(sheet.ancestry);
        return {
          id: String(_id),
          name: sheet.name,
          kind: sheet.kind,
          rank: sheet.rank,
          ...(ancestry && { ancestry }),
          status: displayStatus(validateCharacter(sheet, context)),
        };
      })
      .sort((first, second) => first.name.localeCompare(second.name, 'fr'));
  }

  async get(universeId: string, id: string) {
    const document = await this.characters.findOne(filter(universeId, id)).lean();
    if (!document) throw new NotFoundException();
    return { id, ...document.sheet };
  }

  async create(universeId: string, body: unknown) {
    await this.catalogue.assertUniverse(universeId);
    const sheet = parsed(body);
    const document = await this.characters.create({ universeId, sheet });
    return { id: document.id as string, ...sheet };
  }

  async update(universeId: string, id: string, body: unknown) {
    const sheet = parsed(body);
    const document = await this.characters.findOneAndUpdate(filter(universeId, id), { sheet });
    if (!document) throw new NotFoundException();
    return { id, ...sheet };
  }

  async remove(universeId: string, id: string): Promise<void> {
    const document = await this.characters.findOneAndDelete(filter(universeId, id));
    if (!document) throw new NotFoundException();
  }
}

/** Fichier local (traductions et résumés officiels), jamais versionné ; relu à chaque export. */
async function lexicon(): Promise<StatBlocLexicon> {
  const path = process.env['STAT_BLOC_LEXICON'] ?? fileURLToPath(new URL('../../../../local/stat-bloc-fr.json', import.meta.url));
  try {
    return JSON.parse(await readFile(path, 'utf8')) as StatBlocLexicon;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

function refuse(code: string, params?: Record<string, string>): never {
  throw new ConflictException({ anomalies: [{ code, severity: 'error', ...(params && { params }) }] });
}

function filter(universeId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new NotFoundException();
  return { _id: id, universeId };
}

function parsed(body: unknown): Character {
  const { character, anomalies } = parseCharacter(body);
  if (!character) throw new BadRequestException({ anomalies });
  return character;
}
