# Business workflows

## Overview

```mermaid
flowchart LR
    A[Purchase] --> B[Store stock]
    R[Recipe] --> C[Daily plan]
    B --> C --> D[Issue material] --> E[Employee production] --> F[Report]
    F --> V[Owner approves] --> G[Finished goods] --> H[Sales handover]
    V -. rejects .-> E
    F -->|returns| B
```

## Raw-material purchase

```mermaid
sequenceDiagram
    actor Owner
    participant API
    participant DB
    Owner->>API: Save purchase (draft)
    API->>DB: Purchase and items, no stock change
    Owner->>API: Post purchase
    API->>DB: Lock purchase, check DRAFT
    loop each item
        API->>DB: New batch with quantity, price, expiry date
        API->>DB: STORE balance + quantity, PURCHASE movement
    end
    API->>DB: Status POSTED, audit entry, commit
    Note over Owner,DB: Cancelling a posted purchase writes REVERSAL rows.<br/>It is refused if the stock has already been used.
```

### Batches

Every purchase line becomes its own batch (`BAT-2026-0001`) with its quantity, price, expiry date and the supplier's batch number. Opening stock and count differences get a batch too, so no material is without one.

- Material is taken from the batch that expires first. The owner can choose another batch when issuing.
- A batch may be used up to and including its expiry date. After that it cannot be issued; it stays in the store until it is removed with *Adjust stock*.
- Expired stock does not count for "low stock" and for the shortage check of a plan.
- What comes back from production goes back to the batch it came from.
- The production order is the batch of the finished product. The order page lists the raw-material batches in it, and a batch page lists every product it went into.

## Recipe creation

```mermaid
flowchart TD
    A[New version, or copy of an existing one] --> B[DRAFT: edit ingredients and instructions]
    B --> C{At least one ingredient?}
    C -- no --> B
    C -- yes --> D[Activate]
    D --> E[Previous active version is archived]
    D --> F[Version is frozen; used by new plans]
    F --> G[Change needed: create a new version]
    G --> B
```

Existing orders keep the version and the ingredient quantities they were planned with.

## Daily production plan

```mermaid
flowchart TD
    A[Pick a date, add products and target packets] --> B[Snapshot active recipe per product]
    B --> C[Required = per packet × target]
    C --> D[Combine per material across the plan]
    D --> E{Shortage against store stock?}
    E -- no --> F[Activate: orders become PLANNED]
    E -- yes --> G[Buy more, lower the target, or write an override reason]
    G --> F
    F --> H[Assign: one employee, several employees, or teams]
```

Putting a team on an order assigns every active member. When the members of a team change, its open orders follow; closed orders keep the people who worked on them. Each member sends their own reports and sees the names of the others, but not their reports.

## Material allocation

```mermaid
sequenceDiagram
    actor Owner
    participant API
    participant DB
    Owner->>API: Issue quantities for an order
    API->>DB: Lock order
    loop each material, in fixed order
        API->>DB: Pick batches: chosen one, or first to expire
        API->>DB: STORE − quantity (only if enough)
        API->>DB: PRODUCTION(order) + quantity
        API->>DB: ISSUE_TO_PRODUCTION movement
    end
    alt every ingredient fully issued, or exception authorised
        API->>DB: Order PLANNED to MATERIALS_ISSUED
    end
    API->>DB: Commit
```

## Employee production

```mermaid
sequenceDiagram
    actor Employee
    actor Owner
    participant API
    participant DB
    Employee->>API: Start production
    API->>DB: Check assignment and status, record start time
    Employee->>API: Submit report
    API->>DB: Lock order, validate packets and material
    API->>DB: CONSUMPTION, RETURN and WASTAGE movements
    API->>DB: PRODUCTION_RECEIPT: good packets HELD for review
    API->>DB: Update order totals and status, commit
    alt Owner approves
        Owner->>API: Approve
        API->>DB: RELEASE: packets HELD to AVAILABLE
    else Owner rejects
        Owner->>API: Reject with reason
        API->>DB: REVERSAL of every movement of that report
        Employee->>API: Send a corrected report
    end
```

| Report | Raw material | Finished packets |
|---|---|---|
| Draft | No change | No change |
| Submitted | Used, returned and wasted quantities are booked | Held for review, not for sale |
| Approved | No further change | Released for sale |
| Rejected | Booked quantities are reversed | Held packets are removed |
| Corrected | The new report is booked instead | Held for review again |

A rejected report can be corrected once, by the employee who sent it. The new report is linked to the old one.

A report is an increment. An order's totals are the sum of its submitted and approved reports, whichever employee sent them.

## Material reconciliation

For each order and material: **Allocated = Used + Returned + Wasted + Remaining in production**. The order page shows this for every ingredient and every batch, and the report *Material reconciliation* for all orders. An order can only be completed when nothing remains.

```mermaid
flowchart TD
    A[Order finished] --> R{All reports approved or rejected?}
    R -- no --> S[Review them first] --> R
    R -- yes --> B{Material remaining?}
    B -- no --> C[Complete order]
    B -- yes --> D[Say what was used, returned and wasted. Suggested from the recipe]
    D --> E{Adds up to 0 remaining?}
    E -- no --> D
    E -- yes --> C
```

## Production order status

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PLANNED
    DRAFT --> CANCELLED
    PLANNED --> MATERIALS_ISSUED
    PLANNED --> CANCELLED
    MATERIALS_ISSUED --> IN_PROGRESS
    MATERIALS_ISSUED --> PLANNED: issue cancelled
    MATERIALS_ISSUED --> CANCELLED: material returned
    IN_PROGRESS --> PARTIALLY_COMPLETED
    IN_PROGRESS --> COMPLETED
    PARTIALLY_COMPLETED --> IN_PROGRESS
    PARTIALLY_COMPLETED --> COMPLETED
    COMPLETED --> PARTIALLY_COMPLETED: reopened by owner
    COMPLETED --> IN_PROGRESS: reopened by owner
    COMPLETED --> [*]
    CANCELLED --> [*]
```

Compared with the original brief, the transitions out of `MATERIALS_ISSUED` to `PLANNED` and `CANCELLED` were added. Without them, an order whose material was issued by mistake could never be undone.

## Finished-goods receipt

Good packets of a submitted report are received in the same transaction as the material consumption, with the key `report:<id>:receipt`. Resubmitting or retrying cannot add them again. They are held until the owner approves the report. Only then can they be handed over to sales. Rejected packets are counted on the order and never enter stock.

## Sales handover

```mermaid
sequenceDiagram
    actor Owner
    participant API
    participant DB
    Owner->>API: Create handover (products, packets, receiver)
    Owner->>API: Confirm
    API->>DB: Lock handover, check DRAFT
    loop each product
        API->>DB: Approved stock − packets (only if enough)
        API->>DB: SALES_HANDOVER movement
    end
    API->>DB: Status CONFIRMED, commit
    Note over Owner,DB: Cancelling a confirmed handover adds the packets back through REVERSAL rows.
```
