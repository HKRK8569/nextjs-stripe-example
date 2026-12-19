CREATE TABLE "stripe_customer" (
	"user_id" text PRIMARY KEY,
	"customer_id" text NOT NULL UNIQUE
);
--> statement-breakpoint
ALTER TABLE "stripe_customer" ADD CONSTRAINT "stripe_customer_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE CASCADE;