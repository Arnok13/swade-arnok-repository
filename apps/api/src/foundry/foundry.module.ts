import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DOCUMENT_MODEL, documentSchema, ELEMENT_MODEL, elementSchema, SOURCE_MODEL, sourceSchema } from './content.schema.js';
import { FoundryController } from './foundry.controller.js';
import { FoundryService } from './foundry.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ELEMENT_MODEL, schema: elementSchema },
      { name: SOURCE_MODEL, schema: sourceSchema },
      { name: DOCUMENT_MODEL, schema: documentSchema },
    ]),
  ],
  controllers: [FoundryController],
  providers: [FoundryService],
  exports: [MongooseModule],
})
export class FoundryModule {}
