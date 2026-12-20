ALTER TABLE "assets" ADD COLUMN "live_video_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "is_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "live_manual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_live_video_id_assets_id_fk" FOREIGN KEY ("live_video_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_live_video_id_unique" UNIQUE("live_video_id");