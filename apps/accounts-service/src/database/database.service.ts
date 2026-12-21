import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ACCOUNTS_ENV } from '../config/config.module';
import type { AccountsEnv } from '../config/env';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly pool: Pool;
  readonly db: NodePgDatabase;

  constructor(@Inject(ACCOUNTS_ENV) env: AccountsEnv) {
    this.pool = new Pool({ connectionString: env.databaseUrl });
    this.db = drizzle(this.pool);
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`SELECT 1`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
