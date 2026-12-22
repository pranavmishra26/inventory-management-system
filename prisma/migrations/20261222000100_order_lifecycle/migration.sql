BEGIN;
ALTER TYPE "OrderStatus" ADD VALUE 'CANCELLED';
ALTER TABLE order_items ADD COLUMN "unitPrice" DECIMAL(10,2);
-- No price history existed before this migration. Approximate legacy lines once.
UPDATE order_items AS i SET "unitPrice" = p.price
FROM products AS p WHERE p.id = i."productId";
ALTER TABLE order_items ALTER COLUMN "unitPrice" SET NOT NULL,
  ADD CONSTRAINT order_items_unit_price_positive CHECK ("unitPrice" > 0);
COMMIT;
