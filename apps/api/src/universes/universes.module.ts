import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UNIVERSE_MODEL, universeSchema } from './universe.schema.js';
import { UniversesController } from './universes.controller.js';
import { UniversesService } from './universes.service.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: UNIVERSE_MODEL, schema: universeSchema }])],
  controllers: [UniversesController],
  providers: [UniversesService],
})
export class UniversesModule {}
