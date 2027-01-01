import { Module } from '@nestjs/common';
import { FoundryModule } from '../foundry/foundry.module.js';
import { UniversesModule } from '../universes/universes.module.js';
import { CatalogueController } from './catalogue.controller.js';
import { CatalogueService } from './catalogue.service.js';

@Module({
  imports: [UniversesModule, FoundryModule],
  controllers: [CatalogueController],
  providers: [CatalogueService],
  exports: [CatalogueService],
})
export class CatalogueModule {}
