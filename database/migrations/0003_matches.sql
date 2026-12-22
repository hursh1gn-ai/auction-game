CREATE TYPE "public"."ledger_type" AS ENUM('MATCH_BUDGET_GRANT', 'BID_RESERVATION', 'BID_RESERVATION_RELEASE', 'ITEM_PURCHASE', 'MATCH_ADJUSTMENT', 'MATCH_REFUND');--> statement-breakpoint
CREATE TYPE "public"."match_item_status" AS ENUM('SELECTED_FOR_MATCH', 'IN_AUCTION', 'SOLD', 'UNSOLD');--> statement-breakpoint
CREATE TABLE "bids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_item_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"sequence_number" integer NOT NULL,
	"client_request_id" uuid NOT NULL,
	"accepted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "bids_item_sequence_unique" UNIQUE("match_item_id","sequence_number"),
	CONSTRAINT "bids_user_request_unique" UNIQUE("user_id","client_request_id"),
	CONSTRAINT "bids_amount_positive" CHECK ("bids"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet_id" uuid NOT NULL,
	"type" "ledger_type" NOT NULL,
	"amount" bigint NOT NULL,
	"match_item_id" uuid,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "ledger_entries_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "ledger_entries_amount_positive" CHECK ("ledger_entries"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "match_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"catalogue_item_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"starting_price" bigint NOT NULL,
	"sequence_number" integer NOT NULL,
	"status" "match_item_status" DEFAULT 'SELECTED_FOR_MATCH' NOT NULL,
	"deadline_at" timestamp with time zone,
	"extended_ms" integer DEFAULT 0 NOT NULL,
	"opened_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"sold_price" bigint,
	CONSTRAINT "match_items_match_sequence_unique" UNIQUE("match_id","sequence_number"),
	CONSTRAINT "match_items_price_positive" CHECK ("match_items"."starting_price" > 0),
	CONSTRAINT "match_items_sold_has_price" CHECK (("match_items"."status" = 'SOLD') = ("match_items"."sold_price" is not null))
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"next_item_at" timestamp with time zone,
	"paused_remaining_ms" integer,
	"ending" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "matches_room_id_unique" UNIQUE("room_id")
);
--> statement-breakpoint
CREATE TABLE "ownerships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"match_item_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"purchase_price" bigint NOT NULL,
	"acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ownerships_match_item_id_unique" UNIQUE("match_item_id")
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"starting_budget" bigint NOT NULL,
	"completed_spend" bigint DEFAULT 0 NOT NULL,
	"reserved_amount" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "wallets_match_user_unique" UNIQUE("match_id","user_id"),
	CONSTRAINT "wallets_never_overdrawn" CHECK ("wallets"."completed_spend" >= 0 and "wallets"."reserved_amount" >= 0 and "wallets"."completed_spend" + "wallets"."reserved_amount" <= "wallets"."starting_budget")
);
--> statement-breakpoint
ALTER TABLE "bids" ADD CONSTRAINT "bids_match_item_id_match_items_id_fk" FOREIGN KEY ("match_item_id") REFERENCES "public"."match_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bids" ADD CONSTRAINT "bids_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_match_item_id_match_items_id_fk" FOREIGN KEY ("match_item_id") REFERENCES "public"."match_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_items" ADD CONSTRAINT "match_items_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_items" ADD CONSTRAINT "match_items_catalogue_item_id_catalogue_items_id_fk" FOREIGN KEY ("catalogue_item_id") REFERENCES "public"."catalogue_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownerships" ADD CONSTRAINT "ownerships_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownerships" ADD CONSTRAINT "ownerships_match_item_id_match_items_id_fk" FOREIGN KEY ("match_item_id") REFERENCES "public"."match_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownerships" ADD CONSTRAINT "ownerships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_entries_wallet_created_idx" ON "ledger_entries" USING btree ("wallet_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "match_items_one_open" ON "match_items" USING btree ("match_id") WHERE "match_items"."status" = 'IN_AUCTION';--> statement-breakpoint
CREATE INDEX "ownerships_match_user_idx" ON "ownerships" USING btree ("match_id","user_id");--> statement-breakpoint
CREATE INDEX "wallets_user_id_idx" ON "wallets" USING btree ("user_id");