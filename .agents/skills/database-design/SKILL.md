---
name: database-design
description: Schema, indexes, constraints and transactions (資料庫設計). No live access or migrations.
---

# Design from access patterns and invariants

1. Establish the storage engine and version from scoped evidence, or qualify
   engine-specific advice. Inspect local models, migrations and actual query
   shapes. Label assumptions about cardinality, skew, reads and writes.
2. Map each invariant to a key, constraint, atomic operation or transaction.
   Decide how missing values, uniqueness, ownership and deletion behave.
   Walk through two concurrent writers and a retry after an uncertain commit;
   explain which anomaly the proposed isolation or constraint prevents.
3. Derive candidate indexes from filters, joins, sort order and pagination.
   Compare existing indexes and account for maintenance, storage and write
   cost. State the expected plan change and how to check it with synthetic
   data; never claim index use from schema alone.
4. For existing data consider duplicates, invalid rows, backfill ordering,
   lock duration and old-reader compatibility. Flag irreversible steps and
   hand staged cutovers to migration-planning.
5. Return a schema sketch, example operations, trade-offs and invariant tests.
   Advice is read-only. Explicit local schema edits do not authorize connecting
   to a live database, running migrations or changing stored data.
