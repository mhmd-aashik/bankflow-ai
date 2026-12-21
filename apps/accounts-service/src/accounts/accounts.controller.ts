import { Body, Controller, Post } from '@nestjs/common';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AccountsService } from './accounts.service';
import { AccountResponse } from './dto/account-response.dto';
import {
  CreateAccountDto,
  createAccountSchema,
} from './dto/create-account.dto';

@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Post()
  async createAccount(
    @Body(new ZodValidationPipe(createAccountSchema))
    body: CreateAccountDto,
  ): Promise<AccountResponse> {
    return this.accountsService.createAccount(body);
  }
}
