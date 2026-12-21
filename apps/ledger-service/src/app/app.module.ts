import { Module } from '@nestjs/common';
import { HealthController } from '@bankflow/platform';

@Module({
  controllers: [HealthController],
})
export class AppModule {}
