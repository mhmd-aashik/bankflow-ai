import { Module } from '@nestjs/common';
import { AccountsConfigModule } from '../config/config.module';
import { DatabaseService } from './database.service';

@Module({
  imports: [AccountsConfigModule],
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
