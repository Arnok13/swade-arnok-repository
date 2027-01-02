import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, StreamableFile } from '@nestjs/common';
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

  @Post(':id/duplicate')
  duplicate(@Param('id') id: string, @Body() body: unknown) {
    return this.universes.duplicate(id, body);
  }

  @Put(':id/logo')
  @HttpCode(204)
  logo(@Param('id') id: string, @Body() body: { logo?: unknown }) {
    return this.universes.setLogo(id, body.logo);
  }

  @Put(':id/background')
  @HttpCode(204)
  setBackground(@Param('id') id: string, @Body() body: { image?: unknown }) {
    return this.universes.setBackground(id, body.image);
  }

  @Get(':id/background')
  async background(@Param('id') id: string) {
    const { type, bytes } = await this.universes.background(id);
    return new StreamableFile(bytes, { type });
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.universes.remove(id);
  }
}
