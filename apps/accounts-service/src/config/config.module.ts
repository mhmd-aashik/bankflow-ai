import { Module } from '@nestjs/common';
import { loadAccountsEnv } from './env';

export const ACCOUNTS_ENV = Symbol('ACCOUNTS_ENV');

@Module({
  providers: [
    {
      provide: ACCOUNTS_ENV,
      useFactory: () => loadAccountsEnv(),
    },
  ],
  exports: [ACCOUNTS_ENV],
})
export class AccountsConfigModule {}
