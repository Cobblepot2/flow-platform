CREATE TYPE "public"."activity_kind" AS ENUM('progress_note', 'status_change', 'comment', 'gitlab_commit', 'gitlab_mr', 'gitlab_pipeline', 'review');--> statement-breakpoint
CREATE TYPE "public"."gitlab_link_type" AS ENUM('mr', 'commit', 'pipeline');--> statement-breakpoint
CREATE TYPE "public"."global_role" AS ENUM('admin', 'member', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."item_status" AS ENUM('draft', 'in_review', 'approved', 'todo', 'in_progress', 'paused', 'pending_review', 'done', 'closed', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."item_type" AS ENUM('story', 'task', 'bug');--> statement-breakpoint
CREATE TYPE "public"."iteration_status" AS ENUM('planned', 'active', 'closed');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('pending', 'sent', 'failed', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."priority" AS ENUM('urgent', 'high', 'medium', 'low');--> statement-breakpoint
CREATE TYPE "public"."project_role" AS ENUM('maintainer', 'member', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."review_decision" AS ENUM('submitted', 'pass', 'reject', 'clarify');--> statement-breakpoint
CREATE TYPE "public"."review_kind" AS ENUM('story_review', 'completion_review');--> statement-breakpoint
CREATE TYPE "public"."review_mode" AS ENUM('single', 'two_stage');--> statement-breakpoint
CREATE TYPE "public"."review_record_stage" AS ENUM('story', 'assigner', 'requester');--> statement-breakpoint
CREATE TYPE "public"."review_stage" AS ENUM('assigner', 'requester');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('blocker', 'major', 'minor', 'trivial');--> statement-breakpoint
CREATE TABLE "api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"scopes" jsonb NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "gitlab_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_item_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"link_type" "gitlab_link_type" NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"status" text NOT NULL,
	"source_branch" text,
	"target_branch" text,
	"author_name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gitlab_link_external" UNIQUE("work_item_id","link_type","external_id")
);
--> statement-breakpoint
CREATE TABLE "iterations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"goal" text DEFAULT '' NOT NULL,
	"status" "iteration_status" DEFAULT 'planned' NOT NULL,
	"start_date" date,
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "iteration_date_order" CHECK ("iterations"."start_date" <= "iterations"."end_date")
);
--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone NOT NULL,
	"first_attempt_at" timestamp with time zone,
	"last_error" text,
	"feishu_message_id" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_outbox_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "project_role" DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"owner_id" uuid NOT NULL,
	"next_seq" integer DEFAULT 1 NOT NULL,
	"gitlab_project_id" integer,
	"gitlab_repo_path" text,
	"gitlab_default_branch" text DEFAULT 'main' NOT NULL,
	"gitlab_webhook_secret_hash" text,
	"auto_review_on_mr_merge" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_key_unique" UNIQUE("key"),
	CONSTRAINT "projects_valid_key" CHECK (key ~ '^[A-Z][A-Z0-9]{1,7}$'),
	CONSTRAINT "projects_positive_seq" CHECK ("projects"."next_seq" > 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feishu_open_id" text NOT NULL,
	"feishu_union_id" text,
	"name" text NOT NULL,
	"email" text,
	"avatar_url" text,
	"global_role" "global_role" DEFAULT 'member' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_feishu_open_id_unique" UNIQUE("feishu_open_id")
);
--> statement-breakpoint
CREATE TABLE "work_item_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_item_id" uuid NOT NULL,
	"actor_id" uuid,
	"kind" "activity_kind" NOT NULL,
	"content" text NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_item_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_item_id" uuid NOT NULL,
	"kind" "review_kind" NOT NULL,
	"stage" "review_record_stage" NOT NULL,
	"actor_id" uuid NOT NULL,
	"decision" "review_decision" NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"work_item_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_item_review_version" UNIQUE("work_item_id","work_item_version")
);
--> statement-breakpoint
CREATE TABLE "work_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"type" "item_type" NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"priority" "priority" DEFAULT 'medium' NOT NULL,
	"status" "item_status" NOT NULL,
	"iteration_id" uuid,
	"parent_story_id" uuid,
	"creator_id" uuid NOT NULL,
	"assignee_id" uuid,
	"reviewer_id" uuid,
	"review_mode" "review_mode" DEFAULT 'single' NOT NULL,
	"review_stage" "review_stage",
	"assigner_id" uuid,
	"estimate_days" integer DEFAULT 0 NOT NULL,
	"deadline" date,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"completion_note" text DEFAULT '' NOT NULL,
	"severity" "severity",
	"environment" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_item_project_seq" UNIQUE("project_id","seq"),
	CONSTRAINT "work_item_nonnegative_estimate" CHECK ("work_items"."estimate_days" >= 0),
	CONSTRAINT "work_item_positive_seq_ver" CHECK ("work_items"."seq" > 0 and "work_items"."version" > 0),
	CONSTRAINT "work_item_story_has_no_parent" CHECK ("work_items"."type" <> 'story' or "work_items"."parent_story_id" is null),
	CONSTRAINT "work_item_bug_fields" CHECK ("work_items"."type" = 'bug' or ("work_items"."severity" is null and "work_items"."environment" is null)),
	CONSTRAINT "work_item_review_stage" CHECK (("work_items"."status" = 'pending_review') = ("work_items"."review_stage" is not null))
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD CONSTRAINT "gitlab_links_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gitlab_links" ADD CONSTRAINT "gitlab_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iterations" ADD CONSTRAINT "iterations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_activities" ADD CONSTRAINT "work_item_activities_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_activities" ADD CONSTRAINT "work_item_activities_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_reviews" ADD CONSTRAINT "work_item_reviews_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_reviews" ADD CONSTRAINT "work_item_reviews_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_iteration_id_iterations_id_fk" FOREIGN KEY ("iteration_id") REFERENCES "public"."iterations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_parent_story_id_work_items_id_fk" FOREIGN KEY ("parent_story_id") REFERENCES "public"."work_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_creator_id_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_assigner_id_users_id_fk" FOREIGN KEY ("assigner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "iteration_project_idx" ON "iterations" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "outbox_ready_idx" ON "notification_outbox" USING btree ("status","next_retry_at");--> statement-breakpoint
CREATE INDEX "outbox_user_time_idx" ON "notification_outbox" USING btree ("recipient_user_id","created_at");--> statement-breakpoint
CREATE INDEX "project_member_user_idx" ON "project_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "work_item_activity_time_idx" ON "work_item_activities" USING btree ("work_item_id","created_at");--> statement-breakpoint
CREATE INDEX "work_item_project_status_idx" ON "work_items" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "work_item_parent_idx" ON "work_items" USING btree ("parent_story_id");--> statement-breakpoint
CREATE INDEX "work_item_assignee_idx" ON "work_items" USING btree ("assignee_id");