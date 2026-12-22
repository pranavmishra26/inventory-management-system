# Implementation and verification report

## What changed

The upgrade preserves the Express controller, service and repository structure, PostgreSQL database and original migration. Two forward migrations add price snapshots, cancellation, linked transfers and idempotency records. New writes share transaction clients, and the database arbitrates concurrent updates. Admin provisioning replaces open registration. The React interface, Swagger, CI and Compose all use the same API.

## Evidence from local runs

The starting point was the uploaded repository at `0860c1a`. Its tracked files were clean. The ZIP also contained a private environment file and installed modules. Neither was used. Tests ran on loopback with newly generated credentials in a separate PostgreSQL 18.6 cluster. The host was Windows with Node.js 24.18.0 and npm 11.16.0. The original suite ran against the original lockfile and schema.

| Check | Observed result |
| --- | --- |
| Original Jest and Supertest suite | 48 of 48 passed in four suites. The prior README mentioned expiry, but no dedicated expiry test existed. |
| Baseline first receipts | 20 rounds × 8 requests, new warehouse each round. 25 HTTP 201, 135 HTTP 409, 25 units, 25 movements. The prior review reported 139 conflicts. Scheduling affects this count. |
| Same workload after the fix and again on the final source | 160 HTTP 201, no conflicts, 20 balances of eight, 160 movements. Reproduce with `npm run test:receipts`. |
| Final Jest run | 78 of 78 passed in eight suites, 56.735 seconds. Includes guard and operations checks. All database integration tests used PostgreSQL. |
| Installation and build | Clean `npm ci`, Prisma generation, ESLint and Vite production build passed. |
| Migration verification | Applied all three migrations on fresh databases. Prisma validation passed. Comparing the migrated database to the datamodel reported no difference. |
| Upgrade with existing data | Applied the initial migration, inserted an order for three units and applied the forward migrations. A catalog price of 17.23 backfilled the line. After changing the product to 300.00, the saved price stayed 17.23 and the total stayed 51.69. |
| Bootstrap and seed | One admin created. Two successive seed runs added six opening balances, then zero. Concurrent bootstrap test admitted one administrator. |
| API documentation | Swagger UI returned 200. The OpenAPI 3.1 document passed parser validation with 32 operations. Shape validation does not prove every runtime response matches the contract. |
| Browser checks | A local headless Chrome run against Express covered login, dashboard, receipt, issue, transfer, new orders, confirm, cancel, dispatch, history, product and warehouse creation and logout. Checked the mobile layout at 390 × 844. Vite proxy login and role-specific controls passed for ADMIN, STAFF and VIEWER. Screenshots show synthetic data. These were one-off browser checks, separate from Jest. |
| Runtime package set | After `npm prune --omit=dev --omit=optional --ignore-scripts`, the generated Prisma client remained available. The homepage, readiness, Swagger, OpenAPI, login and authenticated inventory worked with production settings. A simulated SIGTERM reached the draining and stopped log events. |
| Containers and CI | `docker compose config --quiet` passed with ephemeral values. Docker Desktop could not start the local engine. The Linux image build, service startup, container networking and hosted Actions run remain unverified. No remote push occurred. |

### Correctness checks worth repeating

- `tests/inventory.test.js` exercises first receipts with different quantities, concurrent deductions, failure to record a movement, permission boundaries and history.
- `tests/orders.test.js` exercises double confirmation, competing orders, partial failures, decimal prices, restoration failures, deactivation and cancellation races. The deactivation tests observe three waiting sessions through PostgreSQL before allowing the update to commit. The database role must be able to inspect its own sessions.
- `tests/reliability.test.js` races six requests per idempotent operation, changes payloads, checks separate user and endpoint scopes and injects failure at the second transfer movement. A record insert that exceeds the database column length also proves that the preceding business write rolls back.
- `tests/auth.test.js` moves the original registration assertions to the admin-only API. `tests/security.test.js` covers closed registration, controlled provisioning, expiry, orphaned tokens and throttling. `tests/catalog.test.js` retains catalog coverage.
- `tests/database.test.js` checks URL restrictions, environment refusal and unexpected connection names. `tests/operations.test.js` covers health, request IDs and API documentation.

## Dependency review

The original npm audit reported 27 affected packages, including one critical, six high and 20 moderate. Compatible updates removed the critical finding and refreshed Express, Zod, body parsing, query parsing and other transitive packages. No forced upgrades or security overrides were used.

| Final audit scope | Critical | High | Moderate |
| --- | ---: | ---: | ---: |
| `npm audit` | 0 | 4 | 18 |
| `npm audit --omit=dev` | 0 | 4 | 0 |
| `npm audit --omit=dev --omit=optional` | 0 | 0 | 0 |

These are affected-package counts, including parent packages. They do not count distinct exploitable HTTP routes. The last row describes the package selection used for the final application image. The build, migration service and ordinary developer install still have findings.

- **Prisma CLI configuration.** Prisma 6.19.3 pins `deepmerge-ts` 7.1.5 and `effect` 3.21.0. npm flagged [recursive merge stack exhaustion](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) and [regex denial of service during schema construction](https://github.com/advisories/GHSA-7589-6fvf-x4pw). The CLI is an optional peer of Prisma Client, so omitting development packages alone still reports it. The app does not accept Prisma configurations or schema definitions over HTTP. Run migrations only from trusted source and review changes before CI. npm proposed a Prisma 7 migration, which requires a coordinated CLI, client, generator and adapter review.
- **Jest tooling.** npm flagged `glob` [cancellation](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) and [pattern expansion](https://github.com/advisories/GHSA-qxr8-q827-836c), plus `minimatch` [pattern amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [escaping behavior](https://github.com/advisories/GHSA-c859-jr93-m5j4). Pathological patterns can increase file traversal or resource use. Use trusted test patterns. npm proposed moving Jest backward outside the declared range. Recheck with future compatible releases.
- The adapter emitted a node-postgres warning about overlapping calls on one client during relational queries. The trace passed through Prisma's transaction adapter. The tests passed on pg 8.23.1. Recheck the adapter before adopting pg 9. The Vite build also warned about ignored Lucide `use client` directives in a browser-only bundle.

Audit databases change. Rerun the three audit commands when evaluating the project. These results establish local correctness for the listed cases. They do not establish production throughput, high availability, penetration-test coverage or security certification.
