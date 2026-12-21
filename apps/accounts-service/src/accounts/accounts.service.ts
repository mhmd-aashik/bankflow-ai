import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { accounts } from '../db/schema';
import { generateAccountNumber } from './account-number.generator';
import { AccountResponse, toAccountResponse } from './dto/account-response.dto';
import { CreateAccountDto } from './dto/create-account.dto';

const MAX_ACCOUNT_NUMBER_ATTEMPTS = 5;

interface PostgresError {
  code?: string;
  constraint?: string;
  cause?: unknown;
}

@Injectable()
export class AccountsService {
  constructor(private readonly database: DatabaseService) {}

  async createAccount(input: CreateAccountDto): Promise<AccountResponse> {
    for (let attempt = 0; attempt < MAX_ACCOUNT_NUMBER_ATTEMPTS; attempt += 1) {
      try {
        const [account] = await this.database.db
          .insert(accounts)
          .values({
            accountNumber: generateAccountNumber(),
            ownerRef: input.ownerRef,
            type: input.type,
            currency: input.currency,
            status: 'ACTIVE',
            version: 1,
          })
          .returning();

        return toAccountResponse(account);
      } catch (error) {
        const pgError = findPostgresError(error);

        if (
          pgError?.code === '23505' &&
          pgError.constraint === 'accounts_account_number_unique'
        ) {
          continue;
        }

        throw error;
      }
    }

    throw new InternalServerErrorException({
      code: 'ACCOUNT_NUMBER_GENERATION_FAILED',
      message: 'Unable to generate a unique account number',
      details: {},
    });
  }
}

function findPostgresError(error: unknown): PostgresError | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  const candidate = error as PostgresError;
  if (typeof candidate.code === 'string') {
    return candidate;
  }

  if (candidate.cause !== undefined) {
    return findPostgresError(candidate.cause);
  }

  return undefined;
}
