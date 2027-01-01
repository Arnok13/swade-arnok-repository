import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { UniversesService } from './universes.service.js';

@Controller('universes')
export class UniversesController {
  constructor(private readonly universes: UniversesService) {}

  @Get()
  list() {
    return this.universes.list();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.universes.get(id);
  }

  @Post()
  create(@Body() body: unknown) {
    return this.universes.create(body);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.universes.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.universes.remove(id);
  }
}
