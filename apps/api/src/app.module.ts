import { type DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthController } from './health/health.controller.js';
import { UniversesModule } from './universes/universes.module.js';

@Module({})
export class AppModule {
  static forRoot(mongoUri: string): DynamicModule {
    return {
      module: AppModule,
      imports: [MongooseModule.forRoot(mongoUri), UniversesModule],
      controllers: [HealthController],
    };
  }
}
