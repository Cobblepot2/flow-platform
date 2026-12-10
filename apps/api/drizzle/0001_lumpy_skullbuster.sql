ALTER TABLE "users" ALTER COLUMN "feishu_open_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "first_login_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "departments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "workplace_synced_at" timestamp with time zone;--> statement-breakpoint
UPDATE "users" SET "feishu_union_id" = NULL WHERE btrim("feishu_union_id") = '';
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_feishu_union_id_unique" UNIQUE("feishu_union_id");--> statement-breakpoint
UPDATE "users" SET "first_login_at" = "created_at";
