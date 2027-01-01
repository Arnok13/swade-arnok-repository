import { type DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthController } from './health/health.controller.js';

@Module({})
export class AppModule {
  static forRoot(mongoUri: string): DynamicModule {
    return {
      module: AppModule,
      imports: [MongooseModule.forRoot(mongoUri)],
      controllers: [HealthController],
    };
  }
}
