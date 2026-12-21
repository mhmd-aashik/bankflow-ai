import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';
import { loadAccountsEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadAccountsEnv();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  await app.listen(env.port);

  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      const load = new Function('s', 'return import(s)') as (
        s: string,
      ) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
      // @nx/js is only present in the development workspace.
    }
  }

  Logger.log(`Accounts service listening on http://localhost:${env.port}`);
}

void bootstrap();
