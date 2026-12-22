-- The invented items and the products that came before the companies leave the game.
-- Their new slugs free names such as "coca-cola" for the company. Finished auctions keep their own copies.
UPDATE "catalogue_items"
SET "status" = 'ARCHIVED', "slug" = 'retired-' || "slug", "updated_at" = now()
WHERE "image_key" LIKE 'demo/%' OR "image_key" LIKE 'products/%';
