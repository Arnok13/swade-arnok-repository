import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { defaultFoundryPath } from './foundry-reader.js';
import { FoundryService } from './foundry.service.js';

@Controller('foundry')
export class FoundryController {
  constructor(private readonly foundry: FoundryService) {}

  @Get('default-path')
  async defaultPath() {
    return { path: (await defaultFoundryPath()) ?? '' };
  }

  @Get('imported')
  imported() {
    return this.foundry.imported();
  }

  @Post('scan')
  @HttpCode(200)
  scan(@Body() body: { path?: unknown }) {
    return this.foundry.scan(body.path);
  }

  @Post('import')
  @HttpCode(200)
  import(@Body() body: { path?: unknown; sources?: unknown }) {
    return this.foundry.import(body.path, body.sources);
  }
}
