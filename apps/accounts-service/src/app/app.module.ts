import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { HealthController } from '@bankflow/platform';
import { AccountsModule } from '../accounts/accounts.module';
import { ApiExceptionFilter } from '../common/api-exception.filter';
import { DatabaseModule } from '../database/database.module';
import { ReadinessController } from '../health/readiness.controller';

@Module({
  imports: [DatabaseModule, AccountsModule],
  controllers: [HealthController, ReadinessController],
  providers: [
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
})
export class AppModule {}
