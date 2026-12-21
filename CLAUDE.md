# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state and workflow

Greenfield project: architecture is approved, scaffolding has not started.
`docs/architecture.md` is the source of truth. `docs/architecture-simple.md` is a
plain-language summary.

- **Work one phase at a time. Stop and wait for explicit user approval after each
  phase before starting the next.**
  1. Scaffolding (Nx/Bun workspace, libs, Compose skeleton, tooling)
  2. Accounts service
  3. Ledger service
  4. Messaging integration (relay, RabbitMQ topology, Ledger projection consumer)
  5. Tests, docs, and polish
- Verify files, targets, and configs exist before assuming them.

## Approved stack

- TypeScript + NestJS services.
- Nx monorepo with Bun workspaces. Bun is tooling only (installs/scripts); services run
  on **Node**.
- Each service builds and deploys independently: own Nx `build`/`test`/`lint`/`migrate`
  targets, own Dockerfile, own image. Apps never import other apps; libs never import
  apps.
- PostgreSQL per service; Drizzle ORM via `drizzle-orm/node-postgres` + `pg` (not the
  Bun SQL driver), drizzle-kit SQL migrations.
- RabbitMQ topic exchange `bankflow.events`; transactional outbox; at-least-once
  delivery; consumer dedupe; DLQ.
- Docker Compose: separate Postgres per service, RabbitMQ, both services.
- Testing: **Jest + Supertest**; integration/e2e run against real Postgres and RabbitMQ.
- zod validation at HTTP boundaries; structured JSON logs with correlation IDs.

## Milestone 1 scope

- **Accounts service:** account lifecycle (ACTIVE/FROZEN/CLOSED, opaque `ownerRef`).
- **Ledger service:** double-entry, append-only journal entries/postings; balance and
  posting history.
- Out of scope: customer/auth, transfers/payments, notifications/fraud, multi-currency,
  HA. Ledger publishes `ledger.journal_entry.posted.v1` for future consumers.

## Architecture essentials

- **Database per service**; no cross-service table reads. Ledger projects account state
  from `accounts.account.opened.v1` and `accounts.account.status_changed.v1`.
- **Money:** positive integer minor units; one currency per entry;
  `sum(debits) == sum(credits)`; immutable postings, corrections via reversing entries.
  Enforced in service transactions and Postgres (`CHECK (amount > 0)`, deferred balance
  trigger, `SELECT ... FOR UPDATE` on affected ledger accounts). Customer deposits are
  `LIABILITY` (credit-normal); balance derived from postings.
- **Outbox:** state change + outbox row commit atomically; relay publishes with
  publisher confirms. Never publish directly from a request handler.
- **Events:** envelope has `eventId`, `eventType`, `version`, `aggregateVersion`,
  `correlationId`, `causationId`; routing key
  `<producer>.<aggregate>.<event>.v<version>`. Consumers dedupe on `eventId` in the
  side-effect transaction and ignore stale `aggregateVersion`.
- **Idempotency:** `POST /accounts` and `POST /journal-entries` require
  `Idempotency-Key`; same key + same body returns original response, different body
  returns `IDEMPOTENCY_KEY_CONFLICT`.
- **Consistency:** new accounts are unknown to Ledger until the event is consumed
  (`LEDGER_ACCOUNT_NOT_FOUND`, clients retry); status propagation can lag briefly.
- **Layout:** `apps/accounts-service`, `apps/ledger-service` (each `project.json`,
  `Dockerfile`, `drizzle/`, `src/`), `libs/contracts`, `libs/messaging`,
  `libs/platform`, `infra/docker-compose.yml`, `docs/`.
- API and schema details: `docs/architecture.md` sections 4–6.

## Commands

Not available until scaffolding exists; confirm target names in `project.json`.

```bash
bun install
bunx nx build <app>
bunx nx test <app>
bunx nx test <app> -- --testNamePattern="<name>"
bunx nx lint <app>
bunx nx migrate <app>
docker compose -f infra/docker-compose.yml up --build
```

No formatter/linter is configured yet; do not change formatter config without asking.

## Coding standards

- Follow user global standards and the project's Prettier/ESLint config once it exists;
  never invent conflicting formatting rules.
- TypeScript: `camelCase` variables/functions, `PascalCase` components/classes/types,
  `UPPER_SNAKE_CASE` true constants. Match neighboring file naming conventions.
- Group and order imports consistently; remove unused imports and variables introduced
  or exposed by changes. Prefer dedicated file/search tools over shell commands.
- Follow existing directory layout and module organization; put new code where
  analogous code lives.
- Run the project's formatter on modified files and verify format/lint before finishing;
  report honestly if no formatter exists or a check fails for unrelated reasons.
