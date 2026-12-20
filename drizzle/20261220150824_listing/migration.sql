CREATE TABLE "listing" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "listing_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"customer_id" text NOT NULL,
	"product_id" text NOT NULL UNIQUE,
	"thumbnail" bytea NOT NULL
);
--> statement-breakpoint
CREATE INDEX "listing_customer_id_idx" ON "listing" ("customer_id","id");--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_customer_id_stripe_customer_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "stripe_customer"("customer_id");