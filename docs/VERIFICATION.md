# Engineering verification

The starting point was the uploaded Git repository at `0860c1a`. The original suite used the original schema and lockfile. The upgrade keeps the controller, service and repository structure. Two migrations extend the database. No production databases or original connection secrets were needed.

## Results

[GitHub Actions run 51098474895](https://github.com/pranavmishra26/inventory-management-system/actions/runs/51098474895) passed on Ubuntu at `56aff73`. Both the integration and Compose jobs completed successfully. Windows testing used Node.js 24.18.0, npm 11.16.0, PostgreSQL 18.6, local Chrome and randomly generated credentials in a separate loopback cluster.

| Check | Evidence |
| --- | --- |
| Original API tests | 48 of 48 passed in four suites. A new expiry test now covers a previously undocumented gap in the assertions. |
| Original first receipts | 20 rounds of eight concurrent requests, one new warehouse per round. Observed 25 HTTP 201 responses, 135 HTTP 409 responses, 25 units and 25 movements. The earlier review saw 139 conflicts. The count depends on scheduling. |
| Fixed first receipts | All 160 returned HTTP 201. The database contained 20 balances of eight plus 160 movements. Repeated in CI. This is a regression workload, with no throughput or latency guarantee. |
| Backend checks | 81 Jest tests passed across nine suites, including database safety and documentation checks. The local coverage run reported 96.41% line and 87.98% branch coverage on the files Jest instrumented. |
| UI checks | Ten Playwright tests passed locally on Chrome and in CI on Chromium. They exercise the built application against a real Express server and PostgreSQL. |
| Installation | Clean install, Prisma Client generation, ESLint, Vite build, fresh migrations and Jest passed on a fresh clone of the branch. |
| Database upgrade | Started from the initial migration and inserted a three-unit legacy order. The forward migrations saved the current catalog price of 17.23. Raising the product price to 300.00 left the saved total at 51.69. Prisma reported no difference between the migrated database and the datamodel. |
| New orders | Browser test created two units at 799.00, changed the catalog price to 999.00 and verified the old and new totals of 1598.00 and 1998.00. |
| HTTP and OpenAPI | The OpenAPI 3.1 parser validated 33 operations. Tests cover liveness, database readiness, a simulated outage, request IDs and Swagger. Schema validation has narrower coverage than testing every response combination. |
| Docker Compose | GitHub Actions built the images, ran migrations, created the first admin and exercised the frontend, documentation, health checks, login, catalog writes, stock changes, transfer, confirmation and cancellation. After removing and recreating containers on the same named volume, the two balances were 6 and 4, the order remained cancelled and all six movements survived. |
| Windows Docker access | The local Compose configuration validated. The Windows session denied access to Docker Desktop's named pipe. The container execution above took place on the GitHub-hosted Linux runner. |

## Where the guarantees are tested

- `tests/inventory.test.js` covers concurrent first receipts, conditional deductions, rollback and permissions. Run `npm run test:receipts` for the separate 160-request reproduction.
- `tests/orders.test.js` covers double confirmation, competing orders, partial failures, restoration, price snapshots, deactivation and cancellation races. Deactivation tests observe three blocked sessions before committing the competing update.
- `tests/reliability.test.js` tests six concurrent copies of each idempotent write, conflicting payloads, independent scopes, opposite transfers, the stock ceiling and rollback when either a movement or the replay insert fails.
- `tests/auth.test.js` and `tests/security.test.js` cover closed registration, hashing, role changes, expiry, bootstrap races, invalid tokens and throttling. Catalog tests retain the duplicate SKU assertion after the adapter changed its error metadata.
- `tests/pagination.test.js` checks server-side search, warehouse filters, pagination metadata and totals independent of the visible page. `tests/database.test.js` and `tests/operations.test.js` cover safety guards and health checks.
- `e2e/inventory.spec.js` includes mobile viewer permissions, staff and admin workflows, stock changes, transfers, history, cancellation and dispatch. A lost-response test allows a receipt to commit, drops its HTTP response and verifies the retry uses the same key with exactly one recorded movement.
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
