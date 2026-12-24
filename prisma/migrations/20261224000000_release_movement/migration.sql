-- On its own: PostgreSQL cannot use a new enum value in the transaction that adds it.
ALTER TYPE "FinishedGoodsMovementType" ADD VALUE 'RELEASE' AFTER 'PRODUCTION_RECEIPT';
