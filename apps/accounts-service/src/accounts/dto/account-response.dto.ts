import type { Account } from '../../db/schema';

export interface AccountResponse {
  id: string;
  accountNumber: string;
  ownerRef: string;
  type: Account['type'];
  currency: string;
  status: Account['status'];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export function toAccountResponse(account: Account): AccountResponse {
  return {
    id: account.id,
    accountNumber: account.accountNumber,
    ownerRef: account.ownerRef,
    type: account.type,
    currency: account.currency,
    status: account.status,
    version: account.version,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}
