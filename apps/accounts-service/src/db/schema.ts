import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const accountTypeEnum = pgEnum('account_type', ['CHECKING', 'SAVINGS']);

export const accountStatusEnum = pgEnum('account_status', [
  'ACTIVE',
  'FROZEN',
  'CLOSED',
]);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountNumber: varchar('account_number', { length: 32 }).notNull().unique(),
    ownerRef: varchar('owner_ref', { length: 255 }).notNull(),
    type: accountTypeEnum('type').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: accountStatusEnum('status').notNull().default('ACTIVE'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('accounts_currency_check', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    check('accounts_version_check', sql`${table.version} > 0`),
    index('accounts_owner_ref_idx').on(table.ownerRef),
  ],
);

export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
