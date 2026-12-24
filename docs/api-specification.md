# API specification

JSON over HTTP under `/api`. The web interface uses the same endpoints.

## Conventions

**Permission.** Every endpoint except sign-in, sign-out and health needs the session cookie `fm_session`.
*Owner* endpoints answer employees with 403. *Assigned* endpoints work for the owner's employees only on orders assigned to them; any other order answers 404, so its existence is not revealed.

**Writes.** Browsers must send requests from the app's own address. A foreign `Origin` answers 403.

**Success.** `{ "data": … }`, status 200, or 201 when a record was created. Lists return `{ "rows": […], "total": 42, "page": 1, "pageSize": 20 }` and accept `page` and `pageSize` (at most 100). Invalid filter values are ignored.

**Failure.**

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Please check the highlighted fields.", "fields": { "items.0.quantity": "Must be more than 0." } } }
```

`details` replaces `fields` where a list helps, for example the short materials of `INSUFFICIENT_STOCK`.

| Status | Meaning | Codes |
|---|---|---|
| 400 | Input is malformed | VALIDATION_ERROR, INVALID_JSON |
| 401 | Not signed in, or wrong sign-in details | UNAUTHENTICATED, INVALID_LOGIN |
| 403 | Not allowed | FORBIDDEN |
| 404 | Does not exist, or is not yours | NOT_FOUND |
| 409 | Conflicts with the current state | INSUFFICIENT_STOCK, INVALID_STATUS_CHANGE, ALREADY_EXISTS, … |
| 422 | Breaks a business rule | WASTAGE_REASON_REQUIRED, SHORTFALL_REASON_REQUIRED, … |
| 429 | Too many wrong passwords | TOO_MANY_ATTEMPTS |
| 503 | Busy; nothing was saved, try again | BUSY |
| 500 | Unexpected | INTERNAL_ERROR with a reference that is also in the server log |

**Formats**

| Kind | Rule |
|---|---|
| quantity | String or number, 0 or more, up to 4 decimals. Returned as a string to stay exact |
| money | String or number, up to 2 decimals |
| packets | Whole number |
| date | `YYYY-MM-DD` |
| local time | `YYYY-MM-DDTHH:mm`, in the business's time zone |
| `idempotencyKey` | Optional UUID. Repeating a request with the same key returns the first result |

`?` marks optional fields. All filters are optional.

## Sign-in

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| POST /auth/login | Public | `username`, `password` | `id`, `name`, `username`, `role`; sets the cookie | 401 INVALID_LOGIN, 403 ACCOUNT_INACTIVE, 429 TOO_MANY_ATTEMPTS after 5 wrong passwords (5 minutes) |
| POST /auth/logout | Public | – | – | |
| GET /auth/session | Signed in | – | `name`, `username`, `role` | |
| POST /auth/password | Signed in | `currentPassword`, `newPassword` (8 or more characters) | – | WRONG_PASSWORD |
| GET /health | Public | – | `{ "status": "ok" }`, not wrapped in `data` | 503 when the database is unreachable |

## Settings and units

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /settings | Owner | – | Settings | |
| PATCH /settings | Owner | `businessName`, `address?`, `phone?` | Settings | |
| GET /units | Signed in | – | List of units | |
| POST /units | Owner | `name`, `code`, `dimension` (MASS, VOLUME, COUNT), `conversionFactorToBase` | Unit | ALREADY_EXISTS |
| PATCH /units/:id | Owner | `isActive` | Unit | BASE_UNIT: base units stay active |

## Employees

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /employees | Owner | `q`, `status` | Page of employees | |
| POST /employees | Owner | `fullName`, `employeeCode?`, `phone?`, `address?`, `joiningDate?`, `notes?`, `login?` { `username`, `password` } | Employee | ALREADY_EXISTS |
| GET /employees/:id | Owner | – | Employee | |
| PATCH /employees/:id | Owner | As above without `login`; `employeeCode` required | Employee | ALREADY_EXISTS |
| PATCH /employees/:id/status | Owner | `status` (ACTIVE, INACTIVE) | Employee. INACTIVE also ends all sessions | |
| POST /employees/:id/login | Owner | `username`, `password` | Creates or resets the sign-in and ends all sessions | ALREADY_EXISTS |
| GET /teams | Owner | – | List of teams with members and open orders | |
| POST /teams | Owner | `teamName`, `employeeIds[]`, `notes?`, `isActive?` | Team | ALREADY_EXISTS, EMPLOYEE_INACTIVE |
| GET, PATCH /teams/:id | Owner | As POST | Team; its open orders follow the new members | ALREADY_EXISTS, EMPLOYEE_INACTIVE |

## Suppliers and raw materials

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /suppliers | Owner | `q` | Page of suppliers | |
| POST /suppliers | Owner | `supplierName`, `contactPerson?`, `phone?`, `email?`, `address?`, `notes?`, `isActive?` | Supplier | ALREADY_EXISTS |
| GET, PATCH /suppliers/:id | Owner | As POST | Supplier | |
| GET /raw-materials | Owner | `q`, `category`, `status`, `stock` (NORMAL, LOW, OUT), `sort`, `dir` | Page of materials with stock | |
| POST /raw-materials | Owner | `materialName`, `materialCode?`, `category?`, `description?`, `dimension`, `minimumStock`, `minimumStockUnitId`, `defaultPurchaseUnitId?`, `isActive?` | Material | ALREADY_EXISTS, UNKNOWN_UNIT |
| GET, PATCH /raw-materials/:id | Owner | As POST without `dimension`; `materialCode` required | Material | |
| GET /raw-materials/low-stock | Owner | – | Materials at or below their level | |
| GET /raw-materials/:id/ledger | Owner | `type`, `from`, `to` | Page of movements | |
| POST /raw-materials/:id/adjustments | Owner | `direction` (IN, OUT), `quantity`, `unitId`, `reason` (OPENING_STOCK, STOCK_COUNT, DAMAGED, EXPIRED, OTHER), `batchId?`, `expiryDate?` (for a new batch), `notes?`, `idempotencyKey?` | Material | INSUFFICIENT_STOCK, NOTES_REQUIRED, INVALID_REASON, UNKNOWN_BATCH |
| GET /material-batches | Owner | `q`, `materialId`, `view` (IN_STOCK, SOON, EXPIRED, USED_UP) | Page of batches with what is in the store and in production | |
| GET /material-batches/:id | Owner | – | Batch with movements and `usedIn[]`: the orders that used it | |
| PATCH /material-batches/:id | Owner | `expiryDate?`, `supplierBatchNumber?`, `totalPrice?` (ignored for purchases), `notes?` | Batch | INVALID_EXPIRY |

## Purchases

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /purchases | Owner | `q`, `supplierId`, `status`, `from`, `to` | Page of purchases | |
| POST /purchases | Owner | `supplierId`, `purchaseDate`, `invoiceNumber?`, `notes?`, `items[]` { `rawMaterialId`, `quantity`, `unitId`, `unitPrice?`, `expiryDate?`, `supplierBatchNumber?` }, `post?`, `idempotencyKey?` | Purchase | UNKNOWN_SUPPLIER, UNKNOWN_MATERIAL, UNKNOWN_UNIT |
| GET /purchases/:id | Owner | – | Purchase with items | |
| PATCH /purchases/:id | Owner | As POST without `post` | Purchase | NOT_EDITABLE unless DRAFT |
| POST /purchases/:id/post | Owner | – | Purchase; one batch per line, stock rises once, however often it is called | PURCHASE_CANCELLED |
| POST /purchases/:id/cancel | Owner | `reason` | Purchase; stock is reversed | INSUFFICIENT_STOCK when already used |

## Products and recipes

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /products | Owner | `q`, `status` | Page of products | |
| POST /products | Owner | `productName`, `productCode?`, `category?`, `description?`, `packetSize`, `packetSizeUnitId`, `sellingPrice?`, `status?` | Product | ALREADY_EXISTS |
| GET, PATCH /products/:id | Owner | As POST; `productCode` required | Product | |
| GET /products/:id/recipes | Owner | – | All versions | |
| POST /products/:id/recipes | Owner | `ingredients[]` { `rawMaterialId`, `quantityPerPacket`, `unitId`, `preparationNotes?` }, `preparationInstructions?`, `mixingInstructions?`, `packagingInstructions?`, `yieldPerPacket?`, `yieldUnitId?`, `activate?` | New version | DUPLICATE_INGREDIENT, NO_INGREDIENTS |
| GET /recipes/:id | Owner | – | Version with ingredients | |
| GET /recipes/:id/ingredient-sheet | Owner | – | Same data, for printing | |
| PATCH /recipes/:id | Owner | As POST | Version | RECIPE_FROZEN unless DRAFT |
| POST /recipes/:id/activate | Owner | – | Version; the previous one is archived | NO_INGREDIENTS, RECIPE_ARCHIVED |
| DELETE /recipes/:id | Owner | – | Removes a draft that was never used | RECIPE_FROZEN |

## Production plans

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /production-plans | Owner | `status`, `from`, `to` | Page of plans | |
| POST /production-plans | Owner | `productionDate`, `title?`, `notes?`, `orders[]` { `productId`, `targetPackets`, `priority?`, `instructions?`, `plannedStartAt?`, `plannedEndAt?`, `employeeIds?`, `teamIds?` }, `idempotencyKey?` | Draft plan | NO_ACTIVE_RECIPE, PRODUCT_INACTIVE, EMPLOYEE_INACTIVE, TEAM_INACTIVE, INVALID_TIMES |
| POST /production-plans/preview | Owner | `orders[]` { `productId`, `targetPackets` } | Combined need, stock and shortage per material. Saves nothing | NO_ACTIVE_RECIPE |
| GET /production-plans/:id | Owner | – | Plan with orders and `requirements` | |
| PATCH /production-plans/:id | Owner | As POST | Plan | NOT_EDITABLE unless DRAFT |
| POST /production-plans/:id/activate | Owner | `shortageOverrideReason?` | Plan | INSUFFICIENT_STOCK without a reason, EMPTY_PLAN |
| POST /production-plans/:id/cancel | Owner | `reason` | Plan | PRODUCTION_STARTED |

## Production orders

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /production-orders | Owner | `q`, `status`, `employeeId`, `productId`, `from`, `to`, `view=issue` | Page of orders | |
| POST /production-orders | Owner | `productionPlanId`, the fields of a plan order, `shortageOverrideReason?` | Order added to an open plan | PLAN_CLOSED, INSUFFICIENT_STOCK |
| GET /production-orders/:id | Owner | – | Order with materials, batches used, teams, issues, reports and history | |
| PATCH /production-orders/:id | Owner | `targetPackets`, `priority`, `instructions?`, `plannedStartAt?`, `plannedEndAt?` | Order | TARGET_LOCKED after material was issued |
| POST /production-orders/:id/assign | Owner | `employeeIds[]`, `teamIds[]`, `notes?` | Order; replaces the assignment | EMPLOYEE_INACTIVE, TEAM_INACTIVE |
| GET /production-orders/:id/ingredient-requirements | Owner | – | Per material: required, available, issued, used, returned, wasted, held | |
| POST /production-orders/:id/start | Assigned | – | Order | MATERIALS_NOT_ISSUED |
| POST /production-orders/:id/material-exception | Owner | `reason` | Order may start before full issue | INVALID_STATUS_CHANGE |
| POST /production-orders/:id/overproduction | Owner | `extraPackets`, `reason` | Order | ORDER_CLOSED, ALREADY_PRODUCED below what was already reported |
| POST /production-orders/:id/complete | Owner | `shortfallReason?`, `leftovers[]` { `rawMaterialId`, `consumed?`, `returned?`, `wasted?`, `wastageReason?` } in base units, `heldMaterial?` (RETURN: the rest goes back to the store) | Order | REPORTS_TO_REVIEW, SHORTFALL_REASON_REQUIRED, WASTAGE_REASON_REQUIRED, HELD_MATERIAL while something remains |
| POST /production-orders/:id/reopen | Owner | `reason` | Order | INVALID_STATUS_CHANGE |
| POST /production-orders/:id/cancel | Owner | `reason`, `returnMaterials?` | Order | PRODUCTION_STARTED |
| POST /production-orders/:id/settle-materials | Owner | `items[]` { `rawMaterialId`, `consumed?`, `returned?`, `wasted?` } in base units, `reason`, `idempotencyKey?` | Order | INSUFFICIENT_STOCK above the held quantity, NOTHING_TO_SETTLE |

## Material issues

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /production-orders/:id/material-issues | Owner | – | Issues of the order | |
| POST /production-orders/:id/material-issues | Owner | `items[]` { `rawMaterialId`, `quantity`, `unitId`, `batchId?`, `notes?` }, `notes?`, `post?` (default true), `idempotencyKey?` | Issue | INSUFFICIENT_STOCK, NOT_AN_INGREDIENT, OVER_ISSUE_NOTE when above the recipe without a note, BATCH_EXPIRED, UNKNOWN_BATCH |
| POST /material-issues/:id/post | Owner | – | Issue; posts once | ISSUE_CANCELLED |
| POST /material-issues/:id/cancel | Owner | `reason` | Issue; material is back in the store | INSUFFICIENT_STOCK when already used |

## Employee work and production reports

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /employee/my-orders | Employee | `scope` (open, done) | Assigned orders | |
| GET /employee/my-orders/:id | Assigned | – | Ingredient sheet with batches, own reports, names of colleagues. No prices | |
| GET /production-orders/:id/reports | Owner, assigned | – | Owner: all submitted. Employee: own | |
| POST /production-orders/:id/reports | Assigned | `goodPackets`, `rejectedPackets`, `notes?`, `materials[]` { `rawMaterialId`, `consumed`, `returned`, `wasted`, `wastageReason?`, `notes?` } in base units, `replacesReportId?` (the rejected report it corrects), `submit?`, `idempotencyKey?` | Report. `submit: true` books material and holds the packets | NOT_REJECTED, ALREADY_CORRECTED, EMPTY_REPORT, WASTAGE_REASON_REQUIRED, NOT_STARTED, ORDER_COMPLETED, INSUFFICIENT_STOCK above the held quantity |
| PATCH /production-reports/:id | Its author | As POST | Draft | REPORT_SUBMITTED |
| DELETE /production-reports/:id | Its author | – | Removes a draft | REPORT_SUBMITTED |
| POST /production-reports/:id/submit | Its author | – | Report; posts stock once | |
| POST /production-reports/:id/approve | Owner | `notes?` | Report; its packets are released for sale, once | REPORT_REJECTED |
| POST /production-reports/:id/reject | Owner | `reason` | Report; its stock effect is reversed | ORDER_COMPLETED (reopen first), INSUFFICIENT_STOCK when the packets were handed over |

## Finished goods and sales handover

| Endpoint | Permission | Request | Response | Specific errors |
|---|---|---|---|---|
| GET /finished-goods | Owner | `q` | Available, held for approval, produced, handed over, damaged per product | |
| GET /finished-goods/:productId | Owner | – | Product with available and held packets | |
| GET /finished-goods/:productId/ledger | Owner | `type`, `from`, `to` | Page of movements | |
| POST /finished-goods/:productId/adjustments | Owner | `direction`, `packets`, `reason`, `notes?`, `idempotencyKey?` | Movement | INSUFFICIENT_STOCK, NOTES_REQUIRED |
| GET /sales-handovers | Owner | `q`, `status`, `from`, `to` | Page of handovers | |
| POST /sales-handovers | Owner | `handoverDate`, `receivedBy`, `notes?`, `items[]` { `productId`, `quantityPackets`, `notes?` }, `confirm?`, `idempotencyKey?` | Handover | INSUFFICIENT_STOCK, DUPLICATE_PRODUCT |
| GET, PATCH /sales-handovers/:id | Owner | As POST without `confirm` | Handover | NOT_EDITABLE unless DRAFT |
| POST /sales-handovers/:id/confirm | Owner | – | Handover; stock falls once | INSUFFICIENT_STOCK, HANDOVER_CANCELLED |
| POST /sales-handovers/:id/cancel | Owner | `reason` | Handover; confirmed packets are back in stock | |

## Reports

| Endpoint | Permission | Request | Response |
|---|---|---|---|
| GET /reports/dashboard | Owner | `date` | Figures and lists of the dashboard |
| GET /reports/:report | Owner | `from`, `to`, `productId`, `employeeId`, `materialId`, `status`, `format` (json, csv, xlsx) | Columns, rows and totals, or a file with up to 50,000 rows |

`:report` is one of `production`, `production-orders`, `employee-production`, `product-production`, `inventory`, `batches`, `purchases`, `reconciliation`, `consumption`, `wastage`, `returns`, `finished-goods`, `batch-trace`, `sales-handovers`. Each ignores filters that do not apply to it.
