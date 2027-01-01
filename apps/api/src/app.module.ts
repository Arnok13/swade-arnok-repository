import { type DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { CharactersModule } from './characters/characters.module.js';
import { FoundryModule } from './foundry/foundry.module.js';
import { HealthController } from './health/health.controller.js';
import { UniversesModule } from './universes/universes.module.js';

@Module({})
export class AppModule {
  static forRoot(mongoUri: string): DynamicModule {
    return {
      module: AppModule,
      imports: [MongooseModule.forRoot(mongoUri), UniversesModule, FoundryModule, CatalogueModule, CharactersModule],
      controllers: [HealthController],
    };
  }
}
