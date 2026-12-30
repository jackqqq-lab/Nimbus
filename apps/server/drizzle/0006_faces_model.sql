CREATE TABLE "person_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	CONSTRAINT "person_suggestions_pair" UNIQUE("person_id","candidate_id")
);
--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "faces_model" text;--> statement-breakpoint
ALTER TABLE "faces" ADD COLUMN "model" text DEFAULT 'buffalo_s' NOT NULL;--> statement-breakpoint
ALTER TABLE "person_suggestions" ADD CONSTRAINT "person_suggestions_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_suggestions" ADD CONSTRAINT "person_suggestions_candidate_id_people_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Faces that already exist came from buffalo_s and stay visible until every photo has been analyzed again.
INSERT INTO "settings" ("key", "value")
SELECT 'faces-model', CASE WHEN EXISTS (SELECT 1 FROM "faces") THEN '"buffalo_s"'::jsonb ELSE '"yunet-sface"'::jsonb END
ON CONFLICT ("key") DO NOTHING;
