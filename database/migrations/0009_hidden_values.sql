ALTER TABLE "match_items" ADD COLUMN "hidden_value" bigint;--> statement-breakpoint
ALTER TABLE "match_items" ADD COLUMN "value_low" bigint;--> statement-breakpoint
ALTER TABLE "match_items" ADD COLUMN "value_high" bigint;--> statement-breakpoint
ALTER TABLE "match_items" ADD CONSTRAINT "match_items_value_in_hint" CHECK (("match_items"."hidden_value" is null and "match_items"."value_low" is null and "match_items"."value_high" is null) or ("match_items"."value_low" > 0 and "match_items"."hidden_value" between "match_items"."value_low" and "match_items"."value_high"));