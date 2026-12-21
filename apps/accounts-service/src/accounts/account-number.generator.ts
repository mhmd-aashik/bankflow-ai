import { randomInt } from 'node:crypto';

const ACCOUNT_NUMBER_PREFIX = 'BF';
const ACCOUNT_NUMBER_DIGITS = 12;

export function generateAccountNumber(): string {
  let digits = '';
  for (let index = 0; index < ACCOUNT_NUMBER_DIGITS; index += 1) {
    digits += randomInt(0, 10).toString();
  }
  return `${ACCOUNT_NUMBER_PREFIX}${digits}`;
}
