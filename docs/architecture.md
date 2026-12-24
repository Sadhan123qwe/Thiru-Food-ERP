# Architecture

A **modular monolith**: one Next.js application, one PostgreSQL database.

```mermaid
flowchart TD
    O[Owner web app] --> P
    E[Employee web app, mobile first] --> P
    P[Presentation: src/app pages + src/components] -->|reads| S
    P -->|"writes: fetch /api/*"| R[API layer: src/app/api route handlers]
    R --> G[Authentication, origin check, Zod validation: src/lib/http, src/lib/auth]
    G --> S[Application services: src/modules/*/service.ts]
    S --> D[Domain rules, pure functions: src/domain]
    S --> L[Stock engines: src/services]
    L --> D
    S --> DB[(PostgreSQL via Prisma)]
    L --> DB
```

## Technology

| Concern | Choice | Why |
|---|---|---|
| Web and API | Next.js 16 (App Router), React 19, TypeScript | One deployable unit for UI and API |
| Styling | Tailwind CSS 4, shadcn-style components on Radix, Lucide | Accessible primitives, no heavy UI kit |
| Validation | Zod | One schema per input, shared by API and types |
| Database | PostgreSQL, Prisma 7 (`pg` driver adapter) | Relational integrity, exact `NUMERIC` |
| Authentication | Own database sessions, bcrypt | See below |
| Tests | Vitest, Playwright | Unit, integration on real PostgreSQL, end to end |
| Local database | `embedded-postgres` (development only) | Works without Docker or an installer |

## Layers

| Layer | Location | Rule |
|---|---|---|
| Presentation | `src/app/**/page.tsx`, `src/components` | No business rules. Server components read through services. |
| API | `src/app/api/**/route.ts` | Parse, authorise, call one service function, return JSON. |
| Services | `src/modules/<module>/service.ts` | Own transactions, permissions and audit entries. |
| Stock engines | `src/services` | The only code that writes balances and ledgers. |
| Domain | `src/domain` | Pure functions: units, requirements, reconciliation, state machine. |
| Data access | Prisma client; raw SQL only for row locks and atomic updates | Parameterised everywhere. |

Every service function takes an `Actor` (user, role, employee) and checks it itself, so a page or script cannot bypass authorisation by calling the service directly.

## Inventory consistency

1. Every stock change goes through `applyMaterialMovement` or `applyFinishedGoodsMovement`.
2. These decrease a balance with `UPDATE … WHERE quantity_base >= x`. If no row matches, the whole transaction fails with `INSUFFICIENT_STOCK`. A `CHECK (quantity >= 0)` constraint backs this up.
3. The balance update and the ledger row share one transaction.
4. Each ledger row has a unique `idempotency_key` derived from its source document, so the same document line can never post twice.
5. Document rows are locked with `SELECT … FOR UPDATE` before their status is checked. Posting an already posted document returns it unchanged.
6. Lock order is fixed: plan, order, document, then balances sorted by material. Deadlocks and serialisation failures are retried.
7. Ledgers are append-only, enforced by a database trigger. Corrections are `REVERSAL` rows that point to the original.
8. `npm run db:reconcile` recomputes all balances from the ledger and reports any difference.

Forms also send a client-generated idempotency key when they create a document, so a double tap or network retry returns the first document.

## Authentication and security

- **Sessions**: a random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie. Only its SHA-256 hash is stored. Database sessions were preferred over JWTs because deactivating an employee must take effect immediately.
- **Passwords**: bcrypt, cost 12, at least 8 characters. Five wrong attempts lock the account for five minutes. Unknown usernames take the same time as wrong passwords.
- **CSRF**: `SameSite` plus an `Origin` check on every state-changing request.
- **Authorisation**: role checks in the service layer; employees reach an order only through an active assignment. Someone else's order returns 404, not 403.
- **Errors**: known errors have a code and a readable message. Unknown errors are logged with an id and returned without details.
- **Headers**: content security policy, `X-Frame-Options`, `nosniff`, referrer policy.
- **Audit**: written in the same transaction as the change. Password fields are removed.
- **Exports**: text cells that could be read as spreadsheet formulas are escaped.

## Frontend

Owner screens have menus on both sides of the logo; on small screens they become one **Menu** button. Employee screens are mobile first with a bottom navigation bar and large buttons. The look follows the company logo: its greens, a brush font for headings (Caveat Brush, served by the app itself) and its ring as the progress line. Panels are frosted glass on large screens and nearly solid on phones, where blur is slow. Animations play once and are off for people who ask their device for less motion. Filters live in the URL, so views can be bookmarked and are always computed on the server. No business data is cached.

## Deployment

```mermaid
flowchart LR
    B[Browsers and phones] -->|HTTPS| X[Reverse proxy or hosting platform] --> A[Next.js server] --> P[(PostgreSQL)]
    P --> K[Daily pg_dump, stored off-site]
```

All configuration comes from environment variables (`.env.example`). `prisma migrate deploy` runs before each new version starts. See the README for steps.

## Growing later

- More premises: add a `location_id` to balances and movements; both go through one engine.
- Expiry dates on finished packets: the production order is already the batch of the product and is linked to its raw-material batches.
- Customer sales and accounting: consume `sales_handovers` and `purchases`, which are already immutable once posted.
