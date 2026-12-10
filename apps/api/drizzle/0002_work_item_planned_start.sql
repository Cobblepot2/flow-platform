ALTER TABLE "work_items" ALTER COLUMN "priority" SET DEFAULT 'urgent';--> statement-breakpoint
ALTER TABLE "work_items" ADD COLUMN "planned_start_date" date;