import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CHARACTER_MODEL, characterSchema } from '../characters/character.schema.js';
import { ELEMENT_MODEL, elementSchema } from '../foundry/content.schema.js';
import { UNIVERSE_MODEL, universeSchema } from './universe.schema.js';
import { UniversesController } from './universes.controller.js';
import { UniversesService } from './universes.service.js';

@Module({
  imports: [MongooseModule.forFeature([
      { name: UNIVERSE_MODEL, schema: universeSchema },
      { name: ELEMENT_MODEL, schema: elementSchema },
      { name: CHARACTER_MODEL, schema: characterSchema },
    ])],
  controllers: [UniversesController],
  providers: [UniversesService],
  exports: [MongooseModule],
})
export class UniversesModule {}
