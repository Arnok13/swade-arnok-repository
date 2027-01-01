import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CharactersService } from './characters.service.js';

@Controller('universes/:universeId/characters')
export class CharactersController {
  constructor(private readonly characters: CharactersService) {}

  @Get()
  list(@Param('universeId') universeId: string) {
    return this.characters.list(universeId);
  }

  @Get(':id')
  get(@Param('universeId') universeId: string, @Param('id') id: string) {
    return this.characters.get(universeId, id);
  }

  @Post()
  create(@Param('universeId') universeId: string, @Body() body: unknown) {
    return this.characters.create(universeId, body);
  }

  @Put(':id')
  update(@Param('universeId') universeId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.characters.update(universeId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('universeId') universeId: string, @Param('id') id: string) {
    return this.characters.remove(universeId, id);
  }
}
