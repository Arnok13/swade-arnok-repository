import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { CHARACTER_MODEL, characterSchema } from './character.schema.js';
import { CharactersController } from './characters.controller.js';
import { CharactersService } from './characters.service.js';

@Module({
  imports: [CatalogueModule, MongooseModule.forFeature([{ name: CHARACTER_MODEL, schema: characterSchema }])],
  controllers: [CharactersController],
  providers: [CharactersService],
})
export class CharactersModule {}
