# BankFlow Architecture — Simple Terms

A plain-language companion to `docs/architecture.md`. Each section explains one
concept on its own.

## 1. Two services, two jobs

BankFlow starts with two small applications.

- The **Accounts service** is the front desk. It knows which accounts exist, who owns
  each one, and whether it is open, frozen, or closed.
- The **Ledger service** is the bookkeeper. It records where money is and every change
  to it.

The front desk never counts money, and the bookkeeper never decides whether an account
is allowed to exist.

## 2. Each service has its own private database

The Accounts service has one database and the Ledger has another. Neither can look
inside the other's.

If the Ledger needs to know something about an account, it has to be told through an
official message. This stops one service's internal changes from quietly breaking the
other.

## 3. Double-entry bookkeeping

Money never appears or disappears in the Ledger. It only moves.

Every movement is a **journal entry** with at least two lines: the same amount comes
out of one account and goes into another. If the two sides do not match exactly, the
entry is refused. That is how the books stay honest.

## 4. Whole cents, and history is never erased

Balances are stored as whole numbers of the smallest currency unit (like cents), not
as decimals, because decimals can pick up rounding errors.

Entries are only ever added, never edited or deleted. To fix a mistake, you write a new
entry that does the reverse of the old one. The mistake stays visible, which is exactly
what an auditor wants.

## 5. Idempotency keys stop accidental duplicates

Every request that creates something carries a unique key, like a receipt number.

If the same request arrives twice — because a user double-clicked or a network retry
happened — the service recognizes the key and returns the first result instead of
creating a second account or posting the money twice.

## 6. The outbox pattern makes announcements reliable

When a service changes something, it saves the change and a note saying "announce this"
in its own database at the same moment. A small background worker later delivers that
note to RabbitMQ (the message queue) and marks it delivered.

So a change can never happen without an announcement being queued, and a rolled-back
change is never announced. If the worker crashes after sending, the note may be sent
twice, so receivers must cope with duplicates.

## 7. Consumers ignore duplicates and out-of-date news

Each message has a unique ID, so a receiving service can remember "I already handled
this one" and skip it.

Each message also carries a version number for the thing it describes. If a message is
older than what the service already knows, it is ignored. This makes repeated or
out-of-order deliveries harmless.

## 8. "Eventually consistent" means one service learns slightly later

When an account is opened, Accounts tells the Ledger through the queue. The Ledger
creates its matching bookkeeping account when the message arrives — usually almost
instantly, but not at the same moment.

Until then, the Ledger does not know the new account exists and will refuse a posting
to it, which can simply be retried. The design accepts this tiny delay so the two
services do not have to wait on each other.

## 9. One repository, but independent builds

Both services live in one project folder so it is easy to work on them together. Yet
each one builds and ships as its own separate piece, with its own Docker image.

The only shared code is a small set of agreed message and API formats — like a shared
vocabulary, not shared machinery.

## 10. Real infrastructure in tests

Tests use Jest and Supertest to call the services the way a real client would.

The important ones run against a real Postgres database and a real RabbitMQ rather
than pretend versions, because the rules we care about — balanced books, reliable
messages — only prove themselves on the real thing.
