# Inventory V1 verification

## Feature freeze on main

The conflict check produced the same Git tree as the verified branch at [`2093a58`](https://github.com/pranavmishra26/inventory-management-system/commit/2093a58db7022018a172970a699c2a09a722f885). A fast-forward from `0860c1a` preserved all 20 commits. The README badge now tracks [Inventory CI on main](https://github.com/pranavmishra26/inventory-management-system/actions/workflows/ci.yml?query=branch%3Amain). Only the README and this report changed after the freeze.

| Revision | GitHub Actions evidence |
| --- | --- |
| Verified branch · `2093a58` | [Run 51250779382](https://github.com/pranavmishra26/inventory-management-system/actions/runs/51250779382) passed both the integration and Docker Compose jobs. |
| Merged main with updated badge · `c70f206` | [Run 51252409767](https://github.com/pranavmishra26/inventory-management-system/actions/runs/51252409767) passed both jobs. All 84 backend tests across nine suites and all 13 Chromium tests passed. The 160 receipts returned HTTP 201 and produced 160 units and 160 movements. The Compose job verified saved data after recreating the containers. |

The [main workflow history](https://github.com/pranavmishra26/inventory-management-system/actions/workflows/ci.yml?query=branch%3Amain) also records the separate run for the commit that adds this report.

## Test environment

The starting point was the uploaded Git repository at `0860c1a`. The original suite used the original schema and lockfile. The upgrade keeps the controller, service and repository structure. Two migrations extend the database. No production databases or original connection secrets were needed.

Windows testing used Node.js 24.18.0, npm 11.16.0, PostgreSQL 18.6, local Chrome and randomly generated credentials in a separate loopback cluster. [Run 51099905909](https://github.com/pranavmishra26/inventory-management-system/actions/runs/51099905909) is the pre-maintenance baseline at `766c0a8`.

## Results

| Check | Evidence |
| --- | --- |
| Original API tests | 48 of 48 passed in four suites. A new expiry test now covers a previously undocumented gap in the assertions. |
| Original first receipts | 20 rounds of eight concurrent requests, one new warehouse per round. Observed 25 HTTP 201 responses, 135 HTTP 409 responses, 25 units and 25 movements. The earlier review saw 139 conflicts. The count depends on scheduling. |
| Fixed first receipts | All 160 returned HTTP 201. The database contained 20 balances of eight plus 160 movements. Repeated in CI. This is a regression workload, with no throughput or latency guarantee. |
| Backend checks | All 84 Jest tests passed across nine suites on the V1 maintenance code at `c41eb90`. The suite includes the previous 81 cases plus reciprocal demotion and two concurrent edit regressions. ESLint, the Vite build and migrations into a fresh test database passed. |
| UI checks | All 13 Playwright tests passed on local Chrome with the built application, Express and PostgreSQL. An initial failure exposed a warehouse refresh that retained the previous page of data. Clearing the catalog before reload fixed it. |
| Installation | Clean install, Prisma Client generation, ESLint, Vite build, fresh migrations and Jest passed on a fresh clone of the branch. |
| Database upgrade | Started from the initial migration and inserted a three-unit legacy order. The forward migrations saved the current catalog price of 17.23. Raising the product price to 300.00 left the saved total at 51.69. Prisma reported no difference between the migrated database and the datamodel. |
| New orders | Browser test created two units at 799.00, changed the catalog price to 999.00 and verified the old and new totals of 1598.00 and 1998.00. |
| HTTP and OpenAPI | The OpenAPI 3.1 parser validated 33 operations. Tests check the required update timestamps, conflict descriptions, role-change authorization response and new order number example. Schema validation has narrower coverage than testing every response combination. |
| Docker Compose | GitHub Actions built the images, ran migrations, created the first admin and exercised the frontend, documentation, health checks, login, catalog writes, stock changes, transfer, confirmation and cancellation. After removing and recreating containers on the same named volume, the two balances were 6 and 4, the order remained cancelled and all six movements survived. |
| Windows Docker access | The local Compose configuration validated. The Windows session denied access to Docker Desktop's named pipe. The container execution above took place on the GitHub-hosted Linux runner. |

## V1 maintenance regressions

- **Administrator demotions.** Two authenticated administrator snapshots enter the role service concurrently. The transactions share the bootstrap lock. One demotion commits, the other fails with 403, and exactly one administrator remains. The lock briefly serializes writes to the users table.
- **Catalog edits.** Two HTTP requests using one product or warehouse version produce one 200 and one 409. Stale forms cannot reverse deactivation. The tests also reject missing, malformed or timestamp-only input and verify saving after a refresh. API clients must send the original `updatedAt` for both PATCH routes.
- **Order numbers.** Newly generated numbers contain 16 uppercase hex digits after the date. The existing database uniqueness constraint remains in place. No rows were renumbered and no migration was needed.

## Where the guarantees are tested

- `tests/inventory.test.js` covers concurrent first receipts, conditional deductions, rollback and permissions. Run `npm run test:receipts` for the separate 160-request reproduction.
- `tests/orders.test.js` covers double confirmation, competing orders, partial failures, restoration, price snapshots, deactivation and cancellation races. Deactivation tests observe three blocked sessions before committing the competing update.
- `tests/reliability.test.js` tests six concurrent copies of each idempotent write, conflicting payloads, independent scopes, opposite transfers, the stock ceiling and rollback when either a movement or the replay insert fails.
- `tests/auth.test.js` and `tests/security.test.js` cover closed registration, hashing, role changes, expiry, bootstrap races, invalid tokens and throttling. Catalog tests retain the duplicate SKU assertion after the adapter changed its error metadata.
- `tests/pagination.test.js` checks server-side search, warehouse filters, pagination metadata and totals independent of the visible page. `tests/database.test.js` and `tests/operations.test.js` cover safety guards and health checks.
- `e2e/inventory.spec.js` covers mobile viewer permissions, staff and admin workflows, stale edits, transfers, cancellation and dispatch. It drops responses after a receipt and an order commit, checks the recovery warnings, then verifies identical keys and exactly one movement or order after retry. Closing the dialog discards the key.
- `tests/compose-smoke.js` runs in CI against the short-lived Compose project before and after container recreation. Its setup phase expects a fresh database.

## Dependency audit and trade-offs

The original npm audit reported 27 affected packages. After the first compatible updates, the developer install still reported four high and 18 moderate findings. These counts included parent packages. The follow-up upgraded the Prisma CLI, client and adapter together to 7.10.1 and regenerated the lockfile from a clean directory.

| Command | Critical | High | Moderate | Low |
| --- | ---: | ---: | ---: | ---: |
| `npm audit` | 0 | 0 | 0 | 0 |
| `npm audit --omit=dev` | 0 | 0 | 0 | 0 |
| `npm audit --omit=dev --omit=optional` | 0 | 0 | 0 | 0 |

- **Prisma 7.** The database URL moved to `prisma.config.js`. The existing JavaScript client generator preserves the CommonJS application. The application uses PostgreSQL exclusively. Scoped npm overrides update Effect in Prisma configuration to 3.22.6 and the CLI's transitive MySQL driver to 3.27.0. Prisma 7 also brought a patched deepmerge-ts.
- **Jest.** Targeted overrides select glob 14.0.9 for the relevant Jest and test-exclude consumers and minimatch 11.0.21 for test-exclude. These cross the declared version ranges of some tools. The dependency tree, regular test run and coverage run were checked. Revisit the overrides when upstream releases include patched versions to reduce long-term maintenance.
- **PostgreSQL.** The pool explicitly opts into pipelining with pg 8.23.1. Prisma can issue sibling relation reads without relying on the driver's deprecated query queue. The previous warning did not occur in the final runs. This pool is intended for ordinary requests, not long-lived cursor queries.
- **Build notices.** Vite reports ignored Lucide `use client` directives in the browser-only bundle. Browser tests exercise the resulting UI. npm can also report package lifecycle script review notices.

Advisory databases change. Rerun these commands after lockfile changes. A clean npm audit does not cover container operating system packages or establish production security. The historical price backfill remains approximate wherever authoritative records were unavailable.
