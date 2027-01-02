import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CatalogueService } from './catalogue.service.js';

@Controller('universes/:universeId')
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('catalogue')
  get(@Param('universeId') universeId: string) {
    return this.catalogue.catalogue(universeId);
  }

  @Put('bans')
  @HttpCode(204)
  ban(@Param('universeId') universeId: string, @Body() body: { ref?: unknown; banned?: unknown }) {
    return this.catalogue.ban(universeId, body.ref, body.banned);
  }

  @Put('core-skills')
  @HttpCode(204)
  coreSkill(@Param('universeId') universeId: string, @Body() body: { ref?: unknown; core?: unknown }) {
    return this.catalogue.setCoreSkill(universeId, body.ref, body.core);
  }

  @Put('versions')
  @HttpCode(204)
  version(@Param('universeId') universeId: string, @Body() body: { ref?: unknown; source?: unknown }) {
    return this.catalogue.chooseVersion(universeId, body.ref, body.source);
  }

  @Post('elements')
  create(@Param('universeId') universeId: string, @Body() body: unknown) {
    return this.catalogue.create(universeId, body);
  }

  @Put('elements/:id')
  update(@Param('universeId') universeId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.catalogue.update(universeId, id, body);
  }

  @Delete('elements/:id')
  @HttpCode(204)
  remove(@Param('universeId') universeId: string, @Param('id') id: string) {
    return this.catalogue.remove(universeId, id);
  }
}
