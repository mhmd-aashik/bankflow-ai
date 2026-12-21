import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface ReadinessResponse {
  status: 'ok';
  database: 'up';
}

@Controller('health')
export class ReadinessController {
  constructor(private readonly database: DatabaseService) {}

  @Get('ready')
  async ready(): Promise<ReadinessResponse> {
    try {
      await this.database.ping();
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
      });
    }
  }
}
