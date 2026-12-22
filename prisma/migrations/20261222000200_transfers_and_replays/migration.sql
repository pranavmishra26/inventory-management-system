BEGIN;
ALTER TABLE stock_movements ADD COLUMN "transferId" UUID,
  ADD CONSTRAINT movement_one_origin CHECK ("transferId" IS NULL OR "orderId" IS NULL);
CREATE UNIQUE INDEX "stock_movements_transferId_type_key" ON stock_movements("transferId",type);

CREATE TABLE idempotency_records (
  "userId" INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  operation VARCHAR(40) NOT NULL,
  key VARCHAR(128) NOT NULL,
  "requestHash" CHAR(64) NOT NULL,
  status INTEGER NOT NULL CHECK (status BETWEEN 200 AND 299),
  body JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", operation, key)
);
COMMIT;
