# Requirements

## Business context

Thiru runs a small food-mix business (Murungai Keerai Dosa Mix, Ragi Dosa Mix, Multigrain Dosa Mix and similar products) from one premises. Raw materials, machines, workers, packing and finished packets all share that one physical store. Handwritten production sheets and manual stock counts are replaced by this application.

The system answers ten questions at any moment: what each product needs, how much one packet needs, how much today's plan needs, how much is in the store, how much was issued, consumed, returned and wasted, how many good packets were made, and how many are left to sell.

## Roles and permissions

| Capability | Owner | Employee |
|---|:---:|:---:|
| Dashboard | Business-wide | Own work only |
| Employees, teams, suppliers, raw materials, products, recipes | Manage | – |
| Purchases, batches, stock ledger, stock adjustments | Manage | – |
| Production plans, assignment, material issue | Manage | – |
| View a production order and its ingredient sheet | All | Assigned orders only |
| Start production, submit reports | – | Assigned orders only |
| Review (approve / reject) reports, complete / reopen orders | Yes | – |
| Finished goods, sales handover, reports, audit log, settings | Yes | – |
| Own production history, own password | Yes | Yes |

Every rule is enforced in the service layer. Hiding a menu item is only a convenience.

## Functional requirements

1. **Raw materials** – unlimited, each measured by weight, volume or count, with a low-stock level.
2. **Purchases and batches** – draft, post, cancel. Posting raises stock. Every line becomes a batch with its own quantity, price and expiry date. Cancelling a posted purchase writes reversal movements.
3. **Products and recipes** – versioned recipes. Only drafts can be edited; activating a version archives the previous one.
4. **Daily plan** – several products per plan. Shows each product's requirement and the combined requirement per material, compared with usable store stock. An order goes to one employee, several employees or whole teams.
5. **Material issue** – full or partial, several times per order, from the batch that expires first or from a chosen one.
6. **Production** – employees start an order and submit any number of reports: good and rejected packets, consumed, returned and wasted material.
7. **Review** – the owner approves a report or rejects it with a reason. Approval releases the packets for sale. Rejection reverses all stock effects, and the employee can send a corrected report.
8. **Finished goods** – only good packets are received, exactly once per report. Packets waiting for approval cannot be sold.
9. **Sales handover** – draft, confirm, cancel. Confirming reduces finished stock.
10. **Reports** – fourteen reports, among them material reconciliation and batch tracing, with filters, CSV and Excel export, plus an audit log.

## Business rules decided for this build

| Topic | Decision |
|---|---|
| When stock is posted | Raw material on report **submission**. The packets are held until **approval** and only then can be sold. Rejection reverses everything. |
| Which batch is used | The one that expires first, unless the owner chooses. Expired batches are never issued. |
| Batch of a finished product | The production order. It is linked to the raw-material batches it used. |
| Teams | A team stands for its active members. Changing the team changes its open orders, not closed ones. |
| Correcting a submitted report | The owner rejects it with a reason and the employee submits a new one, linked to the old one. Submitted reports are never edited. |
| Negative stock | Never possible. An override documents a decision to go ahead; it does not create stock. |
| Activating a plan with a shortage | Needs a written reason, stored on the plan. |
| Starting before everything is issued | Needs a written owner exception, stored on the order. |
| Overproduction | Blocked unless the owner authorises a number of extra packets. |
| Issuing more than required | Allowed with a note, for example to cover expected wastage. |
| Completing an order | Always an explicit owner action, after every report is approved or rejected. A reason is required when good packets are below target. |
| Leftover material at completion | The owner says how much was used, returned and wasted. The order cannot be completed while something is unaccounted for. |
| Cancelling an order | Possible until production starts. Issued material must be returned as part of the cancellation. After that, complete it with a shortfall instead. |
| Reopening | Owner only, with a reason, recorded in the audit log. |

## Assumptions

- The business day is `Asia/Kolkata` (configurable through `BUSINESS_TIMEZONE`). Amounts are in rupees.
- Employees sign in with a username, because many have no e-mail address. The owner creates accounts and resets passwords.
- A packet is a whole number. Different packet sizes are different products.
- The purchase rate is per purchase unit and is optional.
- "Available stock" is the store balance without expired batches. The plan also shows how much other open orders still need, so the same stock is not promised twice unnoticed.
- No sample recipes, stock or products are shipped. The owner enters all real data; opening stock is entered as a stock adjustment.

## Out of scope for the MVP

Multiple warehouses, expiry dates of finished packets, choosing the finished batch at a sales handover, barcodes, customer invoicing, POS, accounting and payroll.
