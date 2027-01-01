CREATE TABLE "git_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"name" text NOT NULL,
	"base_url" text NOT NULL,
	"installation_id" text,
	"encrypted_token" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_backfilled_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "git_connections_provider_check" CHECK ("git_connections"."provider" IN ('github', 'gitlab')),
	CONSTRAINT "git_connections_credentials_check" CHECK (("git_connections"."provider" = 'github' AND "git_connections"."installation_id" IS NOT NULL AND "git_connections"."encrypted_token" IS NULL) OR ("git_connections"."provider" = 'gitlab' AND "git_connections"."installation_id" IS NULL AND "git_connections"."encrypted_token" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "project_repositories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"repo_full_name" text NOT NULL,
	"default_branch" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_repositories_connection_repo_uq" UNIQUE("connection_id","repo_full_name"),
	CONSTRAINT "project_repositories_repo_name_check" CHECK (char_length(trim("project_repositories"."repo_full_name")) between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "ticket_dev_links" ADD COLUMN "sync_commented_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "git_connections" ADD CONSTRAINT "git_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "git_connections" ADD CONSTRAINT "git_connections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_connection_id_git_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."git_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_repositories" ADD CONSTRAINT "project_repositories_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "git_connections_workspace_provider_idx" ON "git_connections" USING btree ("workspace_id","provider");--> statement-breakpoint
CREATE INDEX "project_repositories_project_idx" ON "project_repositories" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_repositories_workspace_idx" ON "project_repositories" USING btree ("workspace_id");