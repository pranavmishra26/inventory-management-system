# SDE-1 interview roadmap

Use a disposable database and the commands in the README. For each exercise, predict the final rows before running the test. Then implement the core operation from a blank file and explain one failure case.

| Order | Read first | Reproduce independently |
| --- | --- | --- |
| 1. HTTP boundaries | `src/app.js`, `src/middleware/validate.js`, `src/modules/products/` | Trace a product request through middleware, controller, service and repository. Return 400 for invalid input, 404 for a missing category and 409 for a duplicate SKU. Explain why a database unique constraint still matters after validation. |
| 2. Authentication | `src/middleware/authenticate.js`, `src/modules/users/users.service.js`, `prisma/bootstrap.js`, `tests/auth.test.js` | Verify a signed token and reload the account. Trace two admins who both pass middleware before either demotion commits. Explain why the second actor must be checked again after acquiring the lock. Compare this with the bootstrap race and distinguish 401, 403 and 429. |
| 3. Atomic SQL | `prisma/schema.prisma`, the initial migration, `src/modules/inventory/inventory.repository.js` | Write the composite unique key, additive conflict update and guarded decrement. Starting at 20 units, explain why ten simultaneous deductions of three yield six successes, four conflicts and two units. |
| 4. Order state | `src/modules/orders/orders.service.js`, `orders.repository.js`, `tests/orders.test.js` | Draw every allowed transition. Implement confirm with a conditional update, then cancel under a row lock. Explain why the second movement failing must reverse the first deduction and the status change. Compute totals with decimal snapshots. |
| 5. Concurrency and transfers | `src/modules/inventory/catalogLocks.js`, `inventory.service.js` | Draw A → B and B → A at the same time. Explain the lock cycle if each takes its source first. Order writes by warehouse ID and demonstrate rollback when a destination credit precedes a failed debit. Explain shared catalog locks during deactivation. |
| 6. Retry safety | `src/utils/idempotency.js`, `tests/reliability.test.js`, `frontend/src/Forms.jsx`, `frontend/src/api.js` | Simulate a committed request whose response is lost. Rebuild canonical JSON, scoped locking, the composite key and saved response. Contrast an unchanged retry in the open form with submitting a new operation. Explain why even an eight-byte random order suffix needs a uniqueness constraint and cannot prevent duplicate submissions. |
| 7. Evidence and limits | `tests/receipts.js`, `e2e/inventory.spec.js`, `src/server.js`, `frontend/src/Forms.jsx`, `.github/workflows/ci.yml` | Demonstrate the receipt workload, a failing transaction and a role restriction. Explain request IDs, readiness and shutdown. Name costs of unbounded replay history, in-memory rate limits and offset pagination. |

### Stale edit exercise

Open `src/utils/catalogEdit.js` and `tests/catalog.test.js`. Start two edits with the same `updatedAt`. Disable the record in one form and rename it in the other. Explain why checking the timestamp only during a preliminary read can lose a write, how the conditional update prevents reactivation, and why the next timestamp must advance even within one millisecond. Demonstrate refreshing the form after a 409.

## A short project explanation to practice

Start with the original 48 passing tests. Describe the missing case of concurrent receipts into an absent balance. Explain the observed 135 conflicts in 160 requests, the database-side addition and the repeated run that recorded every unit and movement. Then choose one related failure mode, such as a lost response or a cancellation racing dispatch, and show the test that proves the invariant.

Be precise about the evidence. The 160 requests ran in 20 separate groups of eight. This demonstrates a concurrency regression under that workload. It gives no requests-per-second guarantee. Explain how the historical backfill approximates old prices and how the hosted Compose job checks persistence after recreating containers.
