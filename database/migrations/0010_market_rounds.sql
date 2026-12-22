CREATE TYPE "public"."news_kind" AS ENUM('GOOD', 'BAD');--> statement-breakpoint
ALTER TYPE "public"."ledger_type" ADD VALUE 'STAKE_SALE';--> statement-breakpoint
CREATE TABLE "market_news" (
	"match_item_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"kind" "news_kind" NOT NULL,
	"headline" text NOT NULL,
	CONSTRAINT "market_news_match_item_id_round_pk" PRIMARY KEY("match_item_id","round")
);
--> statement-breakpoint
CREATE TABLE "stake_prices" (
	"match_item_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"worth" bigint NOT NULL,
	CONSTRAINT "stake_prices_match_item_id_round_pk" PRIMARY KEY("match_item_id","round"),
	CONSTRAINT "stake_prices_positive" CHECK ("stake_prices"."round" > 0 and "stake_prices"."worth" > 0)
);
--> statement-breakpoint
CREATE TABLE "stake_sales" (
	"match_item_id" uuid PRIMARY KEY NOT NULL,
	"round" integer NOT NULL,
	"amount" bigint NOT NULL,
	"sold_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_items" ADD COLUMN "stake_percent" integer;--> statement-breakpoint
ALTER TABLE "match_items" ADD COLUMN "stake_worth" bigint;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "market_round" integer;--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "sale_income" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "market_news" ADD CONSTRAINT "market_news_match_item_id_match_items_id_fk" FOREIGN KEY ("match_item_id") REFERENCES "public"."match_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stake_prices" ADD CONSTRAINT "stake_prices_match_item_id_match_items_id_fk" FOREIGN KEY ("match_item_id") REFERENCES "public"."match_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stake_sales" ADD CONSTRAINT "stake_sales_match_item_id_ownerships_match_item_id_fk" FOREIGN KEY ("match_item_id") REFERENCES "public"."ownerships"("match_item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_items" ADD CONSTRAINT "match_items_stake_whole" CHECK (("match_items"."stake_percent" is null) = ("match_items"."stake_worth" is null) and ("match_items"."stake_percent" is null or ("match_items"."stake_percent" between 1 and 100 and "match_items"."stake_worth" > 0)));--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_sale_income_not_negative" CHECK ("wallets"."sale_income" >= 0);--> statement-breakpoint
CREATE TRIGGER stake_prices_are_permanent BEFORE UPDATE OR DELETE ON "stake_prices" FOR EACH ROW EXECUTE FUNCTION refuse_change();--> statement-breakpoint
CREATE TRIGGER market_news_are_permanent BEFORE UPDATE OR DELETE ON "market_news" FOR EACH ROW EXECUTE FUNCTION refuse_change();--> statement-breakpoint
CREATE TRIGGER stake_sales_are_permanent BEFORE UPDATE OR DELETE ON "stake_sales" FOR EACH ROW EXECUTE FUNCTION refuse_change();
