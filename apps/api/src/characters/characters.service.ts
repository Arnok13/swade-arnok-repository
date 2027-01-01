import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Character, type CharacterSummary, displayStatus, parseCharacter, validateCharacter } from '@swade-repo/rules';
import mongoose, { type Model } from 'mongoose';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { CHARACTER_MODEL, type CharacterRecord } from './character.schema.js';

@Injectable()
export class CharactersService {
  constructor(
    @InjectModel(CHARACTER_MODEL) private readonly characters: Model<CharacterRecord>,
    private readonly catalogue: CatalogueService,
  ) {}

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

function filter(universeId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new NotFoundException();
  return { _id: id, universeId };
}

function parsed(body: unknown): Character {
  const { character, anomalies } = parseCharacter(body);
  if (!character) throw new BadRequestException({ anomalies });
  return character;
}
