# Inventory Management System

[![Inventory CI](https://github.com/pranavmishra26/inventory-management-system/actions/workflows/ci.yml/badge.svg?branch=portfolio-verification)](https://github.com/pranavmishra26/inventory-management-system/actions?query=branch%3Aportfolio-verification)

A Node.js API and a small React console for keeping warehouse balances, order status and movement history consistent. The project extends the original Express application. PostgreSQL handles synchronization, uniqueness and rollback. One application process serves the API, Swagger and the built frontend.

**V1 verification** · 84 Jest tests and 13 browser tests passed locally. A separate concurrency check saved 160 units and 160 movements from 160 first receipts. [Read the verification report](docs/VERIFICATION.md) for evidence, dependency overrides and remaining limitations. This is a production-oriented portfolio project with no production operating history.

![Inventory console showing the example opening balances](docs/inventory.png)

## Run locally

Use Node.js 24, npm, PostgreSQL 18 and Prisma 7.10.1 (locked in package.json) for the tested configuration. Run commands from the project root. Use a dedicated empty application database owned by your application role for local development. The role needs schema creation rights to deploy migrations. Keep the test database separate.

1. Run `npm ci` and `npm run prisma:generate`. All client and server packages share one lockfile.
2. Copy `.env.example` to `.env`. Set `DATABASE_URL` to your PostgreSQL connection string. Percent-encode special characters in its password. Set `JWT_SECRET` to a private random value. Generate one locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. The default lifetime is `1h`, and `PORT` defaults to 3000. Leave `POSTGRES_PASSWORD` blank unless using Compose.
3. Run `npm run db:deploy` to apply the versioned migrations. Preserve backups before upgrading any database that contains important data. The initial migration is unchanged. Avoid `db push` because the SQL migrations also install check constraints and backfill old lines.
4. Bootstrap the first administrator as described below. For a local demo, run `npm run db:seed` after bootstrap to create categories, warehouses, products and opening stock. Repeating the seed leaves existing balances alone. It creates no users and refuses production mode.
5. Run `npm run build` followed by `npm start`. Open [the console](http://localhost:3000/). For development, run `npm run dev` and `npm run dev:web` in separate terminals. Vite prints its local URL and proxies API requests to Express. Rebuild before serving frontend changes through Express.

### First administrator

Use a private terminal on a trusted machine. The bootstrap command reads temporary environment variables. Keep the password out of command arguments, source files, logs and permanent configuration. Choose 12 or more characters within bcrypt's 72 UTF-8 byte limit. The optional `ADMIN_NAME` defaults to Administrator.

PowerShell 7 example

```powershell
$env:ADMIN_EMAIL = Read-Host "Administrator email"
$env:ADMIN_PASSWORD = Read-Host "Administrator password" -MaskInput
try {
  npm run admin:bootstrap
} finally {
  Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
}
```

Bash example

```bash
(
  read -r -p "Administrator email " ADMIN_EMAIL
  read -r -s -p "Administrator password " ADMIN_PASSWORD
  echo
  export ADMIN_EMAIL ADMIN_PASSWORD
  npm run admin:bootstrap
)
```

The command serializes competing attempts with a PostgreSQL table lock and refuses to run once an admin exists. An existing user is never silently promoted. Admins create subsequent accounts with `POST /users` in Swagger. Omitted roles default to VIEWER.

**Upgrading an old installation** — the migration does not change existing passwords. If the original demo seed was run, treat its published passwords as compromised. Replace those credentials through trusted database administration before allowing access. Rotate secrets from any shared environment file. No original connection strings or private environment files are needed here.

### Docker Compose for local use

Copy `.env.example` to `.env`. Generate two independent random hex strings with the Node command above and set `JWT_SECRET` and `POSTGRES_PASSWORD`. Compose builds its own connection URL to the private `db` service. The host's `DATABASE_URL` is unused by these containers.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps -a
```

The migration service runs after PostgreSQL becomes healthy. The app starts when that service exits successfully. For first-admin setup, use either prompt example above and substitute this command in place of `npm run admin:bootstrap`.

```sh
docker compose exec -e ADMIN_EMAIL -e ADMIN_PASSWORD app node prisma/bootstrap.js
```

The app runs as the Node user in production mode. Use Swagger or the console to enter catalog data. The sample seed is for the native development setup. The local Compose database uses its initialization role for simplicity. Use separate migration and least-privileged application roles for a real deployment. `docker compose down` stops the services and retains the named database volume. The hosted Compose check rebuilds the images, bootstraps a disposable admin and verifies data after container recreation. See the [successful run](https://github.com/pranavmishra26/inventory-management-system/actions/runs/51098474895).

## API and permissions

Open [Swagger UI](http://localhost:3000/docs/) or [OpenAPI JSON](http://localhost:3000/openapi.json). Adjust the port if configured differently. Execute `POST /auth/login` with email and password. Paste the returned `data.token` into **Authorize**. The browser console keeps its token in memory, so refreshing requires login again.

| Operation | VIEWER | STAFF | ADMIN |
| --- | :---: | :---: | :---: |
| Read categories, products, warehouses and inventory | Yes | Yes | Yes |
| Receive, deduct or transfer stock and read movements | — | Yes | Yes |
| Create, read, confirm, dispatch and cancel orders | — | Yes | Yes |
| Manage catalog and warehouse records | — | — | Yes |
| Create and read users or change another user's role | — | — | Yes |

The server verifies the HS256 token and reloads the user's role on every protected request. A role change takes effect on the next request even for an existing token. The UI determines button visibility from the sign-in response. Sign in again to refresh the displayed role. User administration is available through the API. Public registration is disabled.

Role changes run in a transaction with the same PostgreSQL table lock used by administrator bootstrap. After obtaining the lock, the service checks the acting administrator again. If two admins try to demote each other, the second transaction sees the first demotion and returns 403. Changing your own role returns 409.

### Editing products and warehouses

For `PATCH /products/{id}` and `PATCH /warehouses/{id}`, send the original `updatedAt` from the list or detail response along with at least one change. The console does this automatically. For example, if the record has the timestamp shown below, this request deactivates it.

```json
{ "updatedAt": "2026-12-22T10:15:30.123Z", "active": false }
```

Missing or malformed timestamps return 400. The database updates only a matching version and advances the timestamp by at least one millisecond. On 409 `STALE_EDIT`, close the form, refresh the list and review the latest values before reapplying the change. This prevents an old form from reactivating a record another admin disabled.

- Login allows 10 failed attempts per IP in 15 minutes. Successful sign-ins do not consume the quota. The limiter is in-process and resets on restart. Configure trusted proxy boundaries before running behind a proxy.
- `GET /health` reports process liveness. `GET /health/ready` checks PostgreSQL and returns 503 if unavailable. Readiness checks connectivity only.
- Responses include `X-Request-Id`. JSON logs record requests and lifecycle events without logging request bodies, tokens or connection strings. SIGINT and SIGTERM stop accepting work, drain HTTP connections and disconnect Prisma. A 20-second deadline bounds shutdown.
- The console requests 10 rows at a time and debounces search by 300 ms. The inventory, product, warehouse, order and movement tables support server-side search. Warehouse lists preserve the original unpaged form when both paging parameters are absent. GET `/inventory/summary` returns global counts and an exact unit total as a digit string.
- List endpoints with pagination return `data` and `meta`. Page numbering starts at 1, with 20 entries by default and at most 100 per page. API errors use `error.code`, `error.message` and optional `error.details`.

## Architecture

```mermaid
flowchart LR
    UI[React console] --> HTTP[Express routes]
    API[Swagger or API clients] --> HTTP
    HTTP --> MW[Request ID, JWT, roles and Zod]
    MW --> C[Controllers]
    C --> S[Services and transaction boundaries]
    S --> R[Repositories and catalog locks]
    R --> P[Prisma and parameterized SQL]
    P --> DB[(PostgreSQL)]
    S --> I[Idempotency record]
    I --> P
```

`src/app.js` assembles middleware and routes. `src/server.js` owns startup and shutdown. Each module separates HTTP handling, business rules and data access. Multi-step writes pass one transaction client through every repository involved. SQL is used where the exact database statement or lock matters. `src/openapi.js` derives request schemas from Zod and describes responses and access rules. The React app in `frontend/src` uses fetch and local state.

### Data model

```mermaid
erDiagram
    USER ||--o{ STOCK_MOVEMENT : performs
    USER ||--o{ ORDER_HEADER : creates
    USER ||--o{ IDEMPOTENCY_RECORD : owns
    CATEGORY ||--o{ PRODUCT : groups
    PRODUCT ||--o{ INVENTORY : stocked
    WAREHOUSE ||--o{ INVENTORY : holds
    PRODUCT ||--o{ STOCK_MOVEMENT : tracks
    WAREHOUSE ||--o{ STOCK_MOVEMENT : records
    WAREHOUSE ||--o{ ORDER_HEADER : fulfills
    ORDER_HEADER ||--|{ ORDER_ITEM : contains
    PRODUCT ||--o{ ORDER_ITEM : identifies
    ORDER_HEADER o|--o{ STOCK_MOVEMENT : explains
    USER {
      int id PK
      string email UK
      string role
    }
    PRODUCT {
      int id PK
      string sku UK
      decimal price
      boolean active
    }
    WAREHOUSE {
      int id PK
      boolean active
    }
    INVENTORY {
      int productId FK
      int warehouseId FK
      int quantity
    }
    STOCK_MOVEMENT {
      int id PK
      string type
      int quantity
      int orderId FK
      uuid transferId
    }
    ORDER_HEADER {
      int id PK
      string orderNumber UK
      string status
    }
    ORDER_ITEM {
      int orderId FK
      int productId FK
      int quantity
      decimal unitPrice
    }
    IDEMPOTENCY_RECORD {
      int userId PK,FK
      string operation PK
      string key PK
      string requestHash
      int status
      jsonb body
    }
```

`ORDER_HEADER` denotes the Prisma `Order` model. One balance exists per product and warehouse. A product appears at most once on an order. Movements carry positive quantities with direction encoded in their type. The API appends history and exposes no history edits.

## Transaction rules

**Stock.** An incoming receipt uses a parameterized `INSERT ... ON CONFLICT DO UPDATE`. The conflict branch adds to the stored quantity. A separate read loads related fields before commit. Stock-out uses a conditional decrement where the current balance must cover the request. A zero-row update produces 409. PostgreSQL also checks nonnegative balances and positive movement sizes. Overflow beyond a signed 32-bit balance produces 409 and rolls back the transaction.

**Orders.** Creating a PENDING order reserves nothing. New order numbers use the UTC date and eight random bytes, for example `ORD-20260927-43AEC60D4B7EEC28`. The database still enforces uniqueness. Existing order numbers stay valid.

The service reads current product prices under locks and writes each `DECIMAL(10,2)` unit price. Clients cannot set line prices. Totals are calculated from those snapshots with decimal arithmetic and returned as fixed-point strings. **Prices migrated from the old schema are approximations** using catalog prices at migration time. No historical price source existed.

| Starting state | Action | Result and stock effect |
| --- | --- | --- |
| PENDING | Confirm | CONFIRMED. Deduct all lines or roll back everything. |
| PENDING | Cancel | CANCELLED. No stock change. |
| CONFIRMED | Cancel | CANCELLED. Restore every line and append linked receipts. |
| CONFIRMED | Dispatch | DISPATCHED. No second deduction. |
| CANCELLED or DISPATCHED | Any transition | Reject with 409. |

Confirm and dispatch update only the expected previous status. Cancellation reads the previous status with `FOR UPDATE` before deciding whether to restore stock. The order lock serializes competing transitions. Confirmation may succeed just before cancellation, in which case both operations are valid and the final balance is restored.

**Deactivation.** Order creation, confirmation, incoming receipts and transfers check relevant catalog rows with `FOR SHARE` inside the transaction. Catalog updates must serialize with these checks. An inactive product cannot be transferred because the destination receives it. An inactive source warehouse may ship an active product to an active warehouse. Manual stock-out and cancellation restoration remain possible for inactive records.

**Transfers.** Source and destination must differ. Locks are acquired in ascending product order, then warehouse order. Transfers write the lower warehouse ID first even if it is the destination. Transaction rollback undoes a provisional credit when the later debit fails. Two movements share a UUID with uniqueness per direction. The sample uses local transactions throughout. See PostgreSQL's [row locking](https://www.postgresql.org/docs/18/explicit-locking.html) and [Read Committed behavior](https://www.postgresql.org/docs/18/transaction-iso.html).

**Retries.** Supply a new `Idempotency-Key` per logical request on `POST /stock/in`, `/stock/out`, `/stock/transfer` and `/orders`. Keep the same key on retry. Keys are optional for compatibility. Without a key, each accepted call is a new operation.

1. Validate input, sort object keys recursively, preserve array order and hash the JSON with SHA-256.
2. Acquire a transaction-scoped PostgreSQL advisory lock for the user, operation and key. Even an absent record has a lock target. A hash collision can delay unrelated work. Lookup still uses the full composite primary key.
3. Under Read Committed, a waiting caller reads the committed response in its next statement. An identical payload replays the saved 201 and JSON, including original balances. Different validated input returns 409.
4. For a new request, commit the successful body and status in the business transaction. Failure rolls back both.

If a response is lost, the write may already have committed. Retry unchanged in the same open dialog to reuse its key. Before submitting a new operation, check Movements for stock changes or Orders for a new order. Changing the submitted payload, reopening the form or reloading the page starts a new request with a new key.

## Reproduce the checks

Create a **disposable database** such as `inventory_test`. Copy `.env.test.example` to `.env.test` and set `TEST_DATABASE_URL`. Use a direct PostgreSQL URL with a simple name ending in `_test` and no query or fragment. Leave `NODE_ENV` unset or set it to `test`. The test runner generates an ephemeral signing secret and replaces the application URL. Never use an application database for tests.

```sh
npm run lint
npm run build
npm run test:db
npm test
npm run test:receipts
npx playwright install chromium
npm run test:e2e
```

Jest, the receipt check and Playwright each truncate the configured test database. Run these suites sequentially. Playwright starts its own loopback Express server and requires a built frontend. To use installed Chrome instead of downloading Chromium, set `$env:PLAYWRIGHT_CHANNEL = "chrome"` in PowerShell before `npm run test:e2e`. The reset checks the actual connected database on the same transaction before truncating. The dedicated receipt check issues 20 rounds of eight simultaneous requests to previously unused pairs. It asserts 20 balances of eight, plus 160 movements.

GitHub Actions provisions PostgreSQL and runs installation, generation, lint, build, migrations, Jest, concurrent receipts and Playwright. A separate job verifies Docker Compose and database persistence. See [verification and limitations](docs/VERIFICATION.md) and the [SDE-1 study guide](docs/INTERVIEW.md).

## Scope and trade-offs

- A single warehouse fulfills an order. Prices have no tax or currency conversion model. A pending order can become unfulfillable.
- Tables use offset pagination. Rapid writes can shift rows between requests. Warehouse selectors and category choices still load their reference lists. Product selectors use paged search.
- Replay records contain response data, including actor details. They have no automatic expiry. Restrict database access and plan retention before real use.
- Tokens expire without a refresh or revocation service. Deploy behind HTTPS with restricted database access, managed secrets and backups. No load capacity or availability target was established.

![Order states and saved prices](docs/orders.png)

[Mobile inventory screenshot](docs/mobile.png) · [MIT license](LICENSE)
