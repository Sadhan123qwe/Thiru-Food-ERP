# Implementation plan

## Phases and dependencies

| # | Phase | Depends on |
|---|---|---|
| 1 | Schema, migrations, integrity rules, seed, owner setup | – |
| 2 | Domain functions and their unit tests | – |
| 3 | Authentication, authorisation, API conventions | 1 |
| 4 | Employees, suppliers, units, raw materials, products, recipes | 1, 3 |
| 5 | Stock engine, purchases, ledger, adjustments | 2, 4 |
| 6 | Plans, orders, snapshots, assignment, material issue | 5 |
| 7 | Employee interface, production reports, review | 6 |
| 8 | Finished goods, sales handover | 7 |
| 9 | Dashboard, reports, exports, audit log | 5–8 |
| 10 | Integration and end-to-end tests, documentation, final verification | all |
| 11 | Corrections by the owner: packets held until approval, purchase batches, teams, full material reconciliation | 5–9 |

## Status

All phases are implemented.

## Testing checklist

Unit and integration tests: `npm test`. Browser tests: `npm run build`, then `npm run test:e2e`.

- [x] Unit: conversions, requirements, shortages, remaining packets, reconciliation, status transitions, input validation (`tests/unit`)
- [x] Integration: every stock-changing operation, both directions (`inventory`, `planning`, `production`)
- [x] Integration: duplicate posting, repeated idempotency key, concurrent posting
- [x] Integration: batches (first to expire, chosen, expired, several per issue), teams, held and released packets, corrected reports, settling at completion
- [x] Upgrade of an existing database to batches: balances and movements unchanged
- [x] Integration: rollback leaves no partial stock change
- [x] Integration: employee is refused on every owner function and on other employees' orders (`access`)
- [x] Integration: all reports, exports and dashboard figures against a known production day (`reports`)
- [x] End to end: the complete business day, with stock checked at each stage (`tests/e2e/production-day.spec.ts`)
- [x] All owner and employee screens at phone width (375 px) without sideways scrolling
- [x] First-time installation from an empty folder, backup and restore, owner password recovery (checked by hand)
- [x] Standalone build without a database, as the Docker image uses it
- [ ] Docker image and compose file: written, but not yet run, because Docker was not available
- [ ] Printouts checked on a real printer
- [ ] Trial day with the owner and one employee on their own phones

## Deployment checklist

- [ ] `DATABASE_URL` points to a dedicated database and user
- [ ] `APP_URL` set, HTTPS in place, `COOKIE_SECURE=true`
- [ ] `npm ci`, `npm run db:migrate`, `npm run db:seed`, `npm run build`
- [ ] `npm run setup:owner` run once, strong password chosen
- [ ] Daily backup scheduled and one restore rehearsed
- [ ] `npm run db:reconcile` reports no differences
